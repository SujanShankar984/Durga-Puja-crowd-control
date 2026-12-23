import express from 'express'; 
import cors from 'cors'; 
import jwt from 'jsonwebtoken'; 
import bcrypt from 'bcryptjs'; 
import 'dotenv/config';
import { pool } from './db.js';

const app = express(); 
app.use(cors(), express.json()); 
const S = process.env.JWT_SECRET;

const wrap = f => (q, r) => f(q, r).catch(e => { console.error(e); r.status(500).json({ error: 'Server error' }); });

const auth = (...roles) => (q, r, n) => { 
  try { 
    q.user = jwt.verify((q.headers.authorization || '').slice(7), S);
    if (roles.length && !roles.includes(q.user.role) && q.user.role !== 'ADMIN') return r.status(403).json({ error: 'Forbidden' }); 
    n(); 
  } catch { 
    r.status(401).json({ error: 'Login required' }); 
  } 
};

const sign = u => jwt.sign({ id: u.user_id, role: u.role, name: u.full_name }, S, { expiresIn: '12h' });

app.post('/api/auth/register', wrap(async (q, r) => { 
  const { full_name, phone, password } = q.body;
  if (!full_name || !phone || (password || '').length < 6) return r.status(400).json({ error: 'Name, phone and 6+ char password required' });
  try { 
    const [x] = await pool.query('INSERT INTO VISITOR(full_name,phone,password_hash) VALUES(?,?,?)', [full_name, phone, await bcrypt.hash(password, 10)]);
    const u = { user_id: x.insertId, role: 'VISITOR', full_name }; 
    r.json({ token: sign(u), user: { id: u.user_id, role: u.role, name: full_name } });
  } catch (e) { 
    if (e.code === 'ER_DUP_ENTRY') return r.status(409).json({ error: 'Phone already registered' }); 
    throw e; 
  } 
}));

app.post('/api/auth/login', wrap(async (q, r) => { 
  const [[u]] = await pool.query('SELECT * FROM VISITOR WHERE phone=?', [q.body.phone]);
  if (!u || !(await bcrypt.compare(q.body.password || '', u.password_hash))) return r.status(401).json({ error: 'Wrong phone or password' });
  r.json({ token: sign(u), user: { id: u.user_id, role: u.role, name: u.full_name } }); 
}));

app.get('/api/zones', wrap(async (q, r) => r.json((await pool.query('SELECT * FROM ZONE'))[0])));

app.get('/api/pandals', wrap(async (q, r) => { 
  const [p] = await pool.query('SELECT p.*,z.zone_name FROM PANDAL p JOIN ZONE z USING(zone_id) ORDER BY pandal_name');
  const [e] = await pool.query('SELECT * FROM EMERGENCY_EXIT'); 
  r.json(p.map(x => ({ ...x, exits: e.filter(y => y.pandal_id === x.pandal_id) }))); 
}));

// Booking: transaction + row lock on pandal so a slot never overbooks; duplicates -> 409 via UNIQUE key
app.post('/api/passes', auth(), wrap(async (q, r) => { 
  const { pandal_id, slot_time } = q.body; 
  const c = await pool.getConnection();
  try { 
    await c.beginTransaction(); 
    const [[p]] = await c.query('SELECT max_capacity FROM PANDAL WHERE pandal_id=? FOR UPDATE', [pandal_id]);
    if (!p) { await c.rollback(); return r.status(404).json({ error: 'Pandal not found' }); }
    const [[n]] = await c.query("SELECT COUNT(*) n FROM PASS_SLOT WHERE pandal_id=? AND slot_time=? AND status IN('BOOKED','CHECKED_IN')", [pandal_id, slot_time]);
    if (n.n >= p.max_capacity) { await c.rollback(); return r.status(409).json({ error: 'This slot is full' }); }
    const [x] = await c.query('INSERT INTO PASS_SLOT(user_id,pandal_id,slot_time) VALUES(?,?,?)', [q.user.id, pandal_id, slot_time]);
    await c.commit(); 
    r.json({ pass_id: x.insertId });
  } catch (e) { 
    await c.rollback(); 
    if (e.code === 'ER_DUP_ENTRY') return r.status(409).json({ error: 'You already booked this slot' }); 
    throw e; 
  } finally { 
    c.release(); 
  } 
}));

app.get('/api/passes/mine', auth(), wrap(async (q, r) => { 
  r.json((await pool.query('SELECT s.*,p.pandal_name FROM PASS_SLOT s JOIN PANDAL p USING(pandal_id) WHERE user_id=? ORDER BY slot_time DESC', [q.user.id]))[0]); 
}));

// Single-use Check-in route: no time limit, becomes unusable (CHECKED_IN) after one scan
app.post('/api/passes/:id/checkin', auth('VOLUNTEER', 'POLICE', 'COMMITTEE'), wrap(async (q, r) => { 
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const [[pass]] = await c.query("SELECT pandal_id, status FROM PASS_SLOT WHERE pass_id=? FOR UPDATE", [q.params.id]);
    if (!pass) { await c.rollback(); return r.status(404).json({ error: 'Pass not found' }); }
    if (pass.status !== 'BOOKED') { await c.rollback(); return r.status(409).json({ error: 'Pass already used' }); }

    // 1. Mark pass as checked in (permanently unusable for future scans)
    await c.query("UPDATE PASS_SLOT SET status='CHECKED_IN' WHERE pass_id=?", [q.params.id]);

    // 2. Fetch pandal & increment crowd count
    const [[p]] = await c.query('SELECT * FROM PANDAL WHERE pandal_id=? FOR UPDATE', [pass.pandal_id]);
    await c.query('INSERT INTO CROWD_LOG(pandal_id,ingress_count,egress_count) VALUES(?,1,0)', [pass.pandal_id]);
    
    const cnt = p.current_count + 1;
    const pct = (cnt / p.max_capacity) * 100;
    const d = pct > 85 ? 'CRITICAL' : pct >= 50 ? 'MEDIUM' : 'LOW';
    
    await c.query('UPDATE PANDAL SET current_count=?, current_density=? WHERE pandal_id=?', [cnt, d, pass.pandal_id]);
    
    if (d === 'CRITICAL' && p.current_density !== 'CRITICAL') {
      await c.query("INSERT INTO ALERT_LOG(pandal_id,alert_type,message) VALUES(?,'CROWD_THRESHOLD',?)", [pass.pandal_id, `${p.pandal_name} crossed 85% capacity (${cnt}/${p.max_capacity})`]);
    }

    await c.commit();
    r.json({ ok: true, current_count: cnt, current_density: d });
  } catch (e) {
    await c.rollback();
    throw e;
  } finally {
    c.release();
  }
}));

// Gate log + recount + density + alert when crossing 85% (single transaction)
app.post('/api/crowd', auth('VOLUNTEER', 'POLICE', 'COMMITTEE'), wrap(async (q, r) => { 
  const { pandal_id, type } = q.body; 
  const c = await pool.getConnection();
  try { 
    await c.beginTransaction(); 
    const [[p]] = await c.query('SELECT * FROM PANDAL WHERE pandal_id=? FOR UPDATE', [pandal_id]);
    if (!p) { await c.rollback(); return r.status(404).json({ error: 'Pandal not found' }); }
    const inn = type === 'ingress' ? 1 : 0; 
    await c.query('INSERT INTO CROWD_LOG(pandal_id,ingress_count,egress_count) VALUES(?,?,?)', [pandal_id, inn, 1 - inn]);
    const cnt = Math.max(0, p.current_count + (inn ? 1 : -1)); 
    const pct = cnt / p.max_capacity * 100; 
    const d = pct > 85 ? 'CRITICAL' : pct >= 50 ? 'MEDIUM' : 'LOW';
    await c.query('UPDATE PANDAL SET current_count=?,current_density=? WHERE pandal_id=?', [cnt, d, pandal_id]);
    if (d === 'CRITICAL' && p.current_density !== 'CRITICAL') {
      await c.query("INSERT INTO ALERT_LOG(pandal_id,alert_type,message) VALUES(?,'CROWD_THRESHOLD',?)", [pandal_id, `${p.pandal_name} crossed 85% capacity (${cnt}/${p.max_capacity})`]);
    }
    await c.commit(); 
    r.json({ current_count: cnt, current_density: d });
  } catch (e) { 
    await c.rollback(); 
    throw e; 
  } finally { 
    c.release(); 
  } 
}));

const ops = auth('POLICE', 'COMMITTEE');

app.get('/api/stats', ops, wrap(async (q, r) => { 
  const [[a]] = await pool.query("SELECT COUNT(*) n FROM PASS_SLOT WHERE status IN('BOOKED','CHECKED_IN')");
  const [[t]] = await pool.query('SELECT COUNT(*) n FROM PANDAL'); 
  const [z] = await pool.query('SELECT z.zone_name,COALESCE(SUM(p.current_count),0) footfall FROM ZONE z LEFT JOIN PANDAL p USING(zone_id) GROUP BY z.zone_id');
  r.json({ pandals: t.n, activePasses: a.n, zones: z }); 
}));

app.get('/api/alerts', ops, wrap(async (q, r) => r.json((await pool.query('SELECT a.*,p.pandal_name FROM ALERT_LOG a JOIN PANDAL p USING(pandal_id) WHERE is_resolved=FALSE ORDER BY created_at DESC'))[0])));

app.post('/api/alerts/:id/resolve', ops, wrap(async (q, r) => { 
  await pool.query('UPDATE ALERT_LOG SET is_resolved=TRUE WHERE alert_id=?', [q.params.id]); 
  r.json({ ok: true }); 
}));

app.patch('/api/exits/:id', ops, wrap(async (q, r) => { 
  const [[e]] = await pool.query('SELECT * FROM EMERGENCY_EXIT WHERE exit_id=?', [q.params.id]); 
  if (!e) return r.status(404).json({ error: 'Not found' });
  await pool.query('UPDATE EMERGENCY_EXIT SET status=? WHERE exit_id=?', [q.body.status, q.params.id]);
  if (q.body.status === 'BLOCKED') {
    await pool.query("INSERT INTO ALERT_LOG(pandal_id,alert_type,message) VALUES(?,'EXIT_BLOCKED',?)", [e.pandal_id, `Exit blocked: ${e.exit_location}`]); 
  }
  r.json({ ok: true }); 
}));

app.post('/api/duty', ops, wrap(async (q, r) => { 
  const { pandal_id, user_id, shift_start, shift_end } = q.body; 
  let [[v]] = await pool.query('SELECT volunteer_id FROM VOLUNTEER WHERE user_id=?', [user_id]);
  if (!v) { 
    const [x] = await pool.query('INSERT INTO VOLUNTEER(user_id) VALUES(?)', [user_id]); 
    v = { volunteer_id: x.insertId }; 
  }
  await pool.query('INSERT INTO PANDAL_DUTY VALUES(?,?,?,?)', [pandal_id, v.volunteer_id, shift_start, shift_end]); 
  r.json({ ok: true }); 
}));
app.get('/api/duty/mine', auth('VOLUNTEER', 'POLICE', 'COMMITTEE'), wrap(async (q, r) => {
  const [rows] = await pool.query(
    `SELECT d.pandal_id, p.pandal_name, d.shift_start, d.shift_end
     FROM PANDAL_DUTY d
     JOIN VOLUNTEER v ON d.volunteer_id = v.volunteer_id
     JOIN PANDAL p ON d.pandal_id = p.pandal_id
     WHERE v.user_id = ?
     ORDER BY d.shift_start DESC`,
    [q.user.id]
  );
  r.json(rows);
}));
const adm = auth('ADMIN');

app.post('/api/zones', adm, wrap(async (q, r) => { 
  await pool.query('INSERT INTO ZONE(zone_name) VALUES(?)', [q.body.zone_name]); 
  r.json({ ok: true }); 
}));

app.put('/api/zones/:id', adm, wrap(async (q, r) => { 
  await pool.query('UPDATE ZONE SET zone_name=? WHERE zone_id=?', [q.body.zone_name, q.params.id]); 
  r.json({ ok: true }); 
}));

app.post('/api/pandals', adm, wrap(async (q, r) => { 
  const b = q.body; 
  await pool.query('INSERT INTO PANDAL(zone_id,pandal_name,location_address,max_capacity) VALUES(?,?,?,?)', [b.zone_id, b.pandal_name, b.location_address, b.max_capacity]); 
  r.json({ ok: true }); 
}));

app.put('/api/pandals/:id', adm, wrap(async (q, r) => { 
  const b = q.body; 
  await pool.query('UPDATE PANDAL SET zone_id=?,pandal_name=?,location_address=?,max_capacity=? WHERE pandal_id=?', [b.zone_id, b.pandal_name, b.location_address, b.max_capacity, q.params.id]); 
  r.json({ ok: true }); 
}));

app.get('/api/users', adm, wrap(async (q, r) => r.json((await pool.query('SELECT user_id,full_name,phone,role FROM VISITOR'))[0])));

app.patch('/api/users/:id/role', adm, wrap(async (q, r) => { 
  await pool.query('UPDATE VISITOR SET role=? WHERE user_id=?', [q.body.role, q.params.id]); 
  r.json({ ok: true }); 
}));

app.listen(process.env.PORT || 4000, () => console.log('API on :' + (process.env.PORT || 4000)));