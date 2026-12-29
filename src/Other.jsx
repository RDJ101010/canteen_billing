import React, { useEffect, useState } from 'react';
import { api } from './api.js';
import { buildReceipt, receiptText } from './receipt.js';
import { connectPrinter, printLines, printerState, onPrinterChange, forgetPrinter } from './printer.js';
import { sans, mono, C, input, btn, btn2, btnRed, label, card, todayLocal, shiftDay, prettyDate, rupees, clock } from './ui.js';
import { BalanceChip } from './Rooms.jsx';

/* ---------------------------------------------------------------- Today */
export function TodayTab({ B }) {
  const [date, setDate] = useState(todayLocal());
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    api('/summary?date=' + date).then(r => { if (live) { setData(r); setErr(''); } }).catch(e => live && setErr(e.message));
    return () => { live = false; };
  }, [date, B.lastSync > 0 ? Math.floor(B.stays.reduce((a, s) => a + s.v, 0)) : 0]);
  return (
    <div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <button onClick={() => setDate(shiftDay(date, -1))} style={{ ...btn2, padding: '8px 14px' }}>‹</button>
        <input type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)} style={{ ...input, flex: 1, textAlign: 'center' }} />
        <button onClick={() => setDate(shiftDay(date, 1))} style={{ ...btn2, padding: '8px 14px' }}>›</button>
      </div>
      <div style={{ fontSize: 13, color: C.mute, marginBottom: 10 }}>{prettyDate(date)}</div>
      {err && <div style={{ color: C.red, fontSize: 13 }}>{err}</div>}
      {!data ? <div style={{ color: C.mute }}>Loading…</div> : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: 10, marginBottom: 14 }}>
            <Stat l="Food served" v={rupees(data.food)} />
            <Stat l="Received in cash" v={rupees(data.cash)} />
            <Stat l="Received on GPay" v={rupees(data.online)} />
          </div>
          <div style={{ fontWeight: 700, margin: '14px 0 6px' }}>By room</div>
          <div style={{ ...card, padding: 0 }}>
            {data.rooms.length === 0 && <div style={{ padding: 14, color: C.mute, fontSize: 13 }}>No food or payments on this day.</div>}
            {data.rooms.map((r, i) => (
              <div key={i} style={{ display: 'flex', padding: '9px 12px', borderTop: i ? '1px solid #EFECDF' : 'none', fontSize: 14, alignItems: 'center' }}>
                <span style={{ flex: 1 }}><b>Room {r.room}</b> {r.patient && <span style={{ color: C.mute }}>· {r.patient}</span>}{r.closed && <span style={{ color: C.mute, fontSize: 12 }}> · vacated</span>}</span>
                <span style={{ fontFamily: mono, width: 90, textAlign: 'right' }}>{rupees(r.food)}</span>
                <span style={{ fontFamily: mono, width: 90, textAlign: 'right', color: C.green }}>{r.received ? '+' + rupees(r.received) : ''}</span>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 11.5, color: C.mute, margin: '4px 2px' }}>Columns: food · money received</div>
          <div style={{ fontWeight: 700, margin: '14px 0 6px' }}>Items served</div>
          <div style={{ ...card, padding: 0 }}>
            {data.items.length === 0 && <div style={{ padding: 14, color: C.mute, fontSize: 13 }}>Nothing yet.</div>}
            {data.items.map((it, i) => (
              <div key={i} style={{ display: 'flex', padding: '8px 12px', borderTop: i ? '1px solid #EFECDF' : 'none', fontSize: 14 }}>
                <span style={{ flex: 1 }}>{it.name}</span><span style={{ fontFamily: mono, color: C.mute }}>{rupees(it.price)} ×</span><b style={{ fontFamily: mono, width: 44, textAlign: 'right' }}>{it.qty}</b>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
const Stat = ({ l, v }) => (<div style={card}><div style={{ fontSize: 12, color: C.mute }}>{l}</div><div style={{ fontFamily: mono, fontWeight: 600, fontSize: 20, marginTop: 4 }}>{v}</div></div>);

/* ---------------------------------------------------------------- History */
export function HistoryTab({ onOpen }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    const t = setTimeout(() => {
      api('/history?q=' + encodeURIComponent(q)).then(r => { setRows(r.stays); setErr(''); }).catch(e => setErr(e.message));
    }, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [q]);
  const open = async (s) => { try { const r = await api('/stay/' + s.id); onOpen(r.stay); } catch (e) { setErr(e.message); } };
  return (
    <div>
      <input style={input} placeholder="Search room number or patient name" value={q} onChange={e => setQ(e.target.value)} />
      {err && <div style={{ color: C.red, fontSize: 13, marginTop: 8 }}>{err}</div>}
      <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
        {rows === null && <div style={{ color: C.mute }}>Loading…</div>}
        {rows && rows.length === 0 && <div style={{ ...card, color: C.mute, textAlign: 'center' }}>No vacated rooms yet.</div>}
        {rows && rows.map(s => (
          <button key={s.id} onClick={() => open(s)} style={{ ...card, textAlign: 'left', font: 'inherit', cursor: 'pointer' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
              <b style={{ fontSize: 18 }}>Room {s.room}</b><span>{s.patient}</span>
              <span style={{ marginLeft: 'auto' }}><BalanceChip balance={s.balance} /></span>
            </div>
            <div style={{ fontSize: 12.5, color: C.mute, marginTop: 4 }}>{clock(s.openedAt)} → {s.closedAt ? clock(s.closedAt) : ''} · Food {rupees(s.food)} · Paid {rupees(s.paid)}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- Menu */
const GROUPS = ['Breakfast', 'Lunch', 'Dinner', 'Tea & snacks', 'Others'];
export async function putMenu(B, menu, items, settings) {
  try {
    const r = await api('/menu', { method: 'PUT', body: { baseVersion: menu.version, items, settings } });
    B.setMenu(r.menu); return { ok: true, menu: r.menu };
  } catch (e) {
    if (e.status === 409 && e.body && e.body.menu) { B.setMenu(e.body.menu); return { ok: false, error: 'Someone else just changed the menu. The latest version is loaded — please redo your change.' }; }
    return { ok: false, error: e.message };
  }
}

export function MenuTab({ B, menu }) {
  const [draft, setDraft] = useState(menu.items.map(i => ({ ...i })));
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState('');
  const [fresh, setFresh] = useState({ name: '', price: '', group: 'Breakfast' });
  useEffect(() => { if (!dirty) setDraft(menu.items.map(i => ({ ...i }))); }, [menu.version]);
  const upd = (id, patch) => { setDraft(d => d.map(i => (i.id === id ? { ...i, ...patch } : i))); setDirty(true); };
  const add = () => {
    if (!fresh.name.trim()) return;
    setDraft(d => [...d, { id: 'new' + Math.random().toString(36).slice(2, 8), name: fresh.name.trim(), price: Number(fresh.price) || 0, group: fresh.group, active: true, isNew: true }]);
    setFresh({ name: '', price: '', group: fresh.group }); setDirty(true);
  };
  const save = async () => {
    const items = draft.map(i => ({ ...i, id: i.isNew ? undefined : i.id, price: Number(i.price) || 0 }));
    const r = await putMenu(B, menu, items, menu.settings);
    if (r.ok) { setDirty(false); setMsg('Saved ✓'); setDraft(r.menu.items.map(i => ({ ...i }))); } else { setMsg(r.error); setDirty(false); }
  };
  const groups = [...new Set([...GROUPS, ...draft.map(i => i.group)])];
  return (
    <div>
      <div style={{ ...card, marginBottom: 12, fontSize: 13, color: '#5C5948' }}>
        Change a price any time. <b>Old bills keep the price they were billed at</b>; the new price applies to items you add from now on.
        {menu.changedBy && <div style={{ color: C.mute, marginTop: 4 }}>Last saved by {menu.changedBy}, {clock(menu.changedAt)}</div>}
      </div>
      {groups.map(g => {
        const rows = draft.filter(i => i.group === g);
        if (!rows.length) return null;
        return (
          <div key={g} style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: C.mute, textTransform: 'uppercase', margin: '4px 2px 6px' }}>{g}</div>
            <div style={{ ...card, padding: 0 }}>
              {rows.map((i, k) => (
                <div key={i.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 10px', borderTop: k ? '1px solid #EFECDF' : 'none', opacity: i.active ? 1 : 0.5 }}>
                  <input style={{ ...input, flex: 1, minWidth: 0 }} value={i.name} onChange={e => upd(i.id, { name: e.target.value })} />
                  <input style={{ ...input, width: 80, fontFamily: mono }} type="number" inputMode="decimal" value={i.price} onChange={e => upd(i.id, { price: e.target.value })} />
                  <button onClick={() => upd(i.id, { active: !i.active })} title="Hide or show" style={{ ...btn2, padding: '0 10px' }}>{i.active ? 'On' : 'Off'}</button>
                  <button onClick={() => { setDraft(d => d.filter(x => x.id !== i.id)); setDirty(true); }} style={{ border: 'none', background: 'none', color: C.red, fontSize: 20, cursor: 'pointer' }}>×</button>
                </div>
              ))}
            </div>
          </div>
        );
      })}
      <div style={{ ...card, marginTop: 8 }}>
        <div style={{ fontWeight: 700, marginBottom: 6 }}>Add an item</div>
        <input style={input} placeholder="Item name" value={fresh.name} onChange={e => setFresh({ ...fresh, name: e.target.value })} />
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <input style={input} type="number" inputMode="decimal" placeholder="Price ₹" value={fresh.price} onChange={e => setFresh({ ...fresh, price: e.target.value })} />
          <select style={input} value={fresh.group} onChange={e => setFresh({ ...fresh, group: e.target.value })}>{GROUPS.map(g => <option key={g}>{g}</option>)}</select>
        </div>
        <button onClick={add} style={{ ...btn2, width: '100%', marginTop: 8 }}>+ Add to list</button>
      </div>
      <div style={{ position: 'sticky', bottom: 70, marginTop: 14 }}>
        <button onClick={save} disabled={!dirty} style={{ ...btn, width: '100%', opacity: dirty ? 1 : 0.5, boxShadow: '0 2px 10px rgba(0,0,0,.15)' }}>{dirty ? 'Save menu' : 'No changes'}</button>
        {msg && <div style={{ fontSize: 13, marginTop: 6, color: msg.includes('✓') ? C.green : C.red }}>{msg}</div>}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- More: printer, bill header, password */
export function MoreTab({ user, menu, B, onLogout }) {
  const [pr, setPr] = useState(printerState());
  const [pmsg, setPmsg] = useState('');
  const [s, setS] = useState({ ...menu.settings });
  const [smsg, setSmsg] = useState('');
  const [pw, setPw] = useState({ current: '', next: '' });
  const [wmsg, setWmsg] = useState('');
  useEffect(() => onPrinterChange(setPr), []);
  useEffect(() => { setS({ ...menu.settings }); }, [menu.version]);
  const connect = async () => { setPmsg(''); try { const r = await connectPrinter(); setPmsg('Connected to ' + r.name + ' ✓'); } catch (e) { setPmsg(e.name === 'NotFoundError' ? 'No printer chosen.' : e.message); } };
  const test = async () => {
    setPmsg('');
    const w = (() => { try { return Number(localStorage.getItem('bill-width')) || 32; } catch { return 32; } })();
    const lines = [{ t: 'PRINTER TEST', a: 'c', b: true, s: 1 }, { t: '-'.repeat(w), a: 'l' }, { t: 'If you can read this,', a: 'l' }, { t: 'printing works.', a: 'l' }, { t: '0123456789 Rs.1,250.50', a: 'l' }, { t: '-'.repeat(w), a: 'l' }];
    try { await printLines(lines, w); setPmsg('Sent ✓'); } catch (e) { setPmsg(e.message); }
  };
  const saveHeader = async () => {
    const r = await putMenu(B, menu, menu.items, s);
    setSmsg(r.ok ? 'Saved ✓' : r.error);
  };
  const changePw = async () => {
    try { await api('/password', { method: 'POST', body: pw }); setWmsg('Password changed ✓'); setPw({ current: '', next: '' }); } catch (e) { setWmsg(e.message); }
  };
  const msgColor = (m) => (m.includes('✓') ? C.green : C.red);
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div style={card}>
        <div style={{ fontWeight: 700 }}>Bluetooth printer</div>
        <div style={{ fontSize: 13, color: C.mute, margin: '4px 0 8px' }}>Switch the printer on, then tap Connect and choose it from the list. You do this once each time you open the app on a device.</div>
        {!pr.supported && <div style={{ color: C.red, fontSize: 13, marginBottom: 8 }}>This browser can’t use Bluetooth printing. Open the site in Chrome on Android or on a laptop.</div>}
        <div style={{ fontSize: 14, marginBottom: 8, color: pr.name ? C.green : C.mute }}>{pr.name ? `● Connected: ${pr.name}` : 'Not connected'}</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={connect} style={{ ...btn, flex: 1 }}>{pr.name ? 'Change printer' : 'Connect printer'}</button>
          <button onClick={test} style={{ ...btn2, flex: 1 }}>Test print</button>
          {pr.name && <button onClick={forgetPrinter} style={{ ...btn2, color: C.red }}>Disconnect</button>}
        </div>
        {pmsg && <div style={{ fontSize: 13, marginTop: 8, color: msgColor(pmsg) }}>{pmsg}</div>}
        <div style={{ fontSize: 12, color: C.mute, marginTop: 10 }}>Paper size (58 mm / 80 mm) is chosen on the bill screen.</div>
      </div>

      <div style={card}>
        <div style={{ fontWeight: 700 }}>Top and bottom of the bill</div>
        <div style={{ fontSize: 12.5, color: C.mute, margin: '2px 0' }}>Shared by everyone. Leave a line empty to skip it. Use English letters (the printer can’t print Tamil).</div>
        <label style={label}>Name</label><input style={input} value={s.hospitalName || ''} onChange={e => setS({ ...s, hospitalName: e.target.value })} />
        <label style={label}>Address</label><input style={input} value={s.address || ''} onChange={e => setS({ ...s, address: e.target.value })} />
        <label style={label}>Phone</label><input style={input} value={s.phone || ''} onChange={e => setS({ ...s, phone: e.target.value })} />
        <label style={label}>Bottom line</label><input style={input} value={s.footer || ''} onChange={e => setS({ ...s, footer: e.target.value })} />
        <button onClick={saveHeader} style={{ ...btn, width: '100%', marginTop: 12 }}>Save</button>
        {smsg && <div style={{ fontSize: 13, marginTop: 8, color: msgColor(smsg) }}>{smsg}</div>}
      </div>

      <div style={card}>
        <div style={{ fontWeight: 700, marginBottom: 6 }}>Signed in as {user.name}</div>
        <input style={input} type="password" placeholder="Current password" value={pw.current} onChange={e => setPw({ ...pw, current: e.target.value })} />
        <input style={{ ...input, marginTop: 8 }} type="password" placeholder="New password (min 6)" value={pw.next} onChange={e => setPw({ ...pw, next: e.target.value })} />
        <button onClick={changePw} style={{ ...btn2, width: '100%', marginTop: 8 }}>Change password</button>
        {wmsg && <div style={{ fontSize: 13, marginTop: 8, color: msgColor(wmsg) }}>{wmsg}</div>}
        <button onClick={onLogout} style={{ ...btnRed, width: '100%', marginTop: 14 }}>Sign out</button>
      </div>
    </div>
  );
}
