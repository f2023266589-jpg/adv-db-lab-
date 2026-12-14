import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY, TWINS } from './config.js';

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = (s) => document.querySelector(s);
const app = $('#app');
const money = (n) => 'Rs. ' + Number(n).toLocaleString('en-PK');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const img = (seed) => `https://picsum.photos/seed/${seed}/600/800`;

let user = null, cartId = null, products = [], cats = [], filter = { cat: 'all', q: '' }, mode = 'login';

$('#foot').innerHTML = `Made with 💎 + 💎 by <b>${esc(TWINS[0])}</b> &amp; <b>${esc(TWINS[1])}</b> · Twin Jewels`;

function toast(m) {
  const t = $('#toast'); t.textContent = m; t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2600);
}

/* ---------- account + nav ---------- */
async function loadUser() {
  const { data: { session } } = await sb.auth.getSession();
  user = session?.user ?? null; cartId = null;
  if (user) {
    const { data } = await sb.from('cart').select('cart_id').eq('user_id', user.id).maybeSingle();
    cartId = data?.cart_id ?? null;
  }
  await updateNav();
}
async function updateNav() {
  let n = 0;
  if (cartId) {
    const { data } = await sb.from('cart_items').select('quantity').eq('cart_id', cartId);
    n = (data || []).reduce((s, i) => s + i.quantity, 0);
  }
  $('#nav').innerHTML = '<a href="#/">Shop</a>' +
    (user ? '<a href="#/orders">My Orders</a><a href="#/account">Account</a>' : '<a href="#/login">Login</a>') +
    `<a href="#/cart" class="cartlink">Cart <b>${n}</b></a>`;
}

/* ---------- Feature 1: product browsing ---------- */
const card = (p) => {
  const cat = cats.find((c) => c.category_id === p.category_id)?.category_name || '';
  const tag = p.stock_quantity <= 0 ? '<span class="tag out">Out of stock</span>'
    : p.stock_quantity <= 3 ? `<span class="tag">Only ${p.stock_quantity} left</span>` : '';
  return `<article class="card"><div class="ph"><img src="${esc(p.image)}" alt="${esc(p.product_name)}" loading="lazy">${tag}</div>
    <span class="muted">${esc(cat)}</span><h3>${esc(p.product_name)}</h3><p class="muted">${esc(p.description)}</p>
    <div class="row"><b>${money(p.price)}</b><button class="btn" data-act="add" data-id="${p.product_id}" ${p.stock_quantity <= 0 ? 'disabled' : ''}>Add to cart</button></div></article>`;
};
function drawGrid() {
  const list = products.filter((p) => (filter.cat === 'all' || p.category_id == filter.cat) && p.product_name.toLowerCase().includes(filter.q.toLowerCase()));
  $('#grid').innerHTML = list.length ? list.map(card).join('') : '<p class="muted">No jewellery found.</p>';
}
async function shop() {
  const [c, p] = await Promise.all([
    sb.from('categories').select('*').order('category_id'),
    sb.from('products').select('*').order('product_id'),
  ]);
  cats = c.data || []; products = p.data || [];
  app.innerHTML = `<section class="hero"><div class="half a"><img src="${img('twin-hero-left')}" alt=""></div>
    <div class="mid"><h1>Double the <em>sparkle</em></h1><p class="muted">Jewellery for you and your twin. Pick a piece, pick its pair.</p></div>
    <div class="half b"><img src="${img('twin-hero-left')}" alt=""></div></section>
    <div class="chips"><button class="chip ${filter.cat === 'all' ? 'on' : ''}" data-act="cat" data-id="all">All</button>
    ${cats.map((x) => `<button class="chip ${filter.cat == x.category_id ? 'on' : ''}" data-act="cat" data-id="${x.category_id}">${esc(x.category_name)}</button>`).join('')}
    <input id="q" placeholder="Search jewellery…" value="${esc(filter.q)}"></div><div class="grid" id="grid"></div>`;
  $('#q').oninput = (e) => { filter.q = e.target.value; drawGrid(); };
  drawGrid();
}

/* ---------- Feature 2: cart + checkout ---------- */
async function addToCart(id) {
  if (!user) { toast('Please log in first'); location.hash = '#/login'; return; }
  const p = products.find((x) => x.product_id == id);
  const { data: ex } = await sb.from('cart_items').select('*').eq('cart_id', cartId).eq('product_id', id).maybeSingle();
  const q = (ex?.quantity || 0) + 1;
  if (q > p.stock_quantity) return toast('No more stock for this piece');
  const { error } = ex
    ? await sb.from('cart_items').update({ quantity: q }).eq('cart_item_id', ex.cart_item_id)
    : await sb.from('cart_items').insert({ cart_id: cartId, product_id: id, quantity: q });
  if (error) return toast(error.message);
  toast('Added to cart ✨'); updateNav();
}
async function cartView() {
  const { data: items } = await sb.from('cart_items')
    .select('cart_item_id,quantity,products(product_id,product_name,price,image,stock_quantity)')
    .eq('cart_id', cartId).order('cart_item_id');
  if (!items?.length) { app.innerHTML = '<section class="box"><h2>Your cart</h2><p>It is empty. <a href="#/">Go shopping</a></p></section>'; return; }
  const total = items.reduce((s, i) => s + i.quantity * i.products.price, 0);
  const { data: me } = await sb.from('users').select('address').eq('user_id', user.id).single();
  app.innerHTML = `<section class="box"><h2>Your cart</h2>${items.map((i) => `
    <div class="line"><img src="${esc(i.products.image)}" alt=""><div><b>${esc(i.products.product_name)}</b><br><span class="muted">${money(i.products.price)} each</span></div>
    <div class="qty"><button data-act="dec" data-id="${i.cart_item_id}" data-q="${i.quantity}">−</button><b>${i.quantity}</b>
    <button data-act="inc" data-id="${i.cart_item_id}" data-q="${i.quantity}" data-max="${i.products.stock_quantity}">+</button></div>
    <div><b>${money(i.quantity * i.products.price)}</b> <button class="btn light" data-act="del" data-id="${i.cart_item_id}">Remove</button></div></div>`).join('')}
    <h3>Total: ${money(total)}</h3></section>
    <section class="box"><h2>Checkout</h2><form id="co"><label>Delivery address<textarea id="addr" rows="3" required>${esc(me?.address || '')}</textarea></label>
    <label>Payment method<select id="pm"><option>Cash on Delivery</option><option>Card</option><option>Bank Transfer</option></select></label>
    <p class="muted">Demo shop: no real payment is taken. The payment is saved as “Pending”.</p><button class="btn">Place order</button></form></section>`;
  $('#co').onsubmit = async (e) => {
    e.preventDefault();
    const { error } = await sb.rpc('place_order', { p_address: $('#addr').value, p_method: $('#pm').value });
    if (error) return toast(error.message);
    toast('Order placed! 🎉'); await updateNav(); location.hash = '#/orders';
  };
}
async function changeItem(act, id, q, max) {
  q = Number(q);
  let res;
  if (act === 'del' || (act === 'dec' && q <= 1)) res = await sb.from('cart_items').delete().eq('cart_item_id', id);
  else {
    const nq = act === 'inc' ? q + 1 : q - 1;
    if (nq > Number(max) && act === 'inc') return toast('No more stock for this piece');
    res = await sb.from('cart_items').update({ quantity: nq }).eq('cart_item_id', id);
  }
  if (res.error) return toast(res.error.message);
  await updateNav(); cartView();
}

/* ---------- Feature 3: orders + account ---------- */
async function ordersView() {
  const { data: orders } = await sb.from('orders')
    .select('order_id,order_date,total_amount,delivery_address,order_status,order_items(quantity,price,products(product_name,image)),payments(payment_method,payment_status)')
    .order('order_date', { ascending: false });
  app.innerHTML = '<h2>My orders</h2>' + (!orders?.length ? '<p class="muted">No orders yet.</p>' : orders.map((o) => {
    const pay = Array.isArray(o.payments) ? o.payments[0] : o.payments;
    return `<section class="box"><div class="row"><b>Order #${o.order_id}</b><span class="badge ${o.order_status.toLowerCase()}">${esc(o.order_status)}</span></div>
      <p class="muted">${new Date(o.order_date).toLocaleString()} · ${esc(o.delivery_address)}</p>
      ${o.order_items.map((i) => `<div class="row"><span>${i.quantity} × ${esc(i.products.product_name)}</span><span>${money(i.quantity * i.price)}</span></div>`).join('')}
      <hr><div class="row"><b>Total ${money(o.total_amount)}</b>${pay ? `<span>${esc(pay.payment_method)} <span class="badge ${pay.payment_status.toLowerCase()}">${esc(pay.payment_status)}</span></span>` : ''}</div></section>`;
  }).join(''));
}
async function accountView() {
  const { data: me } = await sb.from('users').select('*').eq('user_id', user.id).single();
  app.innerHTML = `<section class="box" style="max-width:520px"><h2>My account</h2><form id="pf">
    <label>Full name<input id="fn" value="${esc(me.full_name)}" required></label>
    <label>Email<input value="${esc(me.email)}" disabled></label>
    <label>Phone<input id="ph" value="${esc(me.phone)}"></label>
    <label>Saved address<textarea id="ad" rows="3">${esc(me.address)}</textarea></label>
    <button class="btn">Save details</button></form><br><button class="btn light" data-act="logout">Log out</button></section>`;
  $('#pf').onsubmit = async (e) => {
    e.preventDefault();
    const { error } = await sb.from('users').update({ full_name: $('#fn').value, phone: $('#ph').value, address: $('#ad').value }).eq('user_id', user.id);
    toast(error ? error.message : 'Saved ✅');
  };
}
function loginView() {
  const reg = mode === 'register';
  app.innerHTML = `<section class="box" style="max-width:420px;margin:auto"><h2>${reg ? 'Create your account' : 'Welcome back'}</h2><form id="lf">
    ${reg ? '<label>Full name<input id="name" required></label>' : ''}
    <label>Email<input id="em" type="email" required></label>
    <label>Password<input id="pw" type="password" minlength="6" required></label>
    <button class="btn">${reg ? 'Register' : 'Login'}</button></form>
    <p class="muted">${reg ? 'Already have an account?' : 'New here?'} <a href="#/login" data-act="mode">${reg ? 'Login' : 'Register'}</a></p></section>`;
  $('#lf').onsubmit = async (e) => {
    e.preventDefault();
    const email = $('#em').value, password = $('#pw').value;
    const { data, error } = reg
      ? await sb.auth.signUp({ email, password, options: { data: { full_name: $('#name').value } } })
      : await sb.auth.signInWithPassword({ email, password });
    if (error) return toast(error.message);
    if (reg && !data.session) return toast('Check your email to confirm your account');
    await loadUser(); location.hash = '#/';
  };
}

/* ---------- events + routing ---------- */
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const { act, id, q, max } = b.dataset;
  if (act === 'add') addToCart(id);
  else if (act === 'cat') { filter.cat = id; document.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c.dataset.id === id)); drawGrid(); }
  else if (['inc', 'dec', 'del'].includes(act)) changeItem(act, id, q, max);
  else if (act === 'mode') { e.preventDefault(); mode = mode === 'login' ? 'register' : 'login'; loginView(); }
  else if (act === 'logout') { await sb.auth.signOut(); await loadUser(); location.hash = '#/'; toast('Logged out'); }
});
const routes = { '': shop, cart: cartView, orders: ordersView, account: accountView, login: loginView };
async function route() {
  const r = location.hash.replace('#/', '');
  if (['cart', 'orders', 'account'].includes(r) && !user) { location.hash = '#/login'; return; }
  app.innerHTML = '<p class="muted">Loading…</p>';
  await (routes[r] || shop)(); window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
await loadUser();
route();
