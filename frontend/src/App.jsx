import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import axios from "axios";
import "./style.css";

const API = "http://localhost:5000/api";

function authHeaders() {
  return { Authorization: `Bearer ${localStorage.getItem("token")}` };
}

function Login({ setLoggedIn }) {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("admin123");
  const [error, setError] = useState("");

  async function login(e) {
    e.preventDefault();
    try {
      const res = await axios.post(`${API}/login`, { username, password });
      localStorage.setItem("token", res.data.token);
      setLoggedIn(true);
    } catch {
      setError("Invalid login");
    }
  }

  return (
    <div className="loginPage">
      <form className="loginCard" onSubmit={login}>
        <h1>Hotel POS</h1>
        <p>Billing + Raw Material + Profit Tracking</p>
        <input value={username} onChange={e => setUsername(e.target.value)} placeholder="Username" />
        <input value={password} onChange={e => setPassword(e.target.value)} placeholder="Password" type="password" />
        {error && <small className="error">{error}</small>}
        <button>Login</button>
      </form>
    </div>
  );
}

function Dashboard() {
  const [tab, setTab] = useState("billing");
  function logout() {
    localStorage.removeItem("token");
    window.location.reload();
  }

  return (
    <div>
      <header>
        <h2>Hotel POS Dashboard</h2>
        <nav>
          <button onClick={() => setTab("billing")}>Billing</button>
          <button onClick={() => setTab("menu")}>Menu</button>
          <button onClick={() => setTab("raw")}>Raw Materials</button>
          <button onClick={() => setTab("reports")}>Reports</button>
          <button onClick={logout}>Logout</button>
        </nav>
      </header>

      <main>
        {tab === "billing" && <Billing />}
        {tab === "menu" && <Menu />}
        {tab === "raw" && <RawMaterials />}
        {tab === "reports" && <Reports />}
      </main>
    </div>
  );
}

function Billing() {
  const [menu, setMenu] = useState([]);
  const [cart, setCart] = useState([]);
  const [payment, setPayment] = useState("Cash");
  const [receipt, setReceipt] = useState(null);

  async function load() {
    const res = await axios.get(`${API}/menu`, { headers: authHeaders() });
    setMenu(res.data);
  }
  useEffect(() => { load(); }, []);

  function addItem(item) {
    const exists = cart.find(c => c.menu_item_id === item.id);
    if (exists) {
      setCart(cart.map(c => c.menu_item_id === item.id ? { ...c, qty: c.qty + 1 } : c));
    } else {
      setCart([...cart, { menu_item_id: item.id, name: item.name, price: item.price, qty: 1 }]);
    }
  }

  function updateQty(id, qty) {
    setCart(cart.map(c => c.menu_item_id === id ? { ...c, qty: Number(qty) } : c));
  }

  const total = cart.reduce((s, i) => s + i.price * i.qty, 0);

  async function createBill() {
    const res = await axios.post(`${API}/bills`, {
      items: cart.map(c => ({ menu_item_id: c.menu_item_id, qty: c.qty })),
      payment_method: payment
    }, { headers: authHeaders() });
    setReceipt(res.data);
    setCart([]);
  }

  function printReceipt() {
    window.print();
  }

  return (
    <section>
      <h3>Billing</h3>
      <div className="grid2">
        <div className="card">
          <h4>Menu Items</h4>
          <div className="menuGrid">
            {menu.map(item => (
              <button className="itemBtn" key={item.id} onClick={() => addItem(item)}>
                <b>{item.name}</b>
                <span>₹{item.price}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="card">
          <h4>Current Bill</h4>
          {cart.length === 0 && <p>No items selected</p>}
          {cart.map(i => (
            <div className="cartRow" key={i.menu_item_id}>
              <span>{i.name}</span>
              <input type="number" min="1" value={i.qty} onChange={e => updateQty(i.menu_item_id, e.target.value)} />
              <b>₹{i.price * i.qty}</b>
            </div>
          ))}

          <hr />
          <h2>Total: ₹{total}</h2>
          <select value={payment} onChange={e => setPayment(e.target.value)}>
            <option>Cash</option>
            <option>UPI</option>
          </select>
          <button disabled={cart.length === 0} onClick={createBill}>Generate Receipt</button>
        </div>
      </div>

      {receipt && (
        <div className="receipt card">
          <h3>Receipt #{receipt.bill.id}</h3>
          <p>Date: {receipt.bill.created_at}</p>
          {receipt.items.map(i => (
            <div className="cartRow" key={i.id}>
              <span>{i.item_name} x {i.qty}</span>
              <b>₹{i.line_total}</b>
            </div>
          ))}
          <h2>Total: ₹{receipt.bill.total}</h2>
          <p>Payment: {receipt.bill.payment_method}</p>
          <button onClick={printReceipt}>Print</button>
        </div>
      )}
    </section>
  );
}

function Menu() {
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ name: "", category: "", price: "", prep_cost: "" });

  async function load() {
    const res = await axios.get(`${API}/menu`, { headers: authHeaders() });
    setItems(res.data);
  }
  useEffect(() => { load(); }, []);

  async function add(e) {
    e.preventDefault();
    await axios.post(`${API}/menu`, form, { headers: authHeaders() });
    setForm({ name: "", category: "", price: "", prep_cost: "" });
    load();
  }

  async function remove(id) {
    await axios.delete(`${API}/menu/${id}`, { headers: authHeaders() });
    load();
  }

  return (
    <section>
      <h3>Menu Management</h3>
      <form className="card formGrid" onSubmit={add}>
        <input placeholder="Item name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
        <input placeholder="Category" value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} />
        <input placeholder="Selling price" type="number" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} />
        <input placeholder="Preparation cost" type="number" value={form.prep_cost} onChange={e => setForm({ ...form, prep_cost: e.target.value })} />
        <button>Add Item</button>
      </form>

      <div className="card">
        <table>
          <thead><tr><th>Name</th><th>Category</th><th>Price</th><th>Prep Cost</th><th></th></tr></thead>
          <tbody>
            {items.map(i => (
              <tr key={i.id}>
                <td>{i.name}</td><td>{i.category}</td><td>₹{i.price}</td><td>₹{i.prep_cost}</td>
                <td><button onClick={() => remove(i.id)}>Delete</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function RawMaterials() {
  const [materials, setMaterials] = useState([]);
  const [newMat, setNewMat] = useState({ name: "", unit: "kg" });
  const [purchase, setPurchase] = useState({ raw_material_id: "", qty: "", total_cost: "", supplier: "" });
  const [usage, setUsage] = useState({ raw_material_id: "", qty: "", note: "" });

  async function load() {
    const res = await axios.get(`${API}/raw-materials`, { headers: authHeaders() });
    setMaterials(res.data);
  }
  useEffect(() => { load(); }, []);

  async function addMaterial(e) {
    e.preventDefault();
    await axios.post(`${API}/raw-materials`, newMat, { headers: authHeaders() });
    setNewMat({ name: "", unit: "kg" });
    load();
  }

  async function addPurchase(e) {
    e.preventDefault();
    await axios.post(`${API}/purchases`, purchase, { headers: authHeaders() });
    setPurchase({ raw_material_id: "", qty: "", total_cost: "", supplier: "" });
    load();
  }

  async function addUsage(e) {
    e.preventDefault();
    await axios.post(`${API}/usage`, usage, { headers: authHeaders() });
    setUsage({ raw_material_id: "", qty: "", note: "" });
    load();
  }

  return (
    <section>
      <h3>Raw Material Management</h3>
      <div className="grid3">
        <form className="card" onSubmit={addMaterial}>
          <h4>Add Material</h4>
          <input placeholder="Rice / Oil / Milk" value={newMat.name} onChange={e => setNewMat({ ...newMat, name: e.target.value })} />
          <select value={newMat.unit} onChange={e => setNewMat({ ...newMat, unit: e.target.value })}>
            <option>kg</option><option>litre</option><option>packet</option><option>piece</option>
          </select>
          <button>Add</button>
        </form>

        <form className="card" onSubmit={addPurchase}>
          <h4>Purchase Entry</h4>
          <select value={purchase.raw_material_id} onChange={e => setPurchase({ ...purchase, raw_material_id: e.target.value })}>
            <option value="">Select material</option>
            {materials.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          <input placeholder="Quantity" type="number" value={purchase.qty} onChange={e => setPurchase({ ...purchase, qty: e.target.value })} />
          <input placeholder="Total cost" type="number" value={purchase.total_cost} onChange={e => setPurchase({ ...purchase, total_cost: e.target.value })} />
          <input placeholder="Supplier" value={purchase.supplier} onChange={e => setPurchase({ ...purchase, supplier: e.target.value })} />
          <button>Save Purchase</button>
        </form>

        <form className="card" onSubmit={addUsage}>
          <h4>Usage Entry</h4>
          <select value={usage.raw_material_id} onChange={e => setUsage({ ...usage, raw_material_id: e.target.value })}>
            <option value="">Select material</option>
            {materials.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          <input placeholder="Used quantity" type="number" value={usage.qty} onChange={e => setUsage({ ...usage, qty: e.target.value })} />
          <input placeholder="Note e.g. meals preparation" value={usage.note} onChange={e => setUsage({ ...usage, note: e.target.value })} />
          <button>Save Usage</button>
        </form>
      </div>

      <div className="card">
        <h4>Current Stock</h4>
        <table>
          <thead><tr><th>Material</th><th>Stock</th><th>Avg Cost</th><th>Stock Value</th></tr></thead>
          <tbody>
            {materials.map(m => (
              <tr key={m.id}>
                <td>{m.name}</td>
                <td>{Number(m.current_stock).toFixed(2)} {m.unit}</td>
                <td>₹{Number(m.avg_cost).toFixed(2)} / {m.unit}</td>
                <td>₹{(m.current_stock * m.avg_cost).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Reports() {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [report, setReport] = useState(null);

  async function load() {
    const res = await axios.get(`${API}/reports/daily?date=${date}`, { headers: authHeaders() });
    setReport(res.data);
  }
  useEffect(() => { load(); }, []);

  return (
    <section>
      <h3>Daily Report</h3>
      <div className="card row">
        <input type="date" value={date} onChange={e => setDate(e.target.value)} />
        <button onClick={load}>Load Report</button>
      </div>

      {report && (
        <>
          <div className="cards">
            <div className="stat"><span>Total Sales</span><b>₹{report.summary.total_sales}</b></div>
            <div className="stat"><span>Cash</span><b>₹{report.summary.cash_sales}</b></div>
            <div className="stat"><span>UPI</span><b>₹{report.summary.upi_sales}</b></div>
            <div className="stat"><span>Prep Cost</span><b>₹{report.summary.totalPrepCost}</b></div>
            <div className="stat"><span>Approx Profit</span><b>₹{report.summary.approxProfit}</b></div>
          </div>

          <div className="card">
            <h4>Item-wise Sales</h4>
            <table>
              <thead><tr><th>Item</th><th>Qty Sold</th><th>Sales</th><th>Prep Cost</th><th>Profit</th></tr></thead>
              <tbody>
                {report.itemSales.map((i, idx) => (
                  <tr key={idx}>
                    <td>{i.item_name}</td>
                    <td>{i.qty_sold}</td>
                    <td>₹{i.sales}</td>
                    <td>₹{i.preparation_cost}</td>
                    <td>₹{i.approx_profit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function App() {
  const [loggedIn, setLoggedIn] = useState(!!localStorage.getItem("token"));
  return loggedIn ? <Dashboard /> : <Login setLoggedIn={setLoggedIn} />;
}

createRoot(document.getElementById("root")).render(<App />);
