import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, getToken, setToken } from './api.js';
import { sans, C, input, btn, card, calc, rupees, timeAgo } from './ui.js';
import { RoomsTab, RoomView } from './Rooms.jsx';
import { TodayTab, HistoryTab, MenuTab, MoreTab } from './Other.jsx';

function AuthScreen({ onAuthed }) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setError(''); setBusy(true);
    try {
      const r = await api(mode === 'login' ? '/login' : '/signup', { method: 'POST', body: { name, password, code } });
      setToken(r.token); onAuthed(r.user);
    } catch (err) { setError(err.message); }
    setBusy(false);
  };
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, fontFamily: sans }}>
      <form onSubmit={submit} style={{ ...card, width: '100%', maxWidth: 380, padding: 24 }}>
        <h1 style={{ fontSize: 22, margin: '0 0 4px' }}>Canteen Billing</h1>
        <p style={{ margin: '0 0 16px', fontSize: 13, color: C.mute }}>{mode === 'login' ? 'Sign in' : 'Create your staff login'}</p>
        <input style={{ ...input, marginBottom: 10 }} placeholder="Your name" autoComplete="username" value={name} onChange={e => setName(e.target.value)} required />
        <input style={{ ...input, marginBottom: 10 }} type="password" placeholder="Password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={e => setPassword(e.target.value)} required />
        {mode === 'signup' && <input style={{ ...input, marginBottom: 10 }} placeholder="Team code (ask the owner)" value={code} onChange={e => setCode(e.target.value)} required />}
        {error && <div style={{ color: C.red, fontSize: 13, marginBottom: 10 }}>{error}</div>}
        <button disabled={busy} style={{ ...btn, width: '100%' }}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create login'}</button>
        <p style={{ fontSize: 13, color: '#5C5948', textAlign: 'center', marginTop: 14 }}>
          {mode === 'login' ? 'First time? ' : 'Already have a login? '}
          <a href="#" onClick={e => { e.preventDefault(); setError(''); setMode(mode === 'login' ? 'signup' : 'login'); }} style={{ color: C.green, fontWeight: 600 }}>{mode === 'login' ? 'Create login' : 'Sign in'}</a>
        </p>
      </form>
    </div>
  );
}

const stripLog = (s) => { const { log, ...rest } = s; return rest; };

// Keeps the screen in step with the other people using it.
function useBilling(view, me, onAuthLost, notify) {
  const [st, setSt] = useState({ stays: [], menu: null, presence: [], ready: false, error: '', lastSync: 0 });
  const rev = useRef('');
  const viewRef = useRef(view); viewRef.current = view;
  const meRef = useRef(me); meRef.current = me;
  const seen = useRef(new Map());
  const pending = useRef(new Map());
  const queues = useRef(new Map());
  const first = useRef(true);

  const sync = useCallback(async (force) => {
    try {
      const r = await api(`/sync?rev=${force ? '' : encodeURIComponent(rev.current)}&view=${encodeURIComponent(viewRef.current)}`);
      rev.current = r.rev;
      if (r.changed) {
        if (!first.current) r.stays.forEach(s => {
          const was = seen.current.get(s.id);
          if (was !== undefined && was !== s.v && s.lastChange && s.lastChange.by !== meRef.current) notify(s);
        });
        first.current = false;
        r.stays.forEach(s => seen.current.set(s.id, s.v));
      }
      setSt(old => ({
        ...old, presence: r.presence, ready: true, error: '', lastSync: Date.now(),
        ...(r.changed ? { stays: r.stays.map(s => (pending.current.get(s.id) > 0 ? old.stays.find(o => o.id === s.id) || s : s)), menu: r.menu } : {}),
      }));
    } catch (e) {
      if (e.status === 401) onAuthLost();
      setSt(old => ({ ...old, error: e.message || 'Offline' }));
    }
  }, []);

  useEffect(() => {
    sync(true);
    const tick = () => { if (document.visibilityState === 'visible') sync(false); };
    const t = setInterval(tick, 15000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('online', tick);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick); window.removeEventListener('online', tick); };
  }, [sync]);
  useEffect(() => { sync(false); }, [view, sync]);

  // Run a change on one room. The screen updates at once; the server confirms.
  const op = useCallback((stayId, body, optimistic) => {
    if (optimistic) setSt(old => ({ ...old, stays: old.stays.map(s => (s.id === stayId ? optimistic(s) : s)) }));
    pending.current.set(stayId, (pending.current.get(stayId) || 0) + 1);
    const prev = queues.current.get(stayId) || Promise.resolve();
    const next = prev.then(() => api(`/stay/${stayId}/op`, { method: 'POST', body })).then(r => {
      pending.current.set(stayId, pending.current.get(stayId) - 1);
      seen.current.set(stayId, r.stay.v);
      if (!pending.current.get(stayId)) setSt(old => ({ ...old, stays: old.stays.map(s => (s.id === stayId ? stripLog(r.stay) : s)) }));
      return r.stay;
    }).catch(e => {
      pending.current.set(stayId, pending.current.get(stayId) - 1);
      notify(null, e.message);
      sync(true);
    });
    queues.current.set(stayId, next);
    return next;
  }, [sync]);

  const addStay = (stay) => { seen.current.set(stay.id, stay.v); setSt(old => ({ ...old, stays: [...old.stays, stay] })); };
  const dropStay = (id) => setSt(old => ({ ...old, stays: old.stays.filter(s => s.id !== id) }));
  const setMenu = (menu) => setSt(old => ({ ...old, menu }));
  return { ...st, sync, op, addStay, dropStay, setMenu };
}

const TABS = [['rooms', 'Rooms'], ['today', 'Today'], ['history', 'History'], ['menu', 'Menu'], ['more', 'More']];

function Shell({ user, onLogout }) {
  const [tab, setTab] = useState('rooms');
  const [open, setOpen] = useState(null); // { id, room } of the room being looked at
  const [openClosed, setOpenClosed] = useState(null); // a vacated stay being viewed from History
  const [toast, setToast] = useState(null);
  const toastTimer = useRef();
  const showToast = (msg, bad) => { setToast({ msg, bad }); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(null), 4500); };

  const view = openClosed ? 'History: Room ' + openClosed.room : open ? 'Room ' + open.room : TABS.find(t => t[0] === tab)[1];
  const notify = (s, errMsg) => {
    if (errMsg) return showToast(errMsg, true);
    showToast(`${s.lastChange.by} updated Room ${s.room}: ${s.lastChange.text}`);
  };
  const B = useBilling(view, user.name, onLogout, notify);
  const openStay = open && B.stays.find(s => s.id === open.id);
  useEffect(() => { if (open && B.ready && !openStay) { setOpen(null); showToast('That room was vacated.'); } }, [B.stays, B.ready]);

  const others = B.presence.filter(p => !p.me);
  const menu = B.menu || { items: [], settings: {}, version: 0 };

  return (
    <div style={{ fontFamily: sans, color: C.ink, maxWidth: 760, margin: '0 auto', paddingBottom: 84 }}>
      <div style={{ position: 'sticky', top: 0, zIndex: 20, background: C.bg, padding: '10px 14px 8px', borderBottom: `1px solid ${C.line}` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ fontWeight: 700, fontSize: 17 }}>Canteen Billing</div>
          <div style={{ marginLeft: 'auto', fontSize: 12, color: B.error ? C.red : C.mute }}>
            {B.error ? `⚠ ${B.error}` : B.ready ? `● live · ${user.name}` : 'Connecting…'}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6, minHeight: 22 }}>
          {others.length === 0 && <span style={{ fontSize: 12, color: C.mute }}>Only you are online</span>}
          {others.map(p => (
            <span key={p.id} style={{ fontSize: 12, background: C.greenSoft, color: C.green, borderRadius: 20, padding: '2px 10px' }}>
              <b>{p.name}</b>{p.view ? ` · ${p.view}` : ''}
            </span>
          ))}
        </div>
      </div>

      {toast && (
        <div onClick={() => setToast(null)} style={{ position: 'fixed', left: 12, right: 12, top: 76, zIndex: 40, maxWidth: 520, margin: '0 auto', background: toast.bad ? C.red : '#2b3a2d', color: '#fff', padding: '10px 14px', borderRadius: 10, fontSize: 13, boxShadow: '0 4px 16px rgba(0,0,0,.2)' }}>{toast.msg}</div>
      )}

      <div style={{ padding: 14 }}>
        {openClosed ? (
          <RoomView key={openClosed.id} stay={openClosed} readOnly menu={menu} me={user} B={B} others={others}
            onBack={() => setOpenClosed(null)} onReopened={(s) => { setOpenClosed(null); B.sync(true); setTab('rooms'); setOpen({ id: s.id, room: s.room }); }} />
        ) : openStay ? (
          <RoomView key={openStay.id} stay={openStay} menu={menu} me={user} B={B} others={others}
            onBack={() => setOpen(null)} onVacated={() => { B.dropStay(openStay.id); setOpen(null); }} />
        ) : tab === 'rooms' ? <RoomsTab B={B} others={others} onOpen={(st) => setOpen({ id: st.id, room: st.room })} />
          : tab === 'today' ? <TodayTab B={B} />
          : tab === 'history' ? <HistoryTab onOpen={setOpenClosed} />
          : tab === 'menu' ? <MenuTab B={B} menu={menu} />
          : <MoreTab user={user} menu={menu} B={B} onLogout={onLogout} />}
      </div>

      <div style={{ position: 'fixed', bottom: 0, left: 0, right: 0, background: '#fff', borderTop: `1px solid ${C.line}`, zIndex: 30, paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div style={{ display: 'flex', maxWidth: 760, margin: '0 auto' }}>
          {TABS.map(([k, l]) => (
            <button key={k} onClick={() => { setTab(k); setOpen(null); setOpenClosed(null); }}
              style={{ flex: 1, border: 'none', background: 'none', padding: '14px 0', fontFamily: sans, fontSize: 13, fontWeight: tab === k ? 700 : 500, color: tab === k && !open && !openClosed ? C.green : C.mute, borderTop: `3px solid ${tab === k && !open && !openClosed ? C.green : 'transparent'}`, cursor: 'pointer' }}>{l}</button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(!!getToken());
  useEffect(() => {
    if (!getToken()) return;
    api('/me').then(r => setUser(r.user)).catch(() => setToken('')).finally(() => setChecking(false));
  }, []);
  if (checking) return <div style={{ padding: 40, fontFamily: sans, color: C.mute }}>Loading…</div>;
  if (!user) return <AuthScreen onAuthed={setUser} />;
  return <Shell user={user} onLogout={() => { setToken(''); setUser(null); }} />;
}
