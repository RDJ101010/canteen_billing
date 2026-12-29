import React, { useEffect, useMemo, useState } from 'react';
import { api } from './api.js';
import { buildReceipt, receiptText } from './receipt.js';
import { connectPrinter, printLines, browserPrint, printerState, onPrinterChange, forgetPrinter } from './printer.js';
import { sans, mono, C, input, btn, btn2, btnRed, label, card, todayLocal, shiftDay, prettyDate, rupees, timeAgo, clock, calc } from './ui.js';

const Modal = ({ children, onClose, title }) => (
  <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 50, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }} onClick={onClose}>
    <div onClick={e => e.stopPropagation()} style={{ background: C.bg, width: '100%', maxWidth: 560, maxHeight: '92vh', overflow: 'auto', borderRadius: '18px 18px 0 0', padding: 16, boxSizing: 'border-box' }}>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 8 }}>
        <div style={{ fontWeight: 700, fontSize: 16 }}>{title}</div>
        <button onClick={onClose} style={{ marginLeft: 'auto', border: 'none', background: 'none', fontSize: 22, cursor: 'pointer', color: C.mute }}>×</button>
      </div>
      {children}
    </div>
  </div>
);

export function BalanceChip({ balance, big }) {
  const owes = balance < 0;
  return (
    <span style={{ display: 'inline-block', fontFamily: mono, fontWeight: 600, fontSize: big ? 15 : 12.5, padding: big ? '5px 12px' : '2px 9px', borderRadius: 20, background: owes ? C.redSoft : C.greenSoft, color: owes ? C.red : C.green }}>
      {owes ? `Owes ${rupees(-balance)}` : balance === 0 ? 'Settled' : `Credit ${rupees(balance)}`}
    </span>
  );
}

/* ---------------------------------------------------------------- rooms list */
export function RoomsTab({ B, others, onOpen }) {
  const [adding, setAdding] = useState(false);
  const today = todayLocal();
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 12 }}>
        <div style={{ fontWeight: 700, fontSize: 18 }}>Rooms <span style={{ color: C.mute, fontWeight: 500, fontSize: 14 }}>({B.stays.length} with patients)</span></div>
        <button onClick={() => setAdding(true)} style={{ ...btn, marginLeft: 'auto' }}>+ New patient</button>
      </div>
      {B.ready && B.stays.length === 0 && <div style={{ ...card, color: C.mute, textAlign: 'center', padding: 30 }}>No rooms yet. Tap “New patient”, type the room number and the advance amount.</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(210px,1fr))', gap: 12 }}>
        {B.stays.map(s => {
          const t = calc(s);
          const dayFood = s.orders.filter(o => o.date === today).reduce((a, o) => a + o.price * o.qty, 0);
          const here = others.filter(p => p.view === 'Room ' + s.room);
          return (
            <button key={s.id} onClick={() => onOpen(s)} style={{ ...card, textAlign: 'left', cursor: 'pointer', font: 'inherit', borderColor: t.balance < 0 ? '#EAB6AC' : C.line }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <span style={{ fontSize: 26, fontWeight: 700 }}>{s.room}</span>
                <span style={{ fontSize: 14, color: '#3d3b30', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.patient || 'No name'}</span>
              </div>
              <div style={{ marginTop: 6 }}><BalanceChip balance={t.balance} /></div>
              <div style={{ fontSize: 12.5, color: C.mute, marginTop: 8 }}>Today’s food: <b style={{ color: C.ink }}>{rupees(dayFood)}</b></div>
              {s.lastChange && <div style={{ fontSize: 11.5, color: C.mute, marginTop: 4 }}>Last: {s.lastChange.by}, {timeAgo(s.lastChange.at)}</div>}
              {here.length > 0 && <div style={{ fontSize: 11.5, color: C.green, marginTop: 4, fontWeight: 600 }}>● {here.map(p => p.name).join(', ')} {here.length > 1 ? 'are' : 'is'} in this room</div>}
            </button>
          );
        })}
      </div>
      {adding && <NewStay B={B} onClose={() => setAdding(false)} onCreated={(st) => { setAdding(false); onOpen(st); }} />}
    </div>
  );
}

function NewStay({ B, onClose, onCreated }) {
  const [room, setRoom] = useState(''); const [patient, setPatient] = useState('');
  const [advance, setAdvance] = useState(''); const [mode, setMode] = useState('cash');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const go = async () => {
    setErr(''); setBusy(true);
    try {
      const r = await api('/stays', { method: 'POST', body: { room, patient, advance: Number(advance) || 0, mode, date: todayLocal() } });
      B.addStay(r.stay); onCreated(r.stay);
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <Modal title="New patient" onClose={onClose}>
      <label style={label}>Room number</label>
      <input style={input} value={room} onChange={e => setRoom(e.target.value)} placeholder="e.g. 204" autoFocus />
      <label style={label}>Patient name (optional)</label>
      <input style={input} value={patient} onChange={e => setPatient(e.target.value)} />
      <label style={label}>Advance paid (₹, optional)</label>
      <input style={input} type="number" inputMode="decimal" value={advance} onChange={e => setAdvance(e.target.value)} />
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        {[['cash', 'Cash'], ['online', 'GPay']].map(([k, l]) => <button key={k} onClick={() => setMode(k)} style={mode === k ? btn : btn2}>{l}</button>)}
      </div>
      {err && <div style={{ color: C.red, fontSize: 13, marginTop: 10 }}>{err}</div>}
      <button disabled={busy || !room.trim()} onClick={go} style={{ ...btn, width: '100%', marginTop: 16, opacity: busy || !room.trim() ? 0.6 : 1 }}>{busy ? 'Saving…' : 'Start'}</button>
    </Modal>
  );
}

/* ---------------------------------------------------------------- one room */
export function RoomView({ stay, menu, me, B, others, onBack, onVacated, onReopened, readOnly }) {
  const [date, setDate] = useState(todayLocal());
  const [log, setLog] = useState(null);
  const [showLog, setShowLog] = useState(false);
  const [bill, setBill] = useState(null);
  const [custom, setCustom] = useState(null);
  const [pay, setPay] = useState({ amount: '', mode: 'cash', note: '' });
  const [msg, setMsg] = useState('');
  const t = calc(stay);
  const dayLines = stay.orders.filter(o => o.date === date);
  const dayTotal = dayLines.reduce((a, o) => a + o.price * o.qty, 0);
  const here = (others || []).filter(p => p.view === 'Room ' + stay.room);

  useEffect(() => {
    if (!showLog) return;
    api('/stay/' + stay.id).then(r => setLog(r.stay.log || [])).catch(() => {});
  }, [showLog, stay.v, stay.id]);

  const qtyOf = (itemId) => stay.orders.filter(o => o.date === date && o.itemId === itemId).reduce((a, o) => a + o.qty, 0);
  const step = (it, delta) => B.op(stay.id, { op: 'item', itemId: it.id, delta, date }, (s) => {
    let orders = s.orders.map(o => ({ ...o }));
    let line = orders.find(o => o.date === date && o.itemId === it.id && o.price === it.price);
    if (!line && delta < 0) line = orders.find(o => o.date === date && o.itemId === it.id);
    if (line) { line.qty += delta; if (line.qty <= 0) orders = orders.filter(o => o !== line); }
    else if (delta > 0) orders.push({ id: 'tmp' + Math.random(), date, itemId: it.id, name: it.name, price: it.price, qty: delta });
    return { ...s, orders };
  });
  const removeLine = (l) => B.op(stay.id, { op: 'removeLine', lineId: l.id }, (s) => ({ ...s, orders: s.orders.filter(o => o.id !== l.id) }));
  const addCustom = () => {
    if (!custom.name.trim() || !(Number(custom.price) >= 0) || custom.price === '') return;
    B.op(stay.id, { op: 'custom', name: custom.name, price: Number(custom.price), qty: Number(custom.qty) || 1, date });
    setCustom(null);
  };
  const addPayment = () => {
    if (!(Number(pay.amount) > 0)) return;
    B.op(stay.id, { op: 'payment', amount: Number(pay.amount), mode: pay.mode, note: pay.note, date });
    setPay({ amount: '', mode: pay.mode, note: '' });
  };
  const vacate = async () => {
    if (!window.confirm(`Vacate Room ${stay.room}? The record stays in History.`)) return;
    try { await api(`/stay/${stay.id}/close`, { method: 'POST' }); onVacated(); } catch (e) { setMsg(e.message); }
  };
  const reopen = async () => {
    try { const r = await api(`/stay/${stay.id}/reopen`, { method: 'POST' }); onReopened(r.stay); } catch (e) { setMsg(e.message); }
  };

  const groups = useMemo(() => {
    const g = {};
    (menu.items || []).filter(i => i.active).forEach(i => { (g[i.group] = g[i.group] || []).push(i); });
    return g;
  }, [menu]);

  return (
    <div>
      <button onClick={onBack} style={{ ...btn2, marginBottom: 10 }}>← Back</button>
      {here.length > 0 && <div style={{ background: C.greenSoft, color: C.green, borderRadius: 10, padding: '8px 12px', fontSize: 13, marginBottom: 10, fontWeight: 600 }}>● {here.map(p => p.name).join(', ')} {here.length > 1 ? 'are' : 'is'} also in this room — changes appear live.</div>}
      {msg && <div style={{ background: C.redSoft, color: C.red, borderRadius: 10, padding: '8px 12px', fontSize: 13, marginBottom: 10 }}>{msg}</div>}

      <div style={{ ...card, marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 30, fontWeight: 700 }}>Room {stay.room}</span>
          <PatientName stay={stay} B={B} readOnly={readOnly} />
        </div>
        <div style={{ marginTop: 8, display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
          <BalanceChip balance={t.balance} big />
          <span style={{ fontSize: 13, color: C.mute }}>Food {rupees(t.food)} · Paid {rupees(t.paid)}</span>
        </div>
        <div style={{ fontSize: 12, color: C.mute, marginTop: 6 }}>
          Opened {clock(stay.openedAt)} by {stay.openedBy}
          {stay.lastChange && <> · Last change: <b>{stay.lastChange.by}</b>, {timeAgo(stay.lastChange.at)}</>}
          {readOnly && stay.closedAt && <> · <b>Vacated</b> {clock(stay.closedAt)} by {stay.closedBy}</>}
        </div>
      </div>

      {/* day picker */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <button onClick={() => setDate(shiftDay(date, -1))} style={{ ...btn2, padding: '8px 14px' }}>‹</button>
        <input type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)} style={{ ...input, flex: 1, textAlign: 'center' }} />
        <button onClick={() => setDate(shiftDay(date, 1))} style={{ ...btn2, padding: '8px 14px' }}>›</button>
      </div>
      <div style={{ fontSize: 13, color: C.mute, marginBottom: 8 }}>{prettyDate(date)}{date === todayLocal() ? ' · today' : ''}</div>

      {!readOnly && (
        <div style={{ marginBottom: 12 }}>
          {(menu.items || []).filter(i => i.active).length === 0 && <div style={{ ...card, color: C.mute, fontSize: 13 }}>The menu is empty. Open the <b>Menu</b> tab and add your items and prices first.</div>}
          {Object.entries(groups).map(([g, items]) => (
            <div key={g} style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: C.mute, textTransform: 'uppercase', letterSpacing: 0.5, margin: '8px 2px 6px' }}>{g}</div>
              <div style={{ ...card, padding: 0 }}>
                {items.map((it, i) => {
                  const q = qtyOf(it.id);
                  return (
                    <div key={it.id} style={{ display: 'flex', alignItems: 'center', padding: '8px 12px', borderTop: i ? `1px solid #EFECDF` : 'none', background: q ? '#F4F8F2' : 'transparent' }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 15, fontWeight: 500 }}>{it.name}</div>
                        <div style={{ fontSize: 12.5, color: C.mute, fontFamily: mono }}>{rupees(it.price)}</div>
                      </div>
                      <button onClick={() => step(it, -1)} disabled={!q} style={{ ...btn2, width: 44, padding: 0, fontSize: 20, opacity: q ? 1 : 0.35 }}>−</button>
                      <div style={{ width: 38, textAlign: 'center', fontFamily: mono, fontWeight: 600, fontSize: 16 }}>{q}</div>
                      <button onClick={() => step(it, 1)} style={{ ...btn, width: 44, padding: 0, fontSize: 20 }}>+</button>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          {custom ? (
            <div style={{ ...card, marginTop: 8 }}>
              <label style={label}>Other item</label>
              <input style={input} placeholder="Item name" value={custom.name} onChange={e => setCustom({ ...custom, name: e.target.value })} />
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <input style={input} type="number" inputMode="decimal" placeholder="Price ₹" value={custom.price} onChange={e => setCustom({ ...custom, price: e.target.value })} />
                <input style={{ ...input, width: 90 }} type="number" inputMode="numeric" placeholder="Qty" value={custom.qty} onChange={e => setCustom({ ...custom, qty: e.target.value })} />
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <button onClick={addCustom} style={btn}>Add</button><button onClick={() => setCustom(null)} style={btn2}>Cancel</button>
              </div>
            </div>
          ) : <button onClick={() => setCustom({ name: '', price: '', qty: '1' })} style={{ ...btn2, width: '100%', marginTop: 4 }}>+ Other item (not on menu)</button>}
        </div>
      )}

      <div style={{ ...card, marginBottom: 12 }}>
        <div style={{ fontWeight: 700, marginBottom: 6 }}>Food on {prettyDate(date)}</div>
        {dayLines.length === 0 && <div style={{ color: C.mute, fontSize: 13 }}>Nothing added for this day.</div>}
        {dayLines.map(l => (
          <div key={l.id} style={{ display: 'flex', alignItems: 'center', padding: '5px 0', fontSize: 14, borderTop: '1px solid #F2EFE4' }}>
            <span style={{ flex: 1 }}>{l.name} <span style={{ color: C.mute, fontFamily: mono, fontSize: 12.5 }}>× {l.qty} @ {rupees(l.price)}</span></span>
            <span style={{ fontFamily: mono }}>{rupees(l.price * l.qty)}</span>
            {!readOnly && (l.custom || !l.itemId) && <button onClick={() => removeLine(l)} style={{ border: 'none', background: 'none', color: C.red, fontSize: 18, cursor: 'pointer', marginLeft: 6 }}>×</button>}
          </div>
        ))}
        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, marginTop: 8, paddingTop: 8, borderTop: `1.5px solid ${C.line}` }}><span>Day total</span><span style={{ fontFamily: mono }}>{rupees(dayTotal)}</span></div>
      </div>

      <div style={{ ...card, marginBottom: 12 }}>
        <div style={{ fontWeight: 700, marginBottom: 6 }}>Money received</div>
        {stay.payments.length === 0 && <div style={{ color: C.mute, fontSize: 13 }}>No payments yet.</div>}
        {stay.payments.map(p => (
          <div key={p.id} style={{ display: 'flex', alignItems: 'center', padding: '5px 0', fontSize: 13.5, borderTop: '1px solid #F2EFE4' }}>
            <span style={{ flex: 1 }}>{prettyDate(p.date)} · {p.mode === 'online' ? 'GPay' : 'Cash'}{p.note ? ` · ${p.note}` : ''}<span style={{ color: C.mute }}> · {p.by}</span></span>
            <span style={{ fontFamily: mono, color: C.green }}>+{rupees(p.amount)}</span>
            {!readOnly && <button onClick={() => window.confirm('Remove this payment?') && B.op(stay.id, { op: 'removePayment', paymentId: p.id }, (s) => ({ ...s, payments: s.payments.filter(x => x.id !== p.id) }))} style={{ border: 'none', background: 'none', color: C.red, fontSize: 18, cursor: 'pointer', marginLeft: 6 }}>×</button>}
          </div>
        ))}
        {!readOnly && (
          <div style={{ marginTop: 10 }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <input style={input} type="number" inputMode="decimal" placeholder="Amount ₹" value={pay.amount} onChange={e => setPay({ ...pay, amount: e.target.value })} />
              <select style={{ ...input, width: 110 }} value={pay.mode} onChange={e => setPay({ ...pay, mode: e.target.value })}><option value="cash">Cash</option><option value="online">GPay</option></select>
            </div>
            <input style={{ ...input, marginTop: 8 }} placeholder="Note (optional)" value={pay.note} onChange={e => setPay({ ...pay, note: e.target.value })} />
            <button onClick={addPayment} style={{ ...btn, width: '100%', marginTop: 8 }}>Add payment</button>
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
        <button onClick={() => setBill({ kind: 'day' })} style={btn}>🖨 Daily bill</button>
        <button onClick={() => setBill({ kind: 'final' })} style={btn2}>🖨 Final bill</button>
      </div>
      {readOnly ? <button onClick={reopen} style={{ ...btn2, width: '100%' }}>Reopen this room</button>
        : <button onClick={vacate} style={{ ...btnRed, width: '100%' }}>Vacate room</button>}

      <button onClick={() => setShowLog(!showLog)} style={{ ...btn2, width: '100%', marginTop: 14 }}>{showLog ? 'Hide' : 'Show'} who changed what</button>
      {showLog && (
        <div style={{ ...card, marginTop: 8, fontSize: 13 }}>
          {!log ? 'Loading…' : [...log].reverse().map((l, i) => (
            <div key={i} style={{ padding: '5px 0', borderTop: i ? '1px solid #F2EFE4' : 'none' }}>
              <b>{l.by}</b> <span style={{ color: C.mute }}>· {clock(l.at)}</span><div>{l.text}</div>
            </div>
          ))}
        </div>
      )}

      {bill && <BillModal stay={stay} date={date} kind={bill.kind} settings={menu.settings} onClose={() => setBill(null)} me={me} />}
    </div>
  );
}

function PatientName({ stay, B, readOnly }) {
  const [edit, setEdit] = useState(false); const [v, setV] = useState(stay.patient || '');
  if (edit) return (
    <span style={{ display: 'inline-flex', gap: 6 }}>
      <input autoFocus style={{ ...input, width: 180, minHeight: 36, padding: '6px 10px' }} value={v} onChange={e => setV(e.target.value)} />
      <button style={{ ...btn, minHeight: 36, padding: '0 12px' }} onClick={() => { B.op(stay.id, { op: 'info', patient: v }, s => ({ ...s, patient: v })); setEdit(false); }}>Save</button>
    </span>
  );
  return <span style={{ fontSize: 18 }}>{stay.patient || <i style={{ color: C.mute }}>no name</i>} {!readOnly && <a href="#" onClick={e => { e.preventDefault(); setV(stay.patient || ''); setEdit(true); }} style={{ fontSize: 12, color: C.green }}>edit</a>}</span>;
}

/* ---------------------------------------------------------------- bill preview & printing */
function BillModal({ stay, date, kind, settings, onClose, me }) {
  const [showBalance, setShowBalance] = useState(true);
  const [width, setWidth] = useState(() => { try { return Number(localStorage.getItem('bill-width')) || 32; } catch { return 32; } });
  const [pr, setPr] = useState(printerState());
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => onPrinterChange(setPr), []);
  const setW = (w) => { setWidth(w); try { localStorage.setItem('bill-width', String(w)); } catch {} };
  const lines = useMemo(() => buildReceipt({ stay, date, kind, showBalance, settings, width }), [stay, date, kind, showBalance, settings, width]);
  const text = receiptText(lines, width);

  const print = async () => {
    setBusy(true); setStatus('');
    try { await printLines(lines, width); setStatus('Sent to printer ✓'); }
    catch (e) { setStatus(e && e.name === 'NotFoundError' ? 'No printer chosen.' : (e.message || 'Could not print.')); }
    setBusy(false);
  };
  const share = async () => {
    try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); setStatus('Copied ✓'); } } catch {}
  };
  return (
    <Modal title={kind === 'final' ? `Final bill · Room ${stay.room}` : `Daily bill · Room ${stay.room}`} onClose={onClose}>
      {kind === 'day' && (
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, marginBottom: 10 }}>
          <input type="checkbox" checked={showBalance} onChange={e => setShowBalance(e.target.checked)} style={{ width: 20, height: 20 }} />
          Show advance paid and balance on this bill
        </label>
      )}
      <div style={{ background: '#fff', border: `1px dashed #bbb`, borderRadius: 8, padding: 12, overflowX: 'auto' }}>
        <pre style={{ margin: 0, fontFamily: mono, fontSize: width === 48 ? 10.5 : 13, lineHeight: 1.35, whiteSpace: 'pre' }}>{text}</pre>
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '12px 0 6px', fontSize: 13 }}>
        Paper: <button onClick={() => setW(32)} style={{ ...(width === 32 ? btn : btn2), padding: '6px 12px', minHeight: 34 }}>58 mm</button>
        <button onClick={() => setW(48)} style={{ ...(width === 48 ? btn : btn2), padding: '6px 12px', minHeight: 34 }}>80 mm</button>
      </div>
      <div style={{ fontSize: 12.5, color: pr.name ? C.green : C.mute, marginBottom: 8 }}>
        {!pr.supported ? 'This browser cannot use Bluetooth printers (use Chrome on Android or a laptop).' : pr.name ? `● Printer connected: ${pr.name}` : 'Printer not connected yet — the first Print will ask you to pick it.'}
      </div>
      <button disabled={busy} onClick={print} style={{ ...btn, width: '100%', opacity: busy ? 0.6 : 1 }}>{busy ? 'Printing…' : '🖨 Print on Bluetooth printer'}</button>
      {status && <div style={{ fontSize: 13, marginTop: 8, color: status.includes('✓') ? C.green : C.red }}>{status}</div>}
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button onClick={() => browserPrint(text, width === 48 ? 80 : 58)} style={{ ...btn2, flex: 1 }}>Browser print</button>
        <button onClick={share} style={{ ...btn2, flex: 1 }}>Share / copy text</button>
      </div>
    </Modal>
  );
}
export { Modal };
