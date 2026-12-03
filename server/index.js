import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import nodemailer from 'nodemailer';
import { randomInt } from 'crypto';
import { db } from './db.js';

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));
const upload = multer({ storage: multer.memoryStorage() });
const SECRET = process.env.JWT_SECRET || 'change-me';
const YEARS = 1; // registration validity in years (confirm the real period with CGSS Naic)
const refreshExpired = () => db.query("UPDATE boats SET status='Expired' WHERE expires_on IS NOT NULL AND expires_on < CURDATE() AND status='Active'");
const mail = process.env.SMTP_HOST ? nodemailer.createTransport({ host: process.env.SMTP_HOST, port: +process.env.SMTP_PORT || 587, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } }) : null;

const wrap = fn => (req, res) => fn(req, res).catch(e => { console.error(e); res.status(500).json({ error: e.message }); });
const auth = (req, res, next) => { try { req.user = jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), SECRET); next(); } catch { res.status(401).json({ error: 'Please log in' }); } };
const allow = (...roles) => (req, res, next) => roles.includes(req.user.role) ? next() : res.status(403).json({ error: 'Not allowed for your role' });
const audit = (u, action) => db.query('INSERT INTO audit_log(user_name,role,action) VALUES(?,?,?)', [u.name, u.role, action]);
async function notify(to, subject, text) {
  if (!to) return;
  if (!mail) { console.log('[email not configured]', to, subject); return; }
  try { await mail.sendMail({ from: process.env.MAIL_FROM, to, subject, text }); } catch (e) { console.error('Email failed:', e.message); }
}

// ---- Auth and users
app.post('/api/login', wrap(async (req, res) => {
  const [[u]] = await db.query('SELECT * FROM users WHERE email=?', [req.body.email]);
  if (!u || !(await bcrypt.compare(req.body.password || '', u.password_hash))) return res.status(401).json({ error: 'Wrong email or password' });
  if (!u.verified) return res.status(403).json({ error: 'Verify your email first. Use the verification code we sent you.' });
  const user = { id: u.id, name: u.name, role: u.role, email: u.email };
  await audit(user, 'logged in');
  res.json({ token: jwt.sign(user, SECRET, { expiresIn: '8h' }), user });
}));
// ---- Boat owner self-registration (role Owner only; staff accounts are created by the CGSS Head)
app.post('/api/register', wrap(async (req, res) => {
  const name = (req.body.name || '').trim(), email = (req.body.email || '').trim().toLowerCase(), pw = req.body.password || '';
  if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || pw.length < 8) return res.status(400).json({ error: 'Enter your name, a valid email and a password of at least 8 characters' });
  const [[x]] = await db.query('SELECT id FROM users WHERE email=?', [email]);
  if (x) return res.status(400).json({ error: 'That email is already registered' });
  const code = String(randomInt(100000, 1000000));
  await db.query('INSERT INTO users(name,email,password_hash,role,verified,verify_code) VALUES(?,?,?,?,0,?)', [name, email, await bcrypt.hash(pw, 10), 'Owner', code]);
  await notify(email, 'NaiCoast: your verification code', `Your NaiCoast verification code is ${code}.`);
  if (!mail) console.log(`[DEV] Verification code for ${email}: ${code}`);
  res.json({ message: 'We sent a 6-digit code to your email.' });
}));
app.post('/api/verify', wrap(async (req, res) => {
  const [r] = await db.query("UPDATE users SET verified=1, verify_code=NULL WHERE email=? AND verify_code=? AND role='Owner'", [String(req.body.email || '').trim().toLowerCase(), String(req.body.code || '').trim()]);
  if (!r.affectedRows) return res.status(400).json({ error: 'Wrong code or email' });
  res.json({ message: 'Email verified' });
}));
app.get('/api/my/boats', auth, allow('Owner'), wrap(async (req, res) => {
  await refreshExpired();
  const [r] = await db.query("SELECT ssen,name,barangay,capacity,status,DATE_FORMAT(registered_on,'%Y-%m-%d') registered_on,DATE_FORMAT(expires_on,'%Y-%m-%d') expires_on,DATEDIFF(expires_on,CURDATE()) days_left FROM boats WHERE LOWER(owner_email)=LOWER(?)", [req.user.email]);
  res.json(r);
}));

app.get('/api/users', auth, allow('Admin'), wrap(async (req, res) => { const [r] = await db.query('SELECT id,name,email,role FROM users'); res.json(r); }));
app.post('/api/users', auth, allow('Admin'), wrap(async (req, res) => {
  const { name, email, password, role } = req.body;
  if (!name || !email || !password || !['Admin', 'Staff', 'MAO', 'Enforcement'].includes(role)) return res.status(400).json({ error: 'Complete all fields' });
  await db.query('INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,?)', [name, email, await bcrypt.hash(password, 10), role]);
  await audit(req.user, 'created user ' + email); res.json({ message: 'User created' });
}));
app.get('/api/audit', auth, allow('Admin'), wrap(async (req, res) => { const [r] = await db.query('SELECT * FROM audit_log ORDER BY id DESC LIMIT 100'); res.json(r); }));

// ---- Boats and the SSEN registry
app.get('/api/boats', auth, allow('Admin', 'Staff', 'MAO', 'Enforcement'), wrap(async (req, res) => { await refreshExpired(); const [r] = await db.query('SELECT * FROM boats ORDER BY id DESC'); res.json(r); }));
app.get('/api/boats/:ssen', auth, allow('Admin', 'Staff', 'MAO', 'Enforcement'), wrap(async (req, res) => {
  const [[b]] = await db.query('SELECT * FROM boats WHERE ssen=?', [req.params.ssen]);
  if (!b) return res.status(404).json({ error: 'No boat with that SSEN' });
  const [v] = await db.query('SELECT * FROM violations WHERE ssen=? ORDER BY id DESC', [b.ssen]);
  res.json({ boat: b, violations: v });
}));
app.post('/api/boats', auth, allow('Admin', 'Staff'), wrap(async (req, res) => { // used by OCR "Verify and commit"
  const { ssen, name, owner } = req.body;
  if (!ssen || !name || !owner) return res.status(400).json({ error: 'SSEN, vessel name and owner are required' });
  await db.query('INSERT INTO boats(ssen,name,owner_name) VALUES(?,?,?) ON DUPLICATE KEY UPDATE name=VALUES(name),owner_name=VALUES(owner_name)', [ssen, name, owner]);
  await audit(req.user, 'verified scanned record ' + ssen); res.json({ message: 'Record committed to the registry' });
}));
app.post('/api/boats/import', auth, allow('Admin', 'MAO'), wrap(async (req, res) => {
  let n = 0;
  for (const r of req.body.rows || []) {
    const [x] = await db.query('INSERT IGNORE INTO boats(ssen,name,owner_name,barangay,capacity,status,owner_email,expires_on) VALUES(?,?,?,?,?,?,?,?)', [r.ssen, r.name, r.owner, r.barangay, r.capacity || 1, r.status || 'Active', r.email || null, r.expires || null]);
    n += x.affectedRows;
  }
  await audit(req.user, 'imported ' + n + ' MAO boat records'); res.json({ message: n + ' boat records imported' });
}));

// ---- Transactions: Pending -> Approved (Admin) -> Released
app.get('/api/transactions', auth, allow('Admin', 'Staff', 'MAO'), wrap(async (req, res) => { const [r] = await db.query('SELECT * FROM transactions ORDER BY id DESC'); res.json(r); }));
app.post('/api/transactions', auth, allow('Admin', 'Staff'), wrap(async (req, res) => {
  const { type, ssen, owner_name, owner_email, details } = req.body;
  if (!type || !owner_name || (type !== 'Boat Registration' && !ssen)) return res.status(400).json({ error: 'Complete the required fields' });
  if (type !== 'Boat Registration') { const [[b]] = await db.query('SELECT id FROM boats WHERE ssen=?', [ssen]); if (!b) return res.status(400).json({ error: 'That SSEN is not in the registry' }); }
  const [x] = await db.query('INSERT INTO transactions(type,ssen,owner_name,owner_email,details,created_by) VALUES(?,?,?,?,?,?)', [type, ssen || null, owner_name, owner_email || null, JSON.stringify(details || {}), req.user.name]);
  await audit(req.user, `filed ${type} #${x.insertId}`);
  await notify(owner_email, 'NaiCoast: application received', `Your ${type} application (#${x.insertId}) was received and is pending approval.`);
  res.json({ message: 'Application filed. Waiting for CGSS Head approval.' });
}));
app.post('/api/transactions/:id/approve', auth, allow('Admin'), wrap(async (req, res) => {
  const c = await db.getConnection();
  try {
    await c.beginTransaction();
    const [[t]] = await c.query('SELECT * FROM transactions WHERE id=? FOR UPDATE', [req.params.id]);
    if (!t || t.status !== 'Pending') throw new Error('Only pending applications can be approved');
    const d = typeof t.details === 'string' ? JSON.parse(t.details) : (t.details || {});
    let ssen = t.ssen;
    if (t.type === 'Boat Registration') {
      const [[m]] = await c.query('SELECT IFNULL(MAX(id),0)+1 AS n FROM boats');
      ssen = 'NC-' + String(m.n).padStart(4, '0'); // permanent: stays with the boat
      await c.query(`INSERT INTO boats(ssen,name,owner_name,owner_email,barangay,capacity,registered_on,expires_on) VALUES(?,?,?,?,?,?,CURDATE(),DATE_ADD(CURDATE(), INTERVAL ${YEARS} YEAR))`, [ssen, d.boat || 'Unnamed boat', t.owner_name, t.owner_email, d.barangay || 'N/A', d.capacity || 1]);
    } else if (t.type === 'Registration Renewal') {
      await c.query(`UPDATE boats SET status='Active', registered_on=CURDATE(), expires_on=DATE_ADD(GREATEST(CURDATE(), IFNULL(expires_on, CURDATE())), INTERVAL ${YEARS} YEAR), owner_email=COALESCE(?, owner_email) WHERE ssen=?`, [t.owner_email, ssen]);
    } else {
      await c.query('UPDATE boats SET owner_name=?,owner_email=?,barangay=COALESCE(?,barangay) WHERE ssen=?', [t.owner_name, t.owner_email, d.barangay || null, ssen]);
    }
    await c.query("UPDATE transactions SET status='Approved', ssen=? WHERE id=?", [ssen, t.id]);
    await c.commit();
    await audit(req.user, `approved transaction #${t.id} (${ssen})`);
    await notify(t.owner_email, 'NaiCoast: application approved', `Your ${t.type} application was approved. SSEN: ${ssen}.`);
    res.json({ message: `Approved. SSEN ${ssen}` });
  } catch (e) { await c.rollback(); res.status(400).json({ error: e.message }); } finally { c.release(); }
}));
app.post('/api/transactions/:id/release', auth, allow('Admin', 'Staff'), wrap(async (req, res) => {
  const [[t]] = await db.query('SELECT * FROM transactions WHERE id=?', [req.params.id]);
  if (!t || t.status !== 'Approved') return res.status(400).json({ error: 'Only approved applications can be released' });
  await db.query("UPDATE transactions SET status='Released' WHERE id=?", [t.id]);
  const [[boat]] = await db.query('SELECT * FROM boats WHERE ssen=?', [t.ssen]);
  await audit(req.user, `released certificate for #${t.id}`);
  await notify(t.owner_email, 'NaiCoast: certificate ready', `Your registration certificate (SSEN ${t.ssen}) is ready for release at CGSS Naic.`);
  res.json({ message: 'Certificate released', transaction: { ...t, boat } });
}));

// ---- Violations and incidents
app.post('/api/violations', auth, allow('Admin', 'Staff', 'Enforcement'), wrap(async (req, res) => {
  const { ssen, type, notes } = req.body;
  if (!ssen || !type) return res.status(400).json({ error: 'SSEN and violation type are required' });
  await db.query('INSERT INTO violations(ssen,type,notes,reported_by) VALUES(?,?,?,?)', [ssen, type, notes || '', req.user.name]);
  await audit(req.user, `recorded violation (${type}) for ${ssen}`); res.json({ message: 'Violation recorded' });
}));
app.get('/api/incidents', auth, allow('Admin', 'Staff', 'Enforcement'), wrap(async (req, res) => { const [r] = await db.query('SELECT * FROM incidents ORDER BY id DESC LIMIT 100'); res.json(r); }));
app.post('/api/incidents', auth, allow('Admin', 'Staff', 'Enforcement'), wrap(async (req, res) => {
  const b = req.body;
  if (!b.type || !b.location) return res.status(400).json({ error: 'Type and location are required' });
  await db.query('INSERT INTO incidents(type,location,ssen,persons,severity,notes,reported_by,occurred_at) VALUES(?,?,?,?,?,?,?,?)', [b.type, b.location, b.ssen || null, b.persons || 0, b.severity || 'Minor', b.notes || '', req.user.name, b.occurred_at || new Date()]);
  await audit(req.user, 'logged incident: ' + b.type); res.json({ message: 'Incident logged' });
}));

// ---- Reports
app.get('/api/reports/summary', auth, allow('Admin', 'Staff', 'MAO', 'Enforcement'), wrap(async (req, res) => {
  await refreshExpired();
  const [status] = await db.query('SELECT status, COUNT(*) n FROM boats GROUP BY status');
  const [barangay] = await db.query('SELECT IFNULL(barangay,"N/A") barangay, COUNT(*) n FROM boats GROUP BY barangay');
  const one = async q => (await db.query(q))[0][0].n;
  res.json({ status, barangay, boats: await one('SELECT COUNT(*) n FROM boats'), pending: await one("SELECT COUNT(*) n FROM transactions WHERE status='Pending'"),
    incidents: await one('SELECT COUNT(*) n FROM incidents'), violations: await one('SELECT COUNT(*) n FROM violations') });
}));
const csv = rows => {
  if (!rows.length) return '';
  const k = Object.keys(rows[0]);
  const q = v => '"' + String(v !== null && typeof v === 'object' && !(v instanceof Date) ? JSON.stringify(v) : v ?? '').replace(/"/g, '""') + '"';
  return [k.join(','), ...rows.map(r => k.map(c => q(r[c])).join(','))].join('\n');
};
app.get('/api/reports/:name.csv', auth, allow('Admin', 'Staff', 'MAO'), wrap(async (req, res) => {
  const t = { boats: 'boats', transactions: 'transactions', violations: 'violations' }[req.params.name];
  if (!t) return res.status(404).json({ error: 'Unknown report' });
  const [r] = await db.query(`SELECT * FROM ${t}`);
  await audit(req.user, `exported ${t} CSV`); res.type('text/csv').send(csv(r));
}));

// ---- OCR through local Ollama (nothing leaves the station's computer)
app.post('/api/ocr', auth, allow('Admin', 'Staff'), upload.single('file'), wrap(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Upload an image of the paper form' });
  const r = await fetch((process.env.OLLAMA_URL || 'http://localhost:11434') + '/api/generate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: process.env.OLLAMA_MODEL || 'llama3.2-vision', stream: false, format: 'json',
      prompt: 'Read this Philippine boat Certificate of Number. Return only JSON with the keys name (vessel name), ssen (body number) and owner.',
      images: [req.file.buffer.toString('base64')] })
  });
  if (!r.ok) return res.status(502).json({ error: 'Ollama is not running or the model is not installed' });
  let d = {}; try { d = JSON.parse((await r.json()).response); } catch {}
  res.json({ name: d.name || '', ssen: d.ssen || '', owner: d.owner || '' });
}));

const port = process.env.PORT || 4000;
app.listen(port, () => console.log('NaiCoast API on http://localhost:' + port));
