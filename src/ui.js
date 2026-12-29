export const sans = "'Inter', system-ui, sans-serif";
export const mono = "'IBM Plex Mono', ui-monospace, monospace";
export const C = { green: '#2F5233', greenSoft: '#E4EEE0', red: '#B23A2E', redSoft: '#FCECEA', gold: '#C89B3C', ink: '#232323', mute: '#7A776B', line: '#E4E0D4', bg: '#FBF9F3', card: '#fff', blue: '#4A6B80' };

export const input = { width: '100%', boxSizing: 'border-box', border: `1px solid #DAD5C2`, borderRadius: 10, padding: '11px 12px', fontFamily: sans, fontSize: 15, background: '#FEFEFC', minHeight: 44 };
export const btn = { border: 'none', borderRadius: 10, padding: '11px 16px', fontFamily: sans, fontSize: 14, fontWeight: 600, cursor: 'pointer', minHeight: 44, background: C.green, color: '#fff' };
export const btn2 = { ...btn, background: '#fff', color: C.green, border: `1px solid #C7D6C4` };
export const btnRed = { ...btn, background: C.red };
export const label = { display: 'block', fontFamily: sans, fontSize: 12, color: C.mute, margin: '10px 0 4px', fontWeight: 500 };
export const card = { background: C.card, border: `1px solid ${C.line}`, borderRadius: 14, padding: 14 };

export const pad = (n) => String(n).padStart(2, '0');
export const toYMD = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayLocal = () => toYMD(new Date());
export const shiftDay = (ymd, n) => { const d = new Date(ymd + 'T00:00:00'); d.setDate(d.getDate() + n); return toYMD(d); };
export const prettyDate = (ymd) => new Date(ymd + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
export const rupees = (n) => '₹' + (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
export const timeAgo = (iso) => {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return Math.round(s / 60) + ' min ago';
  if (s < 86400) return Math.round(s / 3600) + ' h ago';
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};
export const clock = (iso) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export const calc = (stay, upTo) => {
  const ok = (d) => !upTo || d <= upTo;
  const food = (stay.orders || []).filter(o => ok(o.date)).reduce((s, o) => s + o.price * o.qty, 0);
  const paid = (stay.payments || []).filter(p => ok(p.date)).reduce((s, p) => s + p.amount, 0);
  const r = (n) => Math.round(n * 100) / 100;
  return { food: r(food), paid: r(paid), balance: r(paid - food) };
};
