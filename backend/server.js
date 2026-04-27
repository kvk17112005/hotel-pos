const express = require("express");
const cors = require("cors");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const initSqlJs = require("sql.js");

const app = express();
const PORT = 5000;
const JWT_SECRET = "change_this_secret_key";

app.use(cors());
app.use(express.json());

let db;

async function initDb() {
  const SQL = await initSqlJs();
  db = new SQL.Database();
  
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE,
      password TEXT,
      role TEXT DEFAULT 'staff'
    );

    CREATE TABLE IF NOT EXISTS menu_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT,
      price REAL NOT NULL,
      prep_cost REAL DEFAULT 0,
      active INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS bills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      total REAL NOT NULL,
      payment_method TEXT,
      created_by INTEGER,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS bill_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bill_id INTEGER,
      menu_item_id INTEGER,
      item_name TEXT,
      qty INTEGER,
      price REAL,
      prep_cost REAL,
      line_total REAL
    );

    CREATE TABLE IF NOT EXISTS raw_materials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      unit TEXT NOT NULL,
      current_stock REAL DEFAULT 0,
      avg_cost REAL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS purchases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      raw_material_id INTEGER,
      qty REAL,
      total_cost REAL,
      supplier TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS usage_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      raw_material_id INTEGER,
      qty REAL,
      note TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const user = db.exec("SELECT * FROM users WHERE username='admin'");
  if (user.length === 0 || user[0].values.length === 0) {
    const hash = bcrypt.hashSync("admin123", 10);
    db.run("INSERT INTO users(username, password, role) VALUES (?, ?, ?)", ["admin", hash, "admin"]);
  }

  const count = db.exec("SELECT COUNT(*) as count FROM menu_items");
  if (count.length === 0 || count[0].values[0][0] === 0) {
    db.run("INSERT INTO menu_items(name, category, price, prep_cost) VALUES (?, ?, ?, ?)", ["Tea", "Drinks", 15, 6]);
    db.run("INSERT INTO menu_items(name, category, price, prep_cost) VALUES (?, ?, ?, ?)", ["Coffee", "Drinks", 20, 8]);
    db.run("INSERT INTO menu_items(name, category, price, prep_cost) VALUES (?, ?, ?, ?)", ["Meals", "Lunch", 80, 35]);
    db.run("INSERT INTO menu_items(name, category, price, prep_cost) VALUES (?, ?, ?, ?)", ["Idly", "Breakfast", 40, 18]);
    db.run("INSERT INTO menu_items(name, category, price, prep_cost) VALUES (?, ?, ?, ?)", ["Dosa", "Breakfast", 50, 22]);
  }
}

function auth(req, res, next) {
  const header = req.headers.authorization;
  if (!header) return res.status(401).json({ message: "No token" });
  try {
    req.user = jwt.verify(header.replace("Bearer ", ""), JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ message: "Invalid token" });
  }
}

app.post("/api/login", (req, res) => {
  const { username, password } = req.body;
  const result = db.exec("SELECT * FROM users WHERE username=?", [username]);
  if (result.length === 0 || result[0].values.length === 0) {
    return res.status(401).json({ message: "Invalid username or password" });
  }
  const user = { id: result[0].values[0][0], username: result[0].values[0][1], password: result[0].values[0][2], role: result[0].values[0][3] };
  if (!bcrypt.compareSync(password, user.password)) {
    return res.status(401).json({ message: "Invalid username or password" });
  }
  const token = jwt.sign({ id: user.id, username: user.username, role: user.role }, JWT_SECRET, { expiresIn: "1d" });
  res.json({ token, user: { id: user.id, username: user.username, role: user.role } });
});

app.get("/api/menu", auth, (req, res) => {
  const result = db.exec("SELECT * FROM menu_items WHERE active=1 ORDER BY id DESC");
  const rows = result.length > 0 ? result[0].values.map(row => ({
    id: row[0], name: row[1], category: row[2], price: row[3], prep_cost: row[4], active: row[5]
  })) : [];
  res.json(rows);
});

app.post("/api/menu", auth, (req, res) => {
  const { name, category, price, prep_cost } = req.body;
  db.run("INSERT INTO menu_items(name, category, price, prep_cost) VALUES (?, ?, ?, ?)", [name, category, Number(price), Number(prep_cost || 0)]);
  const lastId = db.exec("SELECT last_insert_rowid()")[0].values[0][0];
  res.json({ id: lastId });
});

app.put("/api/menu/:id", auth, (req, res) => {
  const { name, category, price, prep_cost } = req.body;
  db.run("UPDATE menu_items SET name=?, category=?, price=?, prep_cost=? WHERE id=?", [name, category, Number(price), Number(prep_cost || 0), req.params.id]);
  res.json({ success: true });
});

app.delete("/api/menu/:id", auth, (req, res) => {
  db.run("UPDATE menu_items SET active=0 WHERE id=?", [req.params.id]);
  res.json({ success: true });
});

app.post("/api/bills", auth, (req, res) => {
  const { items, payment_method } = req.body;
  if (!items || items.length === 0) return res.status(400).json({ message: "No items" });

  let total = 0;
  const finalItems = items.map(i => {
    const menuResult = db.exec("SELECT * FROM menu_items WHERE id=?", [i.menu_item_id]);
    const menu = { id: menuResult[0].values[0][0], name: menuResult[0].values[0][1], category: menuResult[0].values[0][2], price: menuResult[0].values[0][3], prep_cost: menuResult[0].values[0][4] };
    const qty = Number(i.qty);
    const line_total = qty * menu.price;
    total += line_total;
    return { menu, qty, line_total };
  });

  db.run("INSERT INTO bills(total, payment_method, created_by) VALUES (?, ?, ?)", [total, payment_method, req.user.id]);
  const billId = db.exec("SELECT last_insert_rowid()")[0].values[0][0];

  finalItems.forEach(({ menu, qty, line_total }) => {
    db.run("INSERT INTO bill_items(bill_id, menu_item_id, item_name, qty, price, prep_cost, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)", 
      [billId, menu.id, menu.name, qty, menu.price, menu.prep_cost, line_total]);
  });

  const savedBill = db.exec("SELECT * FROM bills WHERE id=?", [billId])[0].values[0];
  const savedItems = db.exec("SELECT * FROM bill_items WHERE bill_id=?", [billId])[0].values.map(row => ({
    id: row[0], bill_id: row[1], menu_item_id: row[2], item_name: row[3], qty: row[4], price: row[5], prep_cost: row[6], line_total: row[7]
  }));

  res.json({ bill: { id: savedBill[0], total: savedBill[1], payment_method: savedBill[2], created_by: savedBill[3], created_at: savedBill[4] }, items: savedItems });
});

app.get("/api/reports/daily", auth, (req, res) => {
  const date = req.query.date || new Date().toISOString().slice(0, 10);

  const summaryResult = db.exec(`
    SELECT 
      COUNT(*) as total_bills,
      COALESCE(SUM(total),0) as total_sales,
      COALESCE(SUM(CASE WHEN payment_method='Cash' THEN total ELSE 0 END),0) as cash_sales,
      COALESCE(SUM(CASE WHEN payment_method='UPI' THEN total ELSE 0 END),0) as upi_sales
    FROM bills
    WHERE DATE(created_at)=?
  `, [date]);
  
  const summary = summaryResult.length > 0 && summaryResult[0].values.length > 0 ? {
    total_bills: summaryResult[0].values[0][0],
    total_sales: summaryResult[0].values[0][1],
    cash_sales: summaryResult[0].values[0][2],
    upi_sales: summaryResult[0].values[0][3]
  } : { total_bills: 0, total_sales: 0, cash_sales: 0, upi_sales: 0 };

  const itemSalesResult = db.exec(`
    SELECT item_name, SUM(qty) as qty_sold, SUM(line_total) as sales,
           SUM(prep_cost * qty) as preparation_cost,
           SUM(line_total - (prep_cost * qty)) as approx_profit
    FROM bill_items
    JOIN bills ON bills.id = bill_items.bill_id
    WHERE DATE(bills.created_at)=?
    GROUP BY item_name
    ORDER BY qty_sold DESC
  `, [date]);

  const itemSales = itemSalesResult.length > 0 ? itemSalesResult[0].values.map(row => ({
    item_name: row[0], qty_sold: row[1], sales: row[2], preparation_cost: row[3], approx_profit: row[4]
  })) : [];

  const totalPrepCost = itemSales.reduce((s, i) => s + Number(i.preparation_cost || 0), 0);
  const approxProfit = Number(summary.total_sales || 0) - totalPrepCost;

  res.json({ date, summary: { ...summary, totalPrepCost, approxProfit }, itemSales });
});

app.get("/api/raw-materials", auth, (req, res) => {
  const result = db.exec("SELECT * FROM raw_materials ORDER BY id DESC");
  const rows = result.length > 0 ? result[0].values.map(row => ({
    id: row[0], name: row[1], unit: row[2], current_stock: row[3], avg_cost: row[4]
  })) : [];
  res.json(rows);
});

app.post("/api/raw-materials", auth, (req, res) => {
  const { name, unit } = req.body;
  db.run("INSERT INTO raw_materials(name, unit) VALUES (?, ?)", [name, unit]);
  const lastId = db.exec("SELECT last_insert_rowid()")[0].values[0][0];
  res.json({ id: lastId });
});

app.post("/api/purchases", auth, (req, res) => {
  const { raw_material_id, qty, total_cost, supplier } = req.body;
  const materialResult = db.exec("SELECT * FROM raw_materials WHERE id=?", [raw_material_id]);
  const material = { id: materialResult[0].values[0][0], current_stock: materialResult[0].values[0][3], avg_cost: materialResult[0].values[0][4] };

  const oldValue = material.current_stock * material.avg_cost;
  const newAvgCost = (oldValue + Number(total_cost)) / (material.current_stock + Number(qty));

  db.run("INSERT INTO purchases(raw_material_id, qty, total_cost, supplier) VALUES (?, ?, ?, ?)", [raw_material_id, Number(qty), Number(total_cost), supplier]);
  db.run("UPDATE raw_materials SET current_stock=current_stock+?, avg_cost=? WHERE id=?", [Number(qty), newAvgCost || 0, raw_material_id]);

  res.json({ success: true });
});

app.post("/api/usage", auth, (req, res) => {
  const { raw_material_id, qty, note } = req.body;
  db.run("INSERT INTO usage_entries(raw_material_id, qty, note) VALUES (?, ?, ?)", [raw_material_id, Number(qty), note]);
  db.run("UPDATE raw_materials SET current_stock=current_stock-? WHERE id=?", [Number(qty), raw_material_id]);
  res.json({ success: true });
});

app.get("/api/stock-report", auth, (req, res) => {
  const result = db.exec(`
    SELECT id, name, unit, current_stock, avg_cost, 
           ROUND(current_stock * avg_cost, 2) as stock_value
    FROM raw_materials
    ORDER BY name ASC
  `);
  const rows = result.length > 0 ? result[0].values.map(row => ({
    id: row[0], name: row[1], unit: row[2], current_stock: row[3], avg_cost: row[4], stock_value: row[5]
  })) : [];
  res.json(rows);
});

initDb().then(() => {
  app.listen(PORT, () => {
    console.log(`Backend running on http://localhost:${PORT}`);
  });
});
