import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Html5QrcodeScanner } from 'html5-qrcode';
import { Compass, Ticket, Siren, Shield, Settings, LogOut, Moon, Plus, Minus } from 'lucide-react';
import { api } from './api';

const DENS = { LOW: 'bg-emerald-100 text-emerald-800', MEDIUM: 'bg-amber-100 text-amber-800', CRITICAL: 'bg-red-600 text-white animate-pulse' };
const Badge = ({ d }) => <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${DENS[d]}`}>{d}</span>;
const Card = ({ children, className = '' }) => <div className={`rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 ${className}`}>{children}</div>;
const Btn = ({ className = '', ...p }) => <button {...p} className={`rounded-lg bg-red-800 hover:bg-red-900 text-amber-100 font-semibold px-4 py-2 disabled:opacity-50 ${className}`} />;
const Inp = p => <input {...p} className="w-full rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-900 px-3 py-2" />;
const Sel = ({ children, ...p }) => <select {...p} className="rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-900 px-3 py-2">{children}</select>;

function Auth({ onLogin }) {
  const [reg, setReg] = useState(false), [f, setF] = useState({}), [err, setErr] = useState('');
  const go = async () => {
    try {
      const d = await api(reg ? '/auth/register' : '/auth/login', 'POST', f);
      localStorage.setItem('token', d.token);
      onLogin(d.user);
    } catch (e) {
      setErr(e.message);
    }
  };
  return (
    <div className="min-h-screen grid place-items-center p-4">
      <Card className="w-full max-w-sm space-y-3">
        <h1 className="text-2xl font-bold text-red-800 dark:text-amber-400">Puja Planner</h1>
        <p className="text-sm text-slate-500">Plan your pandal hopping, skip the crush.</p>
        {reg && <Inp placeholder="Full name" onChange={e => setF({ ...f, full_name: e.target.value })} />}
        <Inp placeholder="Phone" onChange={e => setF({ ...f, phone: e.target.value })} />
        <Inp type="password" placeholder="Password" onChange={e => setF({ ...f, password: e.target.value })} />
        {err && <p className="text-red-600 text-sm">{err}</p>}
        <Btn className="w-full" onClick={go}>{reg ? 'Create account' : 'Log in'}</Btn>
        <button className="text-sm underline" onClick={() => setReg(!reg)}>
          {reg ? 'Have an account? Log in' : 'New here? Register'}
        </button>
      </Card>
    </div>
  );
}

function Browse({ pandals, reload }) {
  const [zone, setZone] = useState(''), [quiet, setQuiet] = useState(false), [msg, setMsg] = useState('');
  
  useEffect(() => {
    reload();
    const timer = setInterval(reload, 5000);
    return () => clearInterval(timer);
  }, []);

  const hours = Array.from({ length: 6 }, (_, i) => {
    const d = new Date();
    d.setMinutes(0, 0, 0);
    d.setHours(d.getHours() + i + 1);
    return d;
  });
  const fmt = d => {
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:00:00`;
  };
  const [slot, setSlot] = useState({});
  const book = async p => {
    try {
      await api('/passes', 'POST', { pandal_id: p.pandal_id, slot_time: slot[p.pandal_id] || fmt(hours[0]) });
      setMsg('Pass booked for ' + p.pandal_name + '. Find it under Passes.');
    } catch (e) {
      setMsg(e.message);
    }
  };
  const zones = [...new Set(pandals.map(p => p.zone_name))];
  const list = pandals.filter(p => (!zone || p.zone_name === zone) && (!quiet || p.current_density === 'LOW'));

  return (
    <div className="space-y-3">
      <div className="flex gap-2 flex-wrap">
        <Sel value={zone} onChange={e => setZone(e.target.value)}>
          <option value="">All zones</option>
          {zones.map(z => <option key={z}>{z}</option>)}
        </Sel>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={quiet} onChange={e => setQuiet(e.target.checked)} />
          Quiet pandals only
        </label>
        <button className="underline text-sm" onClick={reload}>Refresh</button>
      </div>
      {msg && <p className="text-sm bg-amber-100 dark:bg-amber-900 rounded p-2">{msg}</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {list.map(p => (
          <Card key={p.pandal_id} className="space-y-2">
            <div className="flex justify-between">
              <div>
                <h3 className="font-bold">{p.pandal_name}</h3>
                <p className="text-xs text-slate-500">{p.zone_name} · {p.location_address}</p>
              </div>
              <Badge d={p.current_density} />
            </div>
            <p className="text-sm">{p.current_count}/{p.max_capacity} inside now</p>
            <div className="text-xs">
              Emergency exits: {p.exits.map(e => `${e.exit_location} (${e.status.toLowerCase()})`).join(', ')}
            </div>
            <div className="flex gap-2">
              <Sel onChange={e => setSlot({ ...slot, [p.pandal_id]: e.target.value })}>
                {hours.map(h => <option key={h} value={fmt(h)}>{h.toLocaleTimeString([], { hour: 'numeric' })}</option>)}
              </Sel>
              <Btn onClick={() => book(p)}>Book slot</Btn>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

function Passes() {
  const [ps, setPs] = useState([]);
  useEffect(() => { api('/passes/mine').then(setPs); }, []);

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {!ps.length && <p>No passes yet. Book a slot from Explore.</p>}
      {ps.map(p => (
        <div
          key={p.pass_id}
          className={`max-w-md w-full mx-auto bg-gradient-to-br from-red-900 via-rose-800 to-amber-900 text-amber-100 rounded-2xl shadow-xl overflow-hidden border border-amber-500/30 p-6 ${p.status !== 'BOOKED' && 'opacity-60'}`}
        >
          <div className="flex justify-between items-start border-b border-rose-700/50 pb-3 mb-3">
            <div>
              <span className="text-[10px] uppercase tracking-widest text-amber-300 font-bold">Durga Puja Official Pass</span>
              <h3 className="text-xl font-bold tracking-wide mt-1 text-amber-50">{p.pandal_name}</h3>
            </div>
            <span className="px-2.5 py-1 bg-amber-500/20 text-amber-300 text-xs font-bold rounded-full border border-amber-400/30">
              {p.status}
            </span>
          </div>
          <div className="flex flex-col items-center justify-center bg-white/10 backdrop-blur-md p-4 rounded-xl border border-white/10 my-3">
            <div className="bg-white p-3 rounded-lg shadow-inner">
              <QRCodeSVG value={String(p.pass_id)} size={140} />
            </div>
            <span className="text-xs text-amber-200/90 mt-2 font-mono tracking-wider">Pass #{p.pass_id}</span>
          </div>
          <div className="bg-black/20 p-3 rounded-xl border border-white/5 text-xs flex justify-between">
            <div>
              <p className="text-rose-300 uppercase text-[10px]">Slot Time</p>
              <p className="font-semibold text-white mt-0.5">{p.slot_time}</p>
            </div>
            <div className="text-right">
              <p className="text-rose-300 uppercase text-[10px]">Access Type</p>
              <p className="font-semibold text-white mt-0.5">Virtual Queue</p>
            </div>
          </div>
          <p className="text-[10px] text-amber-200/60 italic text-center mt-3">Show this QR code at the pandal gate for entry.</p>
        </div>
      ))}
    </div>
  );
}

function Gate({ pandals, reload }) {
  const [pid, setPid] = useState(''), [pass, setPass] = useState(''), [msg, setMsg] = useState(''), [scan, setScan] = useState(false);
  const cur = pandals.find(p => p.pandal_id == pid);

  // Auto-refresh crowd counts every 3 seconds so all volunteers stay in sync
  useEffect(() => {
    reload();
    const t = setInterval(reload, 3000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!scan) return;
    const s = new Html5QrcodeScanner('qr', { fps: 8, qrbox: 220 }, false);
    s.render(t => { setPass(t); setScan(false); s.clear(); }, () => {});
    return () => { s.clear().catch(() => {}); };
  }, [scan]);

  const log = async type => {
    try {
      await api('/crowd', 'POST', { pandal_id: pid, type });
      await reload();
      setMsg('Count updated ✓');
    } catch (e) {
      setMsg(e.message);
    }
  };

  const check = async () => {
    try {
      await api(`/passes/${pass}/checkin`, 'POST', { pandal_id: pid });
      await reload();
      setMsg('Checked in ✓');
      setPass('');
    } catch (e) {
      setMsg(e.message);
    }
  };

  return (
    <div className="space-y-4 max-w-md">
      <Sel value={pid} onChange={e => setPid(e.target.value)}>
        <option value="">Select your gate</option>
        {pandals.map(p => <option key={p.pandal_id} value={p.pandal_id}>{p.pandal_name}</option>)}
      </Sel>
      {cur && (
        <Card className="text-center">
          <p className="text-4xl font-bold">
            {cur.current_count}<span className="text-lg text-slate-500"> / {cur.max_capacity}</span>
          </p>
          <Badge d={cur.current_density} />
          <div className="grid grid-cols-2 gap-3 mt-4">
            <Btn className="py-6 text-xl bg-emerald-700" onClick={() => log('ingress')}>
              <Plus className="inline" /> Entry
            </Btn>
            <Btn className="py-6 text-xl" onClick={() => log('egress')}>
              <Minus className="inline" /> Exit
            </Btn>
          </div>
        </Card>
      )}
      <Card className="space-y-2">
        <h3 className="font-bold">Check in a pass</h3>
        <Inp placeholder="Pass ID" value={pass} onChange={e => setPass(e.target.value)} />
        <div className="flex gap-2">
          <Btn onClick={check}>Validate</Btn>
          <Btn className="bg-slate-600" onClick={() => setScan(!scan)}>Scan QR</Btn>
        </div>
        {scan && <div id="qr" />}
      </Card>
      {msg && <p className="text-sm font-semibold">{msg}</p>}
    </div>
  );
}

function Ops({ pandals, reload }) {
  const [st, setSt] = useState(), [al, setAl] = useState([]), [d, setD] = useState({});
  const load = () => {
    api('/stats').then(setSt);
    api('/alerts').then(setAl);
    reload();
  };
  useEffect(() => {
    load();
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, []);

  const max = Math.max(1, ...(st?.zones || []).map(z => +z.footfall));
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Card><p className="text-3xl font-bold">{st?.pandals}</p><p className="text-sm">Total pandals</p></Card>
        <Card><p className="text-3xl font-bold">{st?.activePasses}</p><p className="text-sm">Active passes issued</p></Card>
      </div>
      <Card>
        <h3 className="font-bold mb-2">Zone footfall</h3>
        {st?.zones.map(z => (
          <div key={z.zone_name} className="mb-2 text-sm">
            <div className="flex justify-between"><span>{z.zone_name}</span><span>{z.footfall}</span></div>
            <div className="h-3 rounded bg-slate-200 dark:bg-slate-700">
              <div className="h-3 rounded bg-amber-500" style={{ width: z.footfall / max * 100 + '%' }} />
            </div>
          </div>
        ))}
      </Card>
      <Card>
        <h3 className="font-bold mb-2">Critical alerts</h3>
        {!al.length && <p className="text-sm">All clear.</p>}
        {al.map(a => (
          <div key={a.alert_id} className="flex justify-between items-center border-b py-2 text-sm">
            <span>{a.message}</span>
            <Btn className="!py-1" onClick={() => api(`/alerts/${a.alert_id}/resolve`, 'POST').then(load)}>Resolve</Btn>
          </div>
        ))}
      </Card>
      <Card>
        <h3 className="font-bold mb-2">Emergency exits</h3>
        {pandals.flatMap(p => p.exits.map(e => (
          <div key={e.exit_id} className="flex justify-between items-center py-1 text-sm">
            <span>{p.pandal_name}: {e.exit_location}</span>
            <Sel value={e.status} onChange={x => api(`/exits/${e.exit_id}`, 'PATCH', { status: x.target.value }).then(load)}>
              {['CLEAR', 'CONGESTED', 'BLOCKED'].map(s => <option key={s}>{s}</option>)}
            </Sel>
          </div>
        )))}
      </Card>
      <Card className="space-y-2">
        <h3 className="font-bold">Assign volunteer shift</h3>
        <Sel onChange={e => setD({ ...d, pandal_id: e.target.value })}>
          <option>Pandal</option>
          {pandals.map(p => <option key={p.pandal_id} value={p.pandal_id}>{p.pandal_name}</option>)}
        </Sel>
        <Inp placeholder="Volunteer user ID" onChange={e => setD({ ...d, user_id: e.target.value })} />
        <Inp type="datetime-local" onChange={e => setD({ ...d, shift_start: e.target.value.replace('T', ' ') })} />
        <Inp type="datetime-local" onChange={e => setD({ ...d, shift_end: e.target.value.replace('T', ' ') })} />
        <Btn onClick={() => api('/duty', 'POST', d).then(() => alert('Shift assigned'))}>Assign</Btn>
      </Card>
    </div>
  );
}

function Admin({ pandals, reload }) {
  const [zones, setZones] = useState([]), [users, setUsers] = useState([]), [z, setZ] = useState(''), [p, setP] = useState({});
  const load = () => {
    api('/zones').then(setZones);
    api('/users').then(setUsers);
    reload();
  };
  useEffect(load, []);

  return (
    <div className="space-y-4">
      <Card className="space-y-2">
        <h3 className="font-bold">Zones</h3>
        <div className="flex gap-2">
          <Inp placeholder="New zone" value={z} onChange={e => setZ(e.target.value)} />
          <Btn onClick={() => api('/zones', 'POST', { zone_name: z }).then(() => { setZ(''); load(); })}>Add</Btn>
        </div>
        {zones.map(x => (
          <div key={x.zone_id} className="text-sm flex gap-2">
            {x.zone_name}
            <button className="underline" onClick={() => { const n = prompt('Rename zone', x.zone_name); n && api('/zones/' + x.zone_id, 'PUT', { zone_name: n }).then(load); }}>
              edit
            </button>
          </div>
        ))}
      </Card>
      <Card className="space-y-2">
        <h3 className="font-bold">{p.pandal_id ? 'Edit' : 'Add'} pandal</h3>
        <Sel value={p.zone_id || ''} onChange={e => setP({ ...p, zone_id: e.target.value })}>
          <option value="">Zone</option>
          {zones.map(x => <option key={x.zone_id} value={x.zone_id}>{x.zone_name}</option>)}
        </Sel>
        <Inp placeholder="Name" value={p.pandal_name || ''} onChange={e => setP({ ...p, pandal_name: e.target.value })} />
        <Inp placeholder="Address" value={p.location_address || ''} onChange={e => setP({ ...p, location_address: e.target.value })} />
        <Inp type="number" placeholder="Max capacity" value={p.max_capacity || ''} onChange={e => setP({ ...p, max_capacity: e.target.value })} />
        <Btn onClick={() => api(p.pandal_id ? '/pandals/' + p.pandal_id : '/pandals', p.pandal_id ? 'PUT' : 'POST', p).then(() => { setP({}); load(); })}>
          Save pandal
        </Btn>
        {pandals.map(x => (
          <div key={x.pandal_id} className="text-sm">
            {x.pandal_name} <button className="underline" onClick={() => setP(x)}>edit</button>
          </div>
        ))}
      </Card>
      <Card>
        <h3 className="font-bold mb-2">Users</h3>
        {users.map(u => (
          <div key={u.user_id} className="flex justify-between items-center py-1 text-sm">
            <span>#{u.user_id} {u.full_name} ({u.phone})</span>
            <Sel value={u.role} onChange={e => api(`/users/${u.user_id}/role`, 'PATCH', { role: e.target.value }).then(load)}>
              {['VISITOR', 'VOLUNTEER', 'POLICE', 'COMMITTEE', 'ADMIN'].map(r => <option key={r}>{r}</option>)}
            </Sel>
          </div>
        ))}
      </Card>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(() => { try { return JSON.parse(localStorage.getItem('user')); } catch { return null; } });
  const [pandals, setPandals] = useState([]), [tab, setTab] = useState(''), [dark, setDark] = useState(false);
  const reload = () => api('/pandals').then(setPandals).catch(() => {});

  useEffect(() => {
    if (user) {
      localStorage.setItem('user', JSON.stringify(user));
      reload();
    }
  }, [user]);

  if (!user) return <Auth onLogin={setUser} />;

  const R = user.role, ops = ['POLICE', 'COMMITTEE', 'ADMIN'].includes(R);
  const tabs = [
    ['explore', 'Explore', Compass, 1],
    ['passes', 'Passes', Ticket, 1],
    ['gate', 'Gate', Siren, ['VOLUNTEER', 'ADMIN'].includes(R) || ops],
    ['ops', 'Ops', Shield, ops],
    ['admin', 'Admin', Settings, R === 'ADMIN']
  ].filter(t => t[3]);
  const cur = tab || (R === 'VOLUNTEER' ? 'gate' : ops ? 'ops' : 'explore');
  const logout = () => { localStorage.clear(); setUser(null); };

  return (
    <div className={dark ? 'dark' : ''}>
      <div className="min-h-screen bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 md:flex">
        <aside className="hidden md:flex flex-col w-52 p-4 gap-1 bg-red-950 text-amber-100">
          <h1 className="font-bold text-xl mb-4">Puja Planner</h1>
          {tabs.map(([k, l, I]) => (
            <button key={k} onClick={() => setTab(k)} className={`flex gap-2 items-center rounded-lg px-3 py-2 ${cur === k && 'bg-amber-500 text-red-950'}`}>
              <I size={18} />{l}
            </button>
          ))}
          <button onClick={() => setDark(!dark)} className="flex gap-2 px-3 py-2 mt-auto">
            <Moon size={18} />Theme
          </button>
          <button onClick={logout} className="flex gap-2 px-3 py-2">
            <LogOut size={18} />Log out
          </button>
        </aside>
        <main className="flex-1 p-4 pb-24 md:pb-4 max-w-4xl">
          <header className="md:hidden flex justify-between mb-3">
            <b className="text-red-800 dark:text-amber-400">Puja Planner</b>
            <span className="flex gap-3">
              <Moon onClick={() => setDark(!dark)} />
              <LogOut onClick={logout} />
            </span>
          </header>
          {cur === 'explore' && <Browse pandals={pandals} reload={reload} />}
          {cur === 'passes' && <Passes />}
          {cur === 'gate' && <Gate pandals={pandals} reload={reload} />}
          {cur === 'ops' && <Ops pandals={pandals} reload={reload} />}
          {cur === 'admin' && <Admin pandals={pandals} reload={reload} />}
        </main>
        <nav className="md:hidden fixed bottom-0 inset-x-0 flex bg-red-950 text-amber-100">
          {tabs.map(([k, l, I]) => (
            <button key={k} onClick={() => setTab(k)} className={`flex-1 py-2 flex flex-col items-center text-xs ${cur === k && 'text-amber-400 font-bold'}`}>
              <I size={20} />{l}
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
}