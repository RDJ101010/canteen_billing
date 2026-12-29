// Builds the bill as simple text lines. The same lines are shown on screen, sent to the
// Bluetooth printer and used for browser printing, so what you preview is what prints.

export const money = (n) => {
  const v = Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  return 'Rs.' + v.toLocaleString('en-IN', { maximumFractionDigits: 2 });
};
export const fmtDMY = (d) => (d ? d.split('-').reverse().join('-') : '');

const rep = (c, n) => c.repeat(Math.max(0, n));
export function twoCol(left, right, w) {
  left = String(left); right = String(right);
  const gap = w - left.length - right.length;
  if (gap >= 1) return left + rep(' ', gap) + right;
  return null;
}
function wrap(text, w) {
  const out = []; let line = '';
  String(text).split(/\s+/).filter(Boolean).forEach(word => {
    while (word.length > w) { if (line) { out.push(line); line = ''; } out.push(word.slice(0, w)); word = word.slice(w); }
    if (!line) line = word; else if ((line + ' ' + word).length <= w) line += ' ' + word; else { out.push(line); line = word; }
  });
  if (line) out.push(line);
  return out.length ? out : [''];
}
const qtyStr = (n) => String(Number.isInteger(n) ? n : Math.round(n * 100) / 100);

export function buildReceipt({ stay, date, kind, showBalance, settings, width, printedBy }) {
  const W = width || 32;
  const L = [];
  const add = (t, o = {}) => L.push({ t, a: o.a || 'l', b: !!o.b, s: o.s || 1 });
  const rule = (c = '-') => add(rep(c, W));
  const row = (l, r, o) => { const t = twoCol(l, r, W); if (t) add(t, o); else { wrap(l, W).forEach(x => add(x, o)); add(rep(' ', W - String(r).length) + r, o); } };

  const hs = settings || {};
  if (hs.hospitalName) wrap(hs.hospitalName, W).forEach(x => add(x, { a: 'c', b: true }));
  if (hs.address) wrap(hs.address, W).forEach(x => add(x, { a: 'c' }));
  if (hs.phone) add('Ph: ' + hs.phone, { a: 'c' });
  if (hs.hospitalName || hs.address || hs.phone) rule();
  add(kind === 'final' ? 'FINAL BILL' : 'DAILY BILL', { a: 'c', b: true });
  rule();
  row('Room: ' + stay.room, kind === 'final' ? '' : 'Date: ' + fmtDMY(date));
  if (stay.patient) wrap('Patient: ' + stay.patient, W).forEach(x => add(x));
  rule();

  const itemLines = (orders) => orders.forEach(o => {
    const amt = Math.round(o.price * o.qty * 100) / 100;
    const right = `${qtyStr(o.qty)}x${qtyStr(o.price)}  ${qtyStr(amt)}`;
    const t = twoCol(o.name, right, W);
    if (t) add(t); else { wrap(o.name, W).forEach(x => add(x)); add(rep(' ', W - right.length) + right); }
  });
  const sum = (orders) => Math.round(orders.reduce((s, o) => s + o.price * o.qty, 0) * 100) / 100;

  let food, paid;
  if (kind === 'final') {
    const days = [...new Set(stay.orders.map(o => o.date))].sort();
    days.forEach(d => {
      add(fmtDMY(d), { b: true });
      const os = stay.orders.filter(o => o.date === d);
      itemLines(os);
      row('Day total', money(sum(os)));
      rule('.');
    });
    if (!days.length) { add('No food items'); rule('.'); }
    food = sum(stay.orders);
    paid = Math.round(stay.payments.reduce((s, p) => s + p.amount, 0) * 100) / 100;
    row('TOTAL FOOD', money(food), { b: true });
    if (stay.payments.length) {
      rule();
      add('Amount received', { b: true });
      stay.payments.forEach(p => row(`${fmtDMY(p.date)} ${p.mode === 'online' ? 'GPay' : 'Cash'}`, money(p.amount)));
      row('TOTAL PAID', money(paid), { b: true });
    }
  } else {
    const os = stay.orders.filter(o => o.date === date);
    if (os.length) itemLines(os); else add('No items today');
    rule();
    row('DAY TOTAL', money(sum(os)), { b: true, s: 1 });
    food = sum(stay.orders.filter(o => o.date <= date));
    paid = Math.round(stay.payments.filter(p => p.date <= date).reduce((s, p) => s + p.amount, 0) * 100) / 100;
    if (showBalance) {
      rule();
      row('Total food till date', money(food));
      row('Total paid', money(paid));
    }
  }

  if (kind === 'final' || showBalance) {
    const bal = Math.round((paid - food) * 100) / 100;
    rule('=');
    if (bal >= 0) row(kind === 'final' ? 'BALANCE TO RETURN' : 'BALANCE LEFT', money(bal), { b: true });
    else row('PLEASE PAY', money(-bal), { b: true });
    rule('=');
  }
  if (hs.footer) wrap(hs.footer, W).forEach(x => add(x, { a: 'c' }));
  return L;
}

export const receiptText = (lines, w) => lines.map(l => {
  if (l.a === 'c') return rep(' ', Math.floor((w - l.t.length) / 2)) + l.t;
  if (l.a === 'r') return rep(' ', w - l.t.length) + l.t;
  return l.t;
}).join('\n');
