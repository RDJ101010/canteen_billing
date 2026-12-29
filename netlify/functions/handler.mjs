import crypto from 'node:crypto';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const rid = () => crypto.randomBytes(6).toString('hex');
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString('hex')}:${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
}
function checkPassword(pw, stored) {
  const [s, h] = stored.split(':');
  return crypto.timingSafeEqual(crypto.scryptSync(pw, Buffer.from(s, 'hex'), 64), Buffer.from(h, 'hex'));
}

// food total, money received and the balance (positive = patient still has credit, negative = patient owes us)
export function totals(stay, upToDate) {
  const inRange = (d) => !upToDate || d <= upToDate;
  const food = (stay.orders || []).filter(o => inRange(o.date)).reduce((s, o) => s + o.price * o.qty, 0);
  const paid = (stay.payments || []).filter(p => inRange(p.date)).reduce((s, p) => s + p.amount, 0);
  return { food: round2(food), paid: round2(paid), balance: round2(paid - food) };
}

const slim = (stay) => {
  const { log, ...rest } = stay;
  return { ...rest, ...totals(stay) };
};

export function makeHandler(getStore, env = process.env) {
  const SECRET = env.SESSION_SECRET || 'dev-only-secret-change-me';
  const sign = (body) => crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  const makeToken = (uid) => {
    const body = Buffer.from(JSON.stringify({ uid, exp: Date.now() + 90 * 864e5 })).toString('base64url');
    return `${body}.${sign(body)}`;
  };
  const readToken = (t) => {
    if (!t || !t.includes('.')) return null;
    const [body, sig] = t.split('.');
    const good = sign(body);
    if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
    try { const p = JSON.parse(Buffer.from(body, 'base64url').toString()); return p.exp > Date.now() ? p.uid : null; } catch { return null; }
  };

  const users = () => getStore({ name: 'users', consistency: 'strong' });
  const bill = () => getStore({ name: 'billing', consistency: 'strong' });
  const nameKey = (n) => 'n:' + encodeURIComponent(n.toLowerCase());
  const pub = (u) => ({ id: u.id, name: u.name });

  const attempts = new Map();
  const limited = (key, max = 10, win = 15 * 60 * 1000) => {
    const now = Date.now();
    const l = (attempts.get(key) || []).filter(t => now - t < win); l.push(now); attempts.set(key, l);
    return l.length > max;
  };

  async function authed(req) {
    const h = req.headers.get('authorization') || '';
    const uid = readToken(h.startsWith('Bearer ') ? h.slice(7) : '');
    if (!uid) return null;
    return (await users().get('id:' + uid, { type: 'json' })) || null;
  }

  const bumpRev = () => bill().setJSON('rev', { r: Date.now() + '-' + rid() });

  /* ---------------- menu ---------------- */
  const DEFAULT_MENU = { version: 0, items: [], settings: { hospitalName: '', address: '', phone: '', footer: 'Thank you' } };
  const getMenu = async () => (await bill().get('menu', { type: 'json' })) || DEFAULT_MENU;

  /* ---------------- stays ---------------- */
  // Apply one change to an open stay. Re-reads and retries if somebody else changed it at the same moment,
  // so two people editing the same room never overwrite each other.
  async function mutate(id, user, fn) {
    for (let i = 0; i < 25; i++) {
      if (i) await new Promise(r => setTimeout(r, Math.random() * 25 * Math.min(i, 6)));
      const cur = await bill().getWithMetadata('open/' + id, { type: 'json' });
      if (!cur) return { error: 'This room is not open any more.', status: 409 };
      const stay = cur.data;
      if (stay.status !== 'open') return { error: 'This room is already closed.', status: 409 };
      const res = fn(stay);
      if (res && res.error) return { error: res.error, status: 400 };
      const at = new Date().toISOString();
      stay.v = (stay.v || 0) + 1;
      stay.log = [...(stay.log || []), { at, by: user.name, text: res.text }].slice(-400);
      stay.lastChange = { at, by: user.name, text: res.text };
      const r = await bill().setJSON('open/' + id, stay, { onlyIfMatch: cur.etag });
      if (r.modified) { await bumpRev(); return { stay, res }; }
    }
    return { error: 'Busy, please try again.', status: 409 };
  }

  async function readStay(id) {
    return (await bill().get('open/' + id, { type: 'json' })) || (await bill().get('closed/' + id, { type: 'json' }));
  }

  async function listOpen() {
    const { blobs } = await bill().list({ prefix: 'open/' });
    const all = await Promise.all(blobs.map(b => bill().get(b.key, { type: 'json' })));
    return all.filter(s => s && s.status === 'open');
  }

  async function readPresence(user, view) {
    const now = Date.now();
    await bill().setJSON('presence/' + user.id, { id: user.id, name: user.name, view: view || '', at: now });
    const { blobs } = await bill().list({ prefix: 'presence/' });
    const rows = await Promise.all(blobs.map(b => bill().get(b.key, { type: 'json' })));
    return rows.filter(p => p && now - p.at < 50000).map(p => ({ id: p.id, name: p.name, view: p.view, me: p.id === user.id }));
  }

  const fmtQty = (n) => (Number.isInteger(n) ? String(n) : String(round2(n)));

  return async function handle(req) {
    const url = new URL(req.url);
    const path = url.pathname.replace(/^\/api/, '').replace(/^\/\.netlify\/functions\/api/, '') || '/';
    const method = req.method;
    const ip = req.headers.get('x-nf-client-connection-ip') || 'x';
    let body = {};
    if (method !== 'GET') { try { body = await req.json(); } catch { body = {}; } }

    /* ---- accounts ---- */
    if (path === '/signup' && method === 'POST') {
      if (!env.SIGNUP_CODE) return json({ error: 'Sign-up is closed. Ask the owner to set a team code.' }, 403);
      if (limited('signup:' + ip, 20)) return json({ error: 'Too many attempts. Try again later.' }, 429);
      if (String(body.code || '').trim() !== env.SIGNUP_CODE) return json({ error: 'Wrong team code.' }, 403);
      const name = String(body.name || '').trim().replace(/\s+/g, ' ');
      const password = String(body.password || '');
      if (!/^[A-Za-z0-9][A-Za-z0-9 ._-]{1,29}$/.test(name)) return json({ error: 'Name: 2–30 letters or numbers.' }, 400);
      if (password.length < 6) return json({ error: 'Password must be at least 6 characters.' }, 400);
      const { blobs } = await users().list({ prefix: 'id:' });
      if (blobs.length >= 12) return json({ error: 'The team is full.' }, 403);
      const id = crypto.randomBytes(8).toString('hex');
      const user = { id, name, passwordHash: hashPassword(password) };
      const r = await users().setJSON(nameKey(name), user, { onlyIfNew: true });
      if (!r.modified) return json({ error: 'That name is already taken.' }, 409);
      await users().setJSON('id:' + id, user);
      return json({ token: makeToken(id), user: pub(user) });
    }

    if (path === '/login' && method === 'POST') {
      const name = String(body.name || '').trim().replace(/\s+/g, ' ');
      if (limited('login:' + ip + name.toLowerCase())) return json({ error: 'Too many attempts. Try again in a few minutes.' }, 429);
      const u = name ? await users().get(nameKey(name), { type: 'json' }) : null;
      if (!u || !checkPassword(String(body.password || ''), u.passwordHash)) return json({ error: 'Wrong name or password.' }, 401);
      return json({ token: makeToken(u.id), user: pub(u) });
    }

    const user = await authed(req);
    if (!user) return json({ error: 'Please sign in again.' }, 401);

    if (path === '/me' && method === 'GET') return json({ user: pub(user) });

    if (path === '/password' && method === 'POST') {
      if (!checkPassword(String(body.current || ''), user.passwordHash)) return json({ error: 'Current password is wrong.' }, 401);
      const next = String(body.next || '');
      if (next.length < 6) return json({ error: 'New password must be at least 6 characters.' }, 400);
      const updated = { ...user, passwordHash: hashPassword(next) };
      await users().setJSON('id:' + user.id, updated);
      await users().setJSON(nameKey(user.name), updated);
      return json({ ok: true });
    }

    /* ---- live sync: one cheap call every few seconds ---- */
    if (path === '/sync' && method === 'GET') {
      const view = String(url.searchParams.get('view') || '').slice(0, 40);
      const have = url.searchParams.get('rev') || '';
      const [presence, revRow] = await Promise.all([readPresence(user, view), bill().get('rev', { type: 'json' })]);
      const rev = revRow ? revRow.r : '0';
      if (have && have === rev) return json({ changed: false, rev, presence });
      const [stays, menu] = await Promise.all([listOpen(), getMenu()]);
      stays.sort((a, b) => String(a.room).localeCompare(String(b.room), undefined, { numeric: true }));
      return json({ changed: true, rev, presence, stays: stays.map(slim), menu });
    }

    /* ---- menu & bill settings ---- */
    if (path === '/menu' && method === 'PUT') {
      const cur = await getMenu();
      if (Number(body.baseVersion) !== cur.version) return json({ error: 'conflict', menu: cur }, 409);
      const items = (Array.isArray(body.items) ? body.items : []).slice(0, 300).map((it, i) => ({
        id: String(it.id || rid()).slice(0, 20),
        name: String(it.name || '').trim().slice(0, 50),
        price: Math.max(0, round2(it.price)) || 0,
        group: String(it.group || 'Others').slice(0, 30),
        active: it.active !== false,
        order: i,
      })).filter(it => it.name);
      const s = body.settings || {};
      const settings = {
        hospitalName: String(s.hospitalName || '').slice(0, 60),
        address: String(s.address || '').slice(0, 120),
        phone: String(s.phone || '').slice(0, 40),
        footer: String(s.footer || '').slice(0, 80),
      };
      const next = { version: cur.version + 1, items, settings, changedBy: user.name, changedAt: new Date().toISOString() };
      await bill().setJSON('menu', next);
      await bumpRev();
      return json({ menu: next });
    }

    /* ---- stays ---- */
    if (path === '/stays' && method === 'POST') {
      const room = String(body.room || '').trim().slice(0, 12);
      if (!room) return json({ error: 'Enter the room number.' }, 400);
      const patient = String(body.patient || '').trim().slice(0, 60);
      const date = isDate(body.date) ? body.date : new Date().toISOString().slice(0, 10);
      const id = rid();
      const lockKey = 'roomlock/' + encodeURIComponent(room.toLowerCase());
      const lock = await bill().setJSON(lockKey, { id }, { onlyIfNew: true });
      if (!lock.modified) {
        const held = await bill().get(lockKey, { type: 'json' });
        const heldStay = held && await bill().get('open/' + held.id, { type: 'json' });
        if (heldStay && heldStay.status === 'open') return json({ error: `Room ${room} already has a patient (${heldStay.patient || 'no name'}). Vacate it first.` }, 409);
        await bill().setJSON(lockKey, { id }); // stale lock from a closed room
      }
      const at = new Date().toISOString();
      const stay = { id, room, patient, status: 'open', openedAt: at, openedBy: user.name, v: 1, orders: [], payments: [], log: [] };
      const adv = round2(body.advance);
      if (adv > 0) stay.payments.push({ id: rid(), amount: adv, mode: body.mode === 'online' ? 'online' : 'cash', date, note: 'Advance', at, by: user.name });
      const text = `Opened room ${room}${patient ? ' for ' + patient : ''}${adv > 0 ? ', advance ₹' + adv : ''}`;
      stay.log.push({ at, by: user.name, text });
      stay.lastChange = { at, by: user.name, text };
      await bill().setJSON('open/' + id, stay);
      await bumpRev();
      return json({ stay: slim(stay) });
    }

    let m;
    if ((m = path.match(/^\/stay\/([a-f0-9]+)$/)) && method === 'GET') {
      const stay = await readStay(m[1]);
      if (!stay) return json({ error: 'Not found.' }, 404);
      return json({ stay: { ...stay, ...totals(stay) } });
    }

    if ((m = path.match(/^\/stay\/([a-f0-9]+)\/op$/)) && method === 'POST') {
      const id = m[1];
      const menu = await getMenu();
      const op = String(body.op || '');
      const date = isDate(body.date) ? body.date : null;
      const out = await mutate(id, user, (stay) => {
        if (op === 'item') {
          const it = menu.items.find(x => x.id === body.itemId);
          if (!it) return { error: 'That item is not on the menu.' };
          if (!date) return { error: 'Bad date.' };
          const delta = Math.trunc(Number(body.delta) || 0);
          if (!delta) return { error: 'Nothing to change.' };
          let line = stay.orders.find(o => o.date === date && o.itemId === it.id && o.price === it.price);
          if (!line && delta < 0) line = stay.orders.find(o => o.date === date && o.itemId === it.id); // older price
          if (line) { line.qty += delta; if (line.qty <= 0) stay.orders = stay.orders.filter(o => o !== line); }
          else if (delta > 0) stay.orders.push({ id: rid(), date, itemId: it.id, name: it.name, price: it.price, qty: delta, by: user.name });
          else return { error: 'Nothing to remove.' };
          return { text: `${delta > 0 ? 'Added' : 'Removed'} ${it.name} ×${Math.abs(delta)} (${date})` };
        }
        if (op === 'custom') {
          const name = String(body.name || '').trim().slice(0, 50);
          const price = round2(body.price);
          const qty = Math.max(1, Math.trunc(Number(body.qty) || 1));
          if (!name || !(price >= 0) || !date) return { error: 'Enter the item name and price.' };
          stay.orders.push({ id: rid(), date, itemId: '', name, price, qty, by: user.name, custom: true });
          return { text: `Added ${name} ×${qty} @ ₹${price} (${date})` };
        }
        if (op === 'removeLine') {
          const line = stay.orders.find(o => o.id === body.lineId);
          if (!line) return { error: 'That line is already gone.' };
          stay.orders = stay.orders.filter(o => o !== line);
          return { text: `Removed ${line.name} ×${fmtQty(line.qty)} (${line.date})` };
        }
        if (op === 'payment') {
          const amount = round2(body.amount);
          if (!(amount > 0)) return { error: 'Enter the amount.' };
          if (!date) return { error: 'Bad date.' };
          const mode = body.mode === 'online' ? 'online' : 'cash';
          stay.payments.push({ id: rid(), amount, mode, date, note: String(body.note || '').trim().slice(0, 60), at: new Date().toISOString(), by: user.name });
          return { text: `Received ₹${amount} (${mode === 'online' ? 'GPay' : 'cash'})${body.note ? ' – ' + String(body.note).slice(0, 60) : ''}` };
        }
        if (op === 'removePayment') {
          const p = stay.payments.find(x => x.id === body.paymentId);
          if (!p) return { error: 'That payment is already gone.' };
          stay.payments = stay.payments.filter(x => x !== p);
          return { text: `Removed payment ₹${p.amount} (${p.date})` };
        }
        if (op === 'info') {
          const patient = String(body.patient ?? stay.patient).trim().slice(0, 60);
          const was = stay.patient; stay.patient = patient;
          return { text: `Patient name: ${was || '(none)'} → ${patient || '(none)'}` };
        }
        return { error: 'Unknown action.' };
      });
      if (out.error) return json({ error: out.error }, out.status);
      return json({ stay: { ...out.stay, ...totals(out.stay) } });
    }

    if ((m = path.match(/^\/stay\/([a-f0-9]+)\/close$/)) && method === 'POST') {
      const id = m[1];
      const out = await mutate(id, user, (stay) => { stay.status = 'closed'; stay.closedAt = new Date().toISOString(); stay.closedBy = user.name; return { text: 'Room vacated' }; });
      if (out.error) return json({ error: out.error }, out.status);
      const stay = out.stay;
      await bill().setJSON('closed/' + id, stay);
      await bill().setJSON(`cidx/${stay.closedAt}_${id}`, { id });
      await bill().delete('open/' + id);
      await bill().delete('roomlock/' + encodeURIComponent(String(stay.room).toLowerCase()));
      await bumpRev();
      return json({ stay: { ...stay, ...totals(stay) } });
    }

    if ((m = path.match(/^\/stay\/([a-f0-9]+)\/reopen$/)) && method === 'POST') {
      const id = m[1];
      const stay = await bill().get('closed/' + id, { type: 'json' });
      if (!stay) return json({ error: 'Not found.' }, 404);
      const lockKey = 'roomlock/' + encodeURIComponent(String(stay.room).toLowerCase());
      const lock = await bill().setJSON(lockKey, { id }, { onlyIfNew: true });
      if (!lock.modified) {
        const held = await bill().get(lockKey, { type: 'json' });
        const heldStay = held && held.id !== id && await bill().get('open/' + held.id, { type: 'json' });
        if (heldStay && heldStay.status === 'open') return json({ error: `Room ${stay.room} has a new patient now, so this one can't be reopened.` }, 409);
        await bill().setJSON(lockKey, { id });
      }
      const at = new Date().toISOString();
      const reopened = { ...stay, status: 'open', v: (stay.v || 0) + 1 };
      delete reopened.closedAt; delete reopened.closedBy;
      reopened.log = [...(stay.log || []), { at, by: user.name, text: 'Room reopened' }];
      reopened.lastChange = { at, by: user.name, text: 'Room reopened' };
      await bill().setJSON('open/' + id, reopened);
      await bill().delete('closed/' + id);
      if (stay.closedAt) await bill().delete(`cidx/${stay.closedAt}_${id}`);
      await bumpRev();
      return json({ stay: { ...reopened, ...totals(reopened) } });
    }

    /* ---- history & daily summary ---- */
    if (path === '/history' && method === 'GET') {
      const { blobs } = await bill().list({ prefix: 'cidx/' });
      const keys = blobs.map(b => b.key).sort().reverse();
      const q = String(url.searchParams.get('q') || '').trim().toLowerCase();
      const limit = Math.min(60, Math.max(1, Number(url.searchParams.get('limit')) || 30));
      const out = [];
      for (let i = 0; i < keys.length && out.length < limit; i += 12) {
        const rows = await Promise.all(keys.slice(i, i + 12).map(async k => {
          const ref = await bill().get(k, { type: 'json' });
          return ref && bill().get('closed/' + ref.id, { type: 'json' });
        }));
        rows.filter(Boolean).forEach(s => {
          if (!q || String(s.room).toLowerCase().includes(q) || String(s.patient || '').toLowerCase().includes(q)) out.push(slim(s));
        });
      }
      return json({ stays: out.slice(0, limit), total: keys.length });
    }

    if (path === '/summary' && method === 'GET') {
      const date = url.searchParams.get('date');
      if (!isDate(date)) return json({ error: 'Bad date.' }, 400);
      const open = await listOpen();
      // closed stays can only have food on this day if they were closed on or after it
      const { blobs } = await bill().list({ prefix: 'cidx/' });
      const keys = blobs.map(b => b.key).filter(k => k.slice(5, 15) >= date);
      const closed = (await Promise.all(keys.map(async k => { const ref = await bill().get(k, { type: 'json' }); return ref && bill().get('closed/' + ref.id, { type: 'json' }); }))).filter(Boolean);
      const items = {}; const rooms = [];
      let food = 0, cash = 0, online = 0;
      [...open, ...closed].forEach(s => {
        const day = s.orders.filter(o => o.date === date);
        const pays = s.payments.filter(p => p.date === date);
        const f = day.reduce((a, o) => a + o.price * o.qty, 0);
        pays.forEach(p => { if (p.mode === 'online') online += p.amount; else cash += p.amount; });
        if (!day.length && !pays.length) return;
        food += f;
        day.forEach(o => { const k = o.name + '@' + o.price; (items[k] = items[k] || { name: o.name, price: o.price, qty: 0 }).qty += o.qty; });
        rooms.push({ room: s.room, patient: s.patient, food: round2(f), received: round2(pays.reduce((a, p) => a + p.amount, 0)), closed: s.status === 'closed' });
      });
      rooms.sort((a, b) => String(a.room).localeCompare(String(b.room), undefined, { numeric: true }));
      return json({ date, food: round2(food), cash: round2(cash), online: round2(online), rooms, items: Object.values(items).sort((a, b) => b.qty - a.qty) });
    }

    return json({ error: 'Not found' }, 404);
  };
}
