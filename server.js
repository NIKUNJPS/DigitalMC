'use strict';
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const QRCode = require('qrcode');
const nodemailer = require('nodemailer');
const { Pool, types } = require('pg');

// Return DATE columns as plain 'YYYY-MM-DD' strings (no timezone shifting).
types.setTypeParser(1082, v => v);

const PORT = process.env.PORT || 5500;
const IS_PROD = process.env.NODE_ENV === 'production';
const SESSION_SECRET = process.env.SESSION_SECRET;
const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || '').replace(/\/+$/, '');
const DEFAULT_USER = 'Admin';
const DEFAULT_PASS = 'Admin@123';
const SESSION_HOURS = 12;
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);
const OTP_MINUTES = 10;

// Email (optional). With SMTP settings the site sends OTPs and status updates by email;
// without them every email feature is simply switched off.
const MAIL_FROM = process.env.MAIL_FROM || process.env.SMTP_USER || '';
const mailer = process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || '587', 10),
      secure: String(process.env.SMTP_PORT) === '465',
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
    })
  : null;
const EMAIL_RE = /^[^\s@<>()",;:]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/;

if (!process.env.DATABASE_URL) { console.error('DATABASE_URL is not set'); process.exit(1); }
if (!SESSION_SECRET) { console.error('SESSION_SECRET is not set'); process.exit(1); }

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5, idleTimeoutMillis: 30000 });

// ---------------------------------------------------------------------------
// Field mapping: front-end camelCase key  <->  certificates table column
// ---------------------------------------------------------------------------
const CERT_FIELDS = {
  certNo: 'cert_no', regDate: 'reg_date', volume: 'volume_no', serial: 'serial_no',
  hNameMr: 'husband_name_mr', hNameEn: 'husband_name_en', hAadhaar: 'husband_aadhaar',
  hAddrMr: 'husband_address_mr', hAddrEn: 'husband_address_en', hPhoto: 'husband_photo',
  wNameMr: 'wife_name_mr', wNameEn: 'wife_name_en', wAadhaar: 'wife_aadhaar',
  wAddrMr: 'wife_address_mr', wAddrEn: 'wife_address_en', wPhoto: 'wife_photo',
  marDate: 'marriage_date', marPlaceMr: 'marriage_place_mr', marPlaceEn: 'marriage_place_en',
  remark: 'remark', issueDate: 'issue_date',
  gpVillageMr: 'gp_village_mr', gpVillageEn: 'gp_village_en',
  gpTalukaMr: 'gp_taluka_mr', gpTalukaEn: 'gp_taluka_en',
  gpDistrictMr: 'gp_district_mr', gpDistrictEn: 'gp_district_en',
  placeMr: 'place_mr', placeEn: 'place_en',
  regTitleMr: 'registrar_title_mr', regTitleEn: 'registrar_title_en'
};
const DATE_FIELDS = new Set(['regDate', 'marDate', 'issueDate']);
const PHOTO_FIELDS = new Set(['hPhoto', 'wPhoto']);
const OFFICE_KEYS = ['gpVillageMr', 'gpVillageEn', 'gpTalukaMr', 'gpTalukaEn', 'gpDistrictMr', 'gpDistrictEn',
  'placeMr', 'placeEn', 'regTitleMr', 'regTitleEn', 'emblem'];
const OFFICE_DEFAULTS = {
  gpVillageMr: 'गंगावऱ्हे-सावरगाव', gpVillageEn: 'Gangavarhe-Savargaon',
  gpTalukaMr: 'नाशिक', gpTalukaEn: 'Nashik', gpDistrictMr: 'नाशिक', gpDistrictEn: 'Nashik',
  placeMr: '', placeEn: '',
  regTitleMr: 'निबंधक विवाह नोंदणी तथा ग्रामसेवक / ग्रामविकास अधिकारी',
  regTitleEn: 'Registrar of Marriage Gramsevak/Village Development Officer',
  emblem: ''
};

// ---------------------------------------------------------------------------
// Citizen applications. One table, one row per application, details in JSONB.
// `required` lists the fields the server insists on for each type.
// ---------------------------------------------------------------------------
const APP_TYPES = {
  marriage:  { prefix: 'MR', required: ['hNameMr', 'hNameEn', 'wNameMr', 'wNameEn', 'marDate', 'mobile'] },
  birth:     { prefix: 'BR', required: ['childName', 'dob', 'motherName', 'fatherName', 'mobile'] },
  death:     { prefix: 'DT', required: ['deceasedName', 'dod', 'applicantName', 'mobile'] },
  residence: { prefix: 'RS', required: ['applicantName', 'address', 'mobile'] },
  grievance: { prefix: 'GR', required: ['name', 'mobile', 'department', 'details'] },
  contact:   { prefix: 'MS', required: ['firstName', 'message'] }
};
const APP_STATUSES = ['submitted', 'in_review', 'approved', 'completed', 'rejected'];
const CERT_STATUSES = ['pending', 'valid', 'rejected', 'cancelled'];
const CERT_APP_TYPES = ['marriage', 'birth', 'death', 'residence'];

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  must_change   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value      JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS applications (
  id          SERIAL PRIMARY KEY,
  token       TEXT NOT NULL UNIQUE,
  type        TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'submitted',
  name        TEXT,
  mobile      TEXT,
  data        JSONB NOT NULL,
  admin_note  TEXT,
  ip          TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS applications_type_idx ON applications (type, created_at DESC);
CREATE TABLE IF NOT EXISTS certificates (
  id                  SERIAL PRIMARY KEY,
  cert_no             TEXT NOT NULL UNIQUE,
  reg_date            DATE,
  volume_no           TEXT,
  serial_no           TEXT,
  husband_name_mr     TEXT NOT NULL,
  husband_name_en     TEXT NOT NULL,
  husband_aadhaar     TEXT,
  husband_address_mr  TEXT,
  husband_address_en  TEXT,
  husband_photo       TEXT,
  wife_name_mr        TEXT NOT NULL,
  wife_name_en        TEXT NOT NULL,
  wife_aadhaar        TEXT,
  wife_address_mr     TEXT,
  wife_address_en     TEXT,
  wife_photo          TEXT,
  marriage_date       DATE NOT NULL,
  marriage_place_mr   TEXT,
  marriage_place_en   TEXT,
  remark              TEXT,
  issue_date          DATE,
  gp_village_mr       TEXT,
  gp_village_en       TEXT,
  gp_taluka_mr        TEXT,
  gp_taluka_en        TEXT,
  gp_district_mr      TEXT,
  gp_district_en      TEXT,
  place_mr            TEXT,
  place_en            TEXT,
  registrar_title_mr  TEXT,
  registrar_title_en  TEXT,
  created_by          INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Added for public verification (safe to re-run on existing databases).
ALTER TABLE certificates ADD COLUMN IF NOT EXISTS public_id      TEXT UNIQUE;
ALTER TABLE certificates ADD COLUMN IF NOT EXISTS verify_code    TEXT;
ALTER TABLE certificates ADD COLUMN IF NOT EXISTS status         TEXT NOT NULL DEFAULT 'valid';
ALTER TABLE certificates ADD COLUMN IF NOT EXISTS application_id INTEGER REFERENCES applications(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS certificates_created_idx ON certificates (created_at DESC);

-- Approval workflow: new certificates start as 'pending' and only become 'valid' once an admin approves them.
-- Statuses: pending -> valid (approved) | rejected;  valid -> cancelled -> valid.
ALTER TABLE certificates ALTER COLUMN status SET DEFAULT 'pending';
ALTER TABLE certificates ADD COLUMN IF NOT EXISTS approved_by  INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE certificates ADD COLUMN IF NOT EXISTS approved_at  TIMESTAMPTZ;
ALTER TABLE certificates ADD COLUMN IF NOT EXISTS status_note  TEXT;
CREATE INDEX IF NOT EXISTS certificates_status_idx ON certificates (status, created_at DESC);

-- Roles: 'admin' approves certificates and manages users; 'operator' enters data only.
ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'admin';

-- Every status change, so applicants and the office can see who did what and when.
CREATE TABLE IF NOT EXISTS events (
  id          SERIAL PRIMARY KEY,
  entity      TEXT NOT NULL,              -- 'application' | 'certificate'
  entity_id   INTEGER NOT NULL,
  action      TEXT NOT NULL,              -- submitted, status, created, edited, approved, rejected, cancelled, restored
  status      TEXT,
  note        TEXT,
  is_public   BOOLEAN NOT NULL DEFAULT TRUE,
  actor_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS events_entity_idx ON events (entity, entity_id, created_at);

-- One-time passwords sent by email (stored hashed).
CREATE TABLE IF NOT EXISTS email_otps (
  id          SERIAL PRIMARY KEY,
  purpose     TEXT NOT NULL,              -- 'apply' (prove the email) | 'track' (open an application)
  email       TEXT NOT NULL,
  token       TEXT,
  code_hash   TEXT NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 0,
  used        BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS email_otps_created_idx ON email_otps (created_at);
`;

const randCode = (n, alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789') =>
  Array.from(crypto.randomBytes(n), b => alphabet[b % alphabet.length]).join('');

async function assignPublicIds(client, id, regDate) {
  const year = (regDate || new Date().toISOString()).slice(0, 4);
  await client.query(
    `UPDATE certificates SET public_id = $1, verify_code = $2 WHERE id = $3 AND public_id IS NULL`,
    [`GVS-MC-${year}-${String(id).padStart(5, '0')}`, randCode(8), id]);
}

async function migrate() {
  await pool.query(SCHEMA);
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM users');
  if (rows[0].n === 0) {
    const hash = await bcrypt.hash(DEFAULT_PASS, 10);
    await pool.query('INSERT INTO users (username, password_hash, must_change) VALUES ($1, $2, TRUE)', [DEFAULT_USER, hash]);
    console.log(`Created default login "${DEFAULT_USER}" — change it after first sign-in.`);
  }
  // Older certificates (made before verification existed) get an ID and code now.
  const old = await pool.query('SELECT id, reg_date FROM certificates WHERE public_id IS NULL');
  for (const r of old.rows) await assignPublicIds(pool, r.id, r.reg_date);
  // Make sure at least one admin exists (older databases had a single user and no roles).
  await pool.query(`UPDATE users SET role = 'admin' WHERE id = (SELECT min(id) FROM users)
                     AND NOT EXISTS (SELECT 1 FROM users WHERE role = 'admin')`);
  await pool.query(`DELETE FROM email_otps WHERE created_at < now() - interval '2 days'`);
  await setDemoLogin();
}

// Demo login requested for a presentation: admin / admin@123, applied ONCE (a settings flag
// records it), so a password changed afterwards in the Account page is kept.
// Set DEMO_LOGIN=off on the server to skip it.
const DEMO_USER = 'admin', DEMO_PASS = 'admin@123', DEMO_FLAG = 'demo_login_v1';
async function setDemoLogin() {
  if (String(process.env.DEMO_LOGIN || '').toLowerCase() === 'off') return;
  const done = await pool.query('SELECT 1 FROM settings WHERE key = $1', [DEMO_FLAG]);
  if (done.rows.length) return;
  const hash = await bcrypt.hash(DEMO_PASS, 10);
  // Logins match usernames case-insensitively, so reuse an existing "Admin" account instead of adding a twin.
  const { rows } = await pool.query('SELECT id FROM users WHERE lower(username) = $1 ORDER BY id LIMIT 1', [DEMO_USER]);
  if (rows[0]) {
    await pool.query(`UPDATE users SET username = $1, password_hash = $2, must_change = FALSE, role = 'admin', updated_at = now() WHERE id = $3`,
      [DEMO_USER, hash, rows[0].id]);
  } else {
    await pool.query(`INSERT INTO users (username, password_hash, must_change, role) VALUES ($1, $2, FALSE, 'admin')`, [DEMO_USER, hash]);
  }
  await pool.query(`INSERT INTO settings (key, value) VALUES ($1, 'true'::jsonb) ON CONFLICT (key) DO NOTHING`, [DEMO_FLAG]);
  console.log(`Demo login set: ${DEMO_USER} / ${DEMO_PASS} (change it after the demo).`);
}

async function logEvent(db, entity, entityId, action, { status = null, note = null, isPublic = true, actor = null } = {}) {
  await db.query('INSERT INTO events (entity, entity_id, action, status, note, is_public, actor_id) VALUES ($1, $2, $3, $4, $5, $6, $7)',
    [entity, entityId, action, status, note ? String(note).slice(0, 1000) : null, isPublic, actor]);
}

// ---------------------------------------------------------------------------
// Email helpers. Sending never blocks or breaks a request: failures are logged.
// ---------------------------------------------------------------------------
async function sendMail(to, subject, text) {
  if (!mailer || !to) return false;
  try { await mailer.sendMail({ from: MAIL_FROM, to, subject, text }); return true; }
  catch (e) { console.error('Email failed:', e.message); return false; }
}
const otpHash = (id, code) => crypto.createHmac('sha256', SESSION_SECRET).update(id + ':' + code).digest('hex');
// A short-lived signed proof that an email address was confirmed by OTP.
function emailProof(email) {
  const body = b64u(JSON.stringify({ e: email.toLowerCase(), exp: Date.now() + 60 * 60e3 }));
  return body + '.' + sign('email:' + body);
}
function checkEmailProof(proof, email) {
  if (!proof || !String(proof).includes('.')) return false;
  const [body, mac] = String(proof).split('.');
  const expected = sign('email:' + body);
  if (!mac || mac.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return false;
  try { const p = JSON.parse(Buffer.from(body, 'base64url').toString()); return p.exp > Date.now() && p.e === email.toLowerCase(); }
  catch { return false; }
}

// ---------------------------------------------------------------------------
// Sessions: HMAC-signed cookie. Survives restarts; changing the password
// invalidates every existing session.
// ---------------------------------------------------------------------------
const COOKIE = 'mc_session';
const b64u = b => Buffer.from(b).toString('base64url');
const sign = s => crypto.createHmac('sha256', SESSION_SECRET).update(s).digest('base64url');
const pwStamp = hash => crypto.createHash('sha256').update(hash).digest('base64url').slice(0, 12);

function makeToken(user) {
  const body = b64u(JSON.stringify({ uid: user.id, pv: pwStamp(user.password_hash), exp: Date.now() + SESSION_HOURS * 3600e3 }));
  return body + '.' + sign(body);
}
function readCookie(req, name) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}
function setSessionCookie(res, token) {
  const parts = [`${COOKIE}=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${token ? SESSION_HOURS * 3600 : 0}`];
  if (IS_PROD) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}
async function currentUser(req) {
  const tok = readCookie(req, COOKIE);
  if (!tok || !tok.includes('.')) return null;
  const [body, mac] = tok.split('.');
  const expected = sign(body);
  if (!mac || mac.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  let p; try { p = JSON.parse(Buffer.from(body, 'base64url').toString()); } catch { return null; }
  if (!p.exp || p.exp < Date.now()) return null;
  const { rows } = await pool.query('SELECT id, username, password_hash, must_change, role FROM users WHERE id = $1', [p.uid]);
  const u = rows[0];
  if (!u || pwStamp(u.password_hash) !== p.pv) return null;
  return u;
}
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const requireAuth = wrap(async (req, res, next) => {
  const u = await currentUser(req);
  if (!u) return res.status(401).json({ error: 'Please sign in again.' });
  req.user = u; next();
});
const requireAdmin = wrap(async (req, res, next) => {
  const u = await currentUser(req);
  if (!u) return res.status(401).json({ error: 'Please sign in again.' });
  if (u.role !== 'admin') return res.status(403).json({ error: 'फक्त प्रशासक / Only an admin can do this.' });
  req.user = u; next();
});

// Fixed-window rate limiter kept in memory (per key).
function limiter(max, windowMs) {
  const hits = new Map();
  return {
    blocked(key) { const a = hits.get(key); if (!a || Date.now() - a.t > windowMs) return false; return a.n >= max; },
    hit(key) { const a = hits.get(key); if (!a || Date.now() - a.t > windowMs) hits.set(key, { t: Date.now(), n: 1 }); else a.n++; },
    clear(key) { hits.delete(key); }
  };
}
const loginLimit = limiter(8, 15 * 60e3);
const submitLimit = limiter(15, 60 * 60e3);
const verifyLimit = limiter(60, 15 * 60e3);
const otpSendLimit = limiter(5, 15 * 60e3);     // per IP and per email
const otpTryLimit = limiter(20, 15 * 60e3);     // per IP

function httpErr(status, message) { const e = new Error(message); e.status = status; return e; }
const DATA_URL_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

// ---------------------------------------------------------------------------
// Certificates helpers
// ---------------------------------------------------------------------------
function rowToCert(r) {
  const c = { id: r.id, publicId: r.public_id, verifyCode: r.verify_code, status: r.status,
    applicationId: r.application_id, createdAt: r.created_at, updatedAt: r.updated_at,
    approvedAt: r.approved_at, approvedBy: r.approved_by_name || null, statusNote: r.status_note || '' };
  for (const [k, col] of Object.entries(CERT_FIELDS)) c[k] = r[col] ?? '';
  return c;
}
function certValues(body) {
  const out = {};
  for (const [k, col] of Object.entries(CERT_FIELDS)) {
    let v = body[k];
    v = v == null ? '' : String(v).trim();
    if (PHOTO_FIELDS.has(k)) {
      if (v && !DATA_URL_RE.test(v)) throw httpErr(400, 'Invalid photo.');
      if (v.length > 1_500_000) throw httpErr(400, 'Photo too large.');
    } else if (DATE_FIELDS.has(k)) {
      if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw httpErr(400, 'Invalid date.');
    } else if (v.length > 500) {
      throw httpErr(400, 'Text too long.');
    }
    if (k === 'hAadhaar' || k === 'wAadhaar') v = v.replace(/\D/g, '').slice(0, 12);
    out[col] = v === '' ? null : v;
  }
  const required = { cert_no: 'Certificate No.', husband_name_mr: 'पतीचे नाव', husband_name_en: 'Husband Name',
    wife_name_mr: 'पत्नीचे नाव', wife_name_en: 'Wife Name', marriage_date: 'विवाह दिनांक' };
  const miss = Object.entries(required).filter(([c]) => !out[c]).map(([, l]) => l);
  if (miss.length) throw httpErr(400, 'भरा / Fill: ' + miss.join(', '));
  return out;
}
function baseUrl(req) { return PUBLIC_BASE_URL || `${req.protocol}://${req.get('host')}`; }
function verifyUrl(req, c) {
  return `${baseUrl(req)}/marriagecertificate?id=${encodeURIComponent(c.public_id)}&code=${encodeURIComponent(c.verify_code)}`;
}
const maskAadhaar = a => (a && a.length >= 4) ? 'XXXX XXXX ' + a.slice(-4) : '';

// Applications helpers
function cleanAppData(type, body) {
  const spec = APP_TYPES[type];
  if (!spec) throw httpErr(400, 'Unknown application type.');
  const data = {};
  let size = 0;
  for (const [k, raw] of Object.entries(body || {})) {
    if (!/^[A-Za-z][A-Za-z0-9]{0,30}$/.test(k)) continue;
    if (Object.keys(data).length >= 40) break;
    let v = raw == null ? '' : String(raw).trim();
    if (/Photo$/.test(k)) {
      if (v && (!DATA_URL_RE.test(v) || v.length > 1_000_000)) throw httpErr(400, 'Invalid photo.');
    } else if (v.length > 2000) throw httpErr(400, 'Text too long.');
    size += v.length;
    if (v) data[k] = v;
  }
  if (size > 3_000_000) throw httpErr(413, 'Data too large.');
  const miss = spec.required.filter(k => !data[k]);
  if (miss.length) throw httpErr(400, 'कृपया सर्व आवश्यक माहिती भरा / Please fill all required fields.');
  if (data.mobile && !/^[6-9]\d{9}$/.test(data.mobile.replace(/\D/g, '').slice(-10))) throw httpErr(400, 'वैध मोबाईल नंबर टाका / Enter a valid 10-digit mobile number.');
  if (data.mobile) data.mobile = data.mobile.replace(/\D/g, '').slice(-10);
  for (const k of ['hAadhaar', 'wAadhaar', 'aadhaar']) if (data[k]) {
    data[k] = data[k].replace(/\D/g, '');
    if (data[k].length !== 12) throw httpErr(400, 'आधार क्रमांक १२ अंकी असावा / Aadhaar must be 12 digits.');
  }
  return data;
}
function appName(type, d) {
  return ({ marriage: [d.hNameMr || d.hNameEn, d.wNameMr || d.wNameEn].filter(Boolean).join(' व '),
    birth: d.childName, death: d.deceasedName, residence: d.applicantName, grievance: d.name,
    contact: [d.firstName, d.lastName].filter(Boolean).join(' ') })[type] || '';
}

const STATUS_TEXT = { submitted: 'सादर / Submitted', in_review: 'तपासणी सुरू / In review', approved: 'मंजूर / Approved',
  completed: 'पूर्ण / Completed', rejected: 'नाकारला / Rejected' };
function notifyApplicant(req, a, statusText, note) {
  if (!a || !a.email) return;
  sendMail(a.email, `अर्ज ${a.token}: ${statusText}`,
    `नमस्कार,\n\nतुमच्या अर्जाची (${a.token}) स्थिती: ${statusText}\nYour application ${a.token} is now: ${statusText}\n` +
    (note ? `\nटीप / Note: ${note}\n` : '') +
    `\nतपशील पहा / See details: ${baseUrl(req)}/track?token=${encodeURIComponent(a.token)}\n\nग्रामपंचायत / Gram Panchayat`);
}
async function historyFor(entity, id, certId) {
  const { rows } = await pool.query(
    `SELECT e.entity, e.action, e.status, e.note, e.is_public, e.created_at, u.username
       FROM events e LEFT JOIN users u ON u.id = e.actor_id
      WHERE (e.entity = $1 AND e.entity_id = $2) OR (e.entity = 'certificate' AND e.entity_id = $3)
      ORDER BY e.created_at, e.id`, [entity, id, certId || 0]);
  return rows.map(r => ({ entity: r.entity, action: r.action, status: r.status, note: r.note || '', public: r.is_public, by: r.username || '', at: r.created_at }));
}

// ---------------------------------------------------------------------------
// App
// ---------------------------------------------------------------------------
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '6mb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

app.get('/healthz', wrap(async (req, res) => { await pool.query('SELECT 1'); res.json({ ok: true }); }));

// ======================= PUBLIC API =======================
app.post('/api/public/applications', wrap(async (req, res) => {
  const ip = req.ip;
  if (submitLimit.blocked(ip)) return res.status(429).json({ error: 'खूप अर्ज. थोड्या वेळाने प्रयत्न करा / Too many submissions, try later.' });
  const type = String(req.body.type || '');
  const data = cleanAppData(type, req.body.data);
  delete data.emailVerified;
  if (data.email) {
    data.email = data.email.toLowerCase();
    if (!EMAIL_RE.test(data.email)) throw httpErr(400, 'वैध ईमेल टाका / Enter a valid email address.');
    // With email configured, certificate applications accept an email only after its OTP was confirmed.
    // Only verified addresses are ever emailed (grievances/messages keep the address for the office to read).
    const proofOk = mailer && checkEmailProof(req.body.emailProof, data.email);
    if (mailer && CERT_APP_TYPES.includes(type) && !proofOk) throw httpErr(400, 'ईमेल OTP ने पडताळा / Please verify your email with the OTP first.');
    if (proofOk) data.emailVerified = 'yes';
  }
  submitLimit.hit(ip);
  const year = new Date().getFullYear();
  for (let i = 0; i < 5; i++) {
    const token = `${APP_TYPES[type].prefix}-${year}-${randCode(6, '0123456789')}`;
    try {
      const { rows } = await pool.query(
        'INSERT INTO applications (token, type, name, mobile, data, ip) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
        [token, type, appName(type, data).slice(0, 200), data.mobile || null, data, ip]);
      await logEvent(pool, 'application', rows[0].id, 'submitted', { status: 'submitted' });
      if (data.emailVerified) sendMail(data.email, `अर्ज सादर / Application received — ${token}`,
        `नमस्कार,\n\nतुमचा अर्ज मिळाला आहे. टोकन नंबर: ${token}\nYour application has been received. Token number: ${token}\n\n` +
        `स्थिती तपासा / Track: ${baseUrl(req)}/track?token=${encodeURIComponent(token)}\n\nग्रामपंचायत / Gram Panchayat`);
      return res.json({ token });
    } catch (e) { if (e.code !== '23505') throw e; }
  }
  throw httpErr(500, 'Please try again.');
}));

// Track an application: needs the token plus either the mobile number used or an email OTP,
// so a token alone reveals nothing.
async function findApplication(token) {
  const { rows } = await pool.query(
    `SELECT a.id, a.token, a.type, a.status, a.admin_note, a.created_at, a.updated_at, a.mobile,
            CASE WHEN a.data->>'emailVerified' = 'yes' THEN a.data->>'email' END AS email,
            c.id AS cert_id, c.public_id, c.verify_code, c.status AS cert_status, c.approved_at
       FROM applications a LEFT JOIN certificates c ON c.application_id = a.id
      WHERE a.token = $1`, [String(token || '').trim().toUpperCase()]);
  return rows[0] || null;
}
async function trackResult(r) {
  const ev = await pool.query(
    `SELECT action, status, note, created_at FROM events
      WHERE is_public AND ((entity = 'application' AND entity_id = $1) OR (entity = 'certificate' AND entity_id = $2))
      ORDER BY created_at, id`, [r.id, r.cert_id || 0]);
  return {
    token: r.token, type: r.type, status: r.status, note: r.admin_note || '', createdAt: r.created_at, updatedAt: r.updated_at,
    certificateStatus: r.cert_status || null,
    certificate: r.public_id && r.cert_status === 'valid' ? { id: r.public_id, code: r.verify_code, approvedAt: r.approved_at } : null,
    history: ev.rows.map(e => ({ action: e.action, status: e.status, note: e.note || '', at: e.created_at }))
  };
}
const NOT_FOUND_APP = 'अर्ज सापडला नाही / Application not found. Check the token and mobile number.';
app.get('/api/public/applications/:token', wrap(async (req, res) => {
  const ip = req.ip;
  if (verifyLimit.blocked(ip)) return res.status(429).json({ error: 'Too many requests, try later.' });
  verifyLimit.hit(ip);
  const mobile = String(req.query.mobile || '').replace(/\D/g, '').slice(-10);
  const r = await findApplication(req.params.token);
  if (!r || !r.mobile || r.mobile !== mobile) return res.status(404).json({ error: NOT_FOUND_APP });
  res.json(await trackResult(r));
}));

// ---- Email OTP ----
app.get('/api/public/config', (req, res) => res.json({ emailOtp: !!mailer }));

// purpose 'apply': confirm an email before submitting an application.
// purpose 'track': send an OTP to the email saved on an application.
app.post('/api/public/otp', wrap(async (req, res) => {
  if (!mailer) return res.status(503).json({ error: 'Email is not set up on this site.' });
  const purpose = req.body.purpose === 'track' ? 'track' : 'apply';
  const ip = req.ip;
  let email = String(req.body.email || '').trim().toLowerCase();
  let token = null;
  if (purpose === 'track') {
    token = String(req.body.token || '').trim().toUpperCase();
    const r = await findApplication(token);
    // Same answer whether or not the token/email match, so this can't be used to discover emails.
    if (!r || !r.email || r.email.toLowerCase() !== email) {
      otpSendLimit.hit(ip);
      return res.json({ ok: true, message: 'जर ईमेल या अर्जाशी जुळत असेल तर OTP पाठवला आहे / If this email matches the application, an OTP has been sent.' });
    }
  }
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'वैध ईमेल टाका / Enter a valid email address.' });
  if (otpSendLimit.blocked(ip) || otpSendLimit.blocked(email)) return res.status(429).json({ error: 'खूप OTP विनंत्या. १५ मिनिटांनी प्रयत्न करा / Too many OTP requests, try again in 15 minutes.' });
  const recent = await pool.query(`SELECT 1 FROM email_otps WHERE email = $1 AND created_at > now() - interval '60 seconds'`, [email]);
  if (recent.rows.length) return res.status(429).json({ error: '६० सेकंदांनी पुन्हा पाठवा / Please wait 60 seconds before asking for a new OTP.' });
  otpSendLimit.hit(ip); otpSendLimit.hit(email);
  const code = randCode(6, '0123456789');
  const { rows } = await pool.query(
    `INSERT INTO email_otps (purpose, email, token, code_hash, expires_at) VALUES ($1, $2, $3, '', now() + interval '${OTP_MINUTES} minutes') RETURNING id`,
    [purpose, email, token]);
  await pool.query('UPDATE email_otps SET code_hash = $1 WHERE id = $2', [otpHash(rows[0].id, code), rows[0].id]);
  const ok = await sendMail(email, `OTP: ${code} — ग्रामपंचायत / Gram Panchayat`,
    `तुमचा OTP: ${code}\nYour OTP: ${code}\n\nहा OTP ${OTP_MINUTES} मिनिटे वैध आहे. तो कोणालाही सांगू नका.\nValid for ${OTP_MINUTES} minutes. Do not share it with anyone.`);
  if (!ok) return res.status(502).json({ error: 'ईमेल पाठवता आला नाही / Could not send the email. Please try again later.' });
  res.json({ ok: true, message: 'OTP ईमेलवर पाठवला / OTP sent to your email.' });
}));

app.post('/api/public/otp/verify', wrap(async (req, res) => {
  const ip = req.ip;
  if (otpTryLimit.blocked(ip)) return res.status(429).json({ error: 'Too many attempts, try later.' });
  otpTryLimit.hit(ip);
  const purpose = req.body.purpose === 'track' ? 'track' : 'apply';
  const email = String(req.body.email || '').trim().toLowerCase();
  const token = purpose === 'track' ? String(req.body.token || '').trim().toUpperCase() : null;
  const code = String(req.body.code || '').replace(/\D/g, '');
  const { rows } = await pool.query(
    `SELECT * FROM email_otps WHERE purpose = $1 AND email = $2 AND token IS NOT DISTINCT FROM $3 AND NOT used AND expires_at > now()
      ORDER BY id DESC LIMIT 1`, [purpose, email, token]);
  const o = rows[0];
  const bad = () => res.status(400).json({ error: 'चुकीचा किंवा कालबाह्य OTP / Wrong or expired OTP.' });
  if (!o || o.attempts >= 5) return bad();
  const expected = otpHash(o.id, code);
  if (code.length !== 6 || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(o.code_hash))) {
    await pool.query('UPDATE email_otps SET attempts = attempts + 1 WHERE id = $1', [o.id]);
    return bad();
  }
  await pool.query('UPDATE email_otps SET used = TRUE WHERE id = $1', [o.id]);
  if (purpose === 'apply') return res.json({ ok: true, emailProof: emailProof(email) });
  const r = await findApplication(token);
  if (!r) return res.status(404).json({ error: NOT_FOUND_APP });
  res.json(await trackResult(r));
}));

// Verify a marriage certificate (what the QR code opens).
app.get('/api/public/verify', wrap(async (req, res) => {
  const ip = req.ip;
  if (verifyLimit.blocked(ip)) return res.status(429).json({ error: 'Too many requests, try later.' });
  verifyLimit.hit(ip);
  const id = String(req.query.id || '').trim().toUpperCase();
  const code = String(req.query.code || '').trim().toUpperCase();
  const { rows } = await pool.query('SELECT * FROM certificates WHERE public_id = $1', [id]);
  const r = rows[0];
  if (!r || !r.verify_code || code.length !== r.verify_code.length ||
      !crypto.timingSafeEqual(Buffer.from(code), Buffer.from(r.verify_code))) {
    return res.status(404).json({ error: 'प्रमाणपत्र सापडले नाही / Certificate not found. Check the ID and verification code.' });
  }
  // Not approved (yet): say so, without showing anyone's details.
  if (r.status === 'pending' || r.status === 'rejected') return res.json({ publicId: r.public_id, status: r.status });
  res.json({
    approvedAt: r.approved_at,
    publicId: r.public_id, status: r.status, certNo: r.cert_no,
    regDate: r.reg_date, issueDate: r.issue_date, marDate: r.marriage_date,
    volume: r.volume_no, serial: r.serial_no,
    hNameMr: r.husband_name_mr, hNameEn: r.husband_name_en, hAadhaar: maskAadhaar(r.husband_aadhaar),
    wNameMr: r.wife_name_mr, wNameEn: r.wife_name_en, wAadhaar: maskAadhaar(r.wife_aadhaar),
    marPlaceMr: r.marriage_place_mr, marPlaceEn: r.marriage_place_en,
    gpVillageMr: r.gp_village_mr, gpVillageEn: r.gp_village_en, gpTalukaMr: r.gp_taluka_mr, gpTalukaEn: r.gp_taluka_en,
    gpDistrictMr: r.gp_district_mr, gpDistrictEn: r.gp_district_en
  });
}));

// ======================= AUTH =======================
app.post('/api/login', wrap(async (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  const key = req.ip + '|' + username.toLowerCase();
  if (loginLimit.blocked(key)) return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
  const { rows } = await pool.query('SELECT * FROM users WHERE lower(username) = lower($1)', [username]);
  const u = rows[0];
  const ok = await bcrypt.compare(password, u ? u.password_hash : DUMMY_HASH) && !!u;
  if (!ok) { loginLimit.hit(key); return res.status(401).json({ error: 'चुकीचे नाव किंवा पासवर्ड / Wrong username or password' }); }
  loginLimit.clear(key);
  setSessionCookie(res, makeToken(u));
  res.json({ username: u.username, mustChange: u.must_change, role: u.role });
}));
app.post('/api/logout', (req, res) => { setSessionCookie(res, ''); res.json({ ok: true }); });
app.get('/api/me', requireAuth, (req, res) => res.json({ username: req.user.username, mustChange: req.user.must_change, role: req.user.role, emailEnabled: !!mailer }));

app.post('/api/account', requireAuth, wrap(async (req, res) => {
  const current = String(req.body.currentPassword || '');
  const newUser = String(req.body.username || '').trim();
  const newPass = String(req.body.newPassword || '');
  if (!(await bcrypt.compare(current, req.user.password_hash))) return res.status(400).json({ error: 'सध्याचा पासवर्ड चुकीचा / Current password is wrong' });
  if (!/^[A-Za-z0-9._@-]{3,40}$/.test(newUser)) return res.status(400).json({ error: 'Username: 3–40 letters, numbers or . _ @ -' });
  if (newPass.length < 8) return res.status(400).json({ error: 'नवीन पासवर्ड किमान ८ अक्षरे / New password must be at least 8 characters' });
  if (newPass === DEFAULT_PASS) return res.status(400).json({ error: 'Choose a password different from the default.' });
  const hash = await bcrypt.hash(newPass, 10);
  try {
    const { rows } = await pool.query(
      'UPDATE users SET username = $1, password_hash = $2, must_change = FALSE, updated_at = now() WHERE id = $3 RETURNING *',
      [newUser, hash, req.user.id]);
    setSessionCookie(res, makeToken(rows[0]));
    res.json({ username: rows[0].username });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'That username is taken.' });
    throw e;
  }
}));

// ======================= ADMIN API =======================
app.get('/api/settings', requireAuth, wrap(async (req, res) => {
  const { rows } = await pool.query("SELECT value FROM settings WHERE key = 'office'");
  res.json({ ...OFFICE_DEFAULTS, ...(rows[0] ? rows[0].value : {}) });
}));
app.put('/api/settings', requireAuth, wrap(async (req, res) => {
  const v = {};
  for (const k of OFFICE_KEYS) {
    const s = req.body[k] == null ? '' : String(req.body[k]);
    if (k === 'emblem') {
      if (s && (!DATA_URL_RE.test(s) || s.length > 1_000_000)) return res.status(400).json({ error: 'Invalid emblem image.' });
    } else if (s.length > 300) return res.status(400).json({ error: 'Text too long.' });
    v[k] = s;
  }
  await pool.query(
    `INSERT INTO settings (key, value) VALUES ('office', $1)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [v]);
  res.json(v);
}));

app.get('/api/admin/stats', requireAuth, wrap(async (req, res) => {
  const a = await pool.query(`SELECT type, status, count(*)::int AS n FROM applications GROUP BY type, status`);
  const c = await pool.query(`SELECT status, count(*)::int AS n FROM certificates GROUP BY status`);
  const recent = await pool.query(`SELECT id, token, type, status, name, created_at FROM applications ORDER BY created_at DESC LIMIT 8`);
  const pending = await pool.query(
    `SELECT id, public_id, cert_no, husband_name_mr, husband_name_en, wife_name_mr, wife_name_en, created_at
       FROM certificates WHERE status = 'pending' ORDER BY created_at LIMIT 20`);
  res.json({ applications: a.rows, certificates: c.rows, recent: recent.rows, role: req.user.role,
    pendingCerts: pending.rows.map(r => ({ id: r.id, publicId: r.public_id, certNo: r.cert_no,
      hName: r.husband_name_mr || r.husband_name_en, wName: r.wife_name_mr || r.wife_name_en, createdAt: r.created_at })) });
}));

app.get('/api/applications', requireAuth, wrap(async (req, res) => {
  const params = [], where = [];
  const type = String(req.query.type || ''), status = String(req.query.status || ''), q = String(req.query.q || '').trim();
  if (APP_TYPES[type]) { params.push(type); where.push(`a.type = $${params.length}`); }
  if (APP_STATUSES.includes(status)) { params.push(status); where.push(`a.status = $${params.length}`); }
  if (q) { params.push('%' + q.replace(/[%_\\]/g, m => '\\' + m) + '%'); where.push(`(a.token ILIKE $${params.length} OR a.name ILIKE $${params.length} OR a.mobile ILIKE $${params.length})`); }
  const { rows } = await pool.query(
    `SELECT a.id, a.token, a.type, a.status, a.name, a.mobile, a.created_at, a.updated_at, c.id AS certificate_id
       FROM applications a LEFT JOIN certificates c ON c.application_id = a.id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY a.created_at DESC LIMIT 300`, params);
  res.json(rows);
}));
app.get('/api/applications/:id', requireAuth, wrap(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT a.*, c.id AS certificate_id FROM applications a LEFT JOIN certificates c ON c.application_id = a.id WHERE a.id = $1`,
    [parseInt(req.params.id, 10) || 0]);
  if (!rows[0]) return res.status(404).json({ error: 'Not found' });
  delete rows[0].ip;
  rows[0].history = await historyFor('application', rows[0].id, rows[0].certificate_id);
  res.json(rows[0]);
}));
app.patch('/api/applications/:id', requireAuth, wrap(async (req, res) => {
  const status = String(req.body.status || '');
  if (!APP_STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status' });
  const note = String(req.body.note || '').slice(0, 1000);
  const id = parseInt(req.params.id, 10) || 0;
  const before = await pool.query('SELECT status, admin_note FROM applications WHERE id = $1', [id]);
  if (!before.rows[0]) return res.status(404).json({ error: 'Not found' });
  const { rows } = await pool.query(
    `UPDATE applications SET status = $1, admin_note = $2, updated_at = now() WHERE id = $3
     RETURNING id, token, status, admin_note, CASE WHEN data->>'emailVerified' = 'yes' THEN data->>'email' END AS email`, [status, note, id]);
  const changed = before.rows[0].status !== status || (before.rows[0].admin_note || '') !== note;
  if (changed) {
    await logEvent(pool, 'application', id, 'status', { status, note, actor: req.user.id });
    if (before.rows[0].status !== status) notifyApplicant(req, rows[0], STATUS_TEXT[status], note);
  }
  res.json({ id: rows[0].id, status: rows[0].status, admin_note: rows[0].admin_note });
}));
app.delete('/api/applications/:id', requireAdmin, wrap(async (req, res) => {
  const { rowCount } = await pool.query('DELETE FROM applications WHERE id = $1', [parseInt(req.params.id, 10) || 0]);
  if (!rowCount) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
}));

app.get('/api/certificates/next-no', requireAuth, wrap(async (req, res) => {
  const { rows } = await pool.query(
    "SELECT COALESCE(MAX(NULLIF(regexp_replace(cert_no, '\\D', '', 'g'), '')::bigint), 0) + 1 AS n FROM certificates");
  res.json({ next: String(rows[0].n) });
}));
app.get('/api/certificates', requireAuth, wrap(async (req, res) => {
  const q = String(req.query.q || '').trim();
  const status = String(req.query.status || '');
  const params = [], where = [];
  if (q) {
    params.push('%' + q.replace(/[%_\\]/g, m => '\\' + m) + '%');
    where.push(`(cert_no ILIKE $1 OR public_id ILIKE $1 OR husband_name_mr ILIKE $1 OR husband_name_en ILIKE $1
             OR wife_name_mr ILIKE $1 OR wife_name_en ILIKE $1 OR husband_aadhaar ILIKE $1 OR wife_aadhaar ILIKE $1)`);
  }
  if (CERT_STATUSES.includes(status)) { params.push(status); where.push(`status = $${params.length}`); }
  const { rows } = await pool.query(
    `SELECT id, public_id, status, cert_no, reg_date, husband_name_mr, husband_name_en, wife_name_mr, wife_name_en, marriage_date,
            created_at, approved_at
       FROM certificates ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY created_at DESC LIMIT 300`, params);
  res.json(rows.map(r => ({
    id: r.id, publicId: r.public_id, status: r.status, certNo: r.cert_no, regDate: r.reg_date,
    hNameMr: r.husband_name_mr, hNameEn: r.husband_name_en, wNameMr: r.wife_name_mr, wNameEn: r.wife_name_en,
    marDate: r.marriage_date, createdAt: r.created_at, approvedAt: r.approved_at
  })));
}));
const CERT_SELECT = `SELECT c.*, u.username AS approved_by_name FROM certificates c LEFT JOIN users u ON u.id = c.approved_by WHERE c.id = $1`;
app.get('/api/certificates/:id', requireAuth, wrap(async (req, res) => {
  const { rows } = await pool.query(CERT_SELECT, [parseInt(req.params.id, 10) || 0]);
  if (!rows[0]) return res.status(404).json({ error: 'Not found' });
  res.json({ ...rowToCert(rows[0]), verifyUrl: verifyUrl(req, rows[0]) });
}));
app.get('/api/certificates/:id/history', requireAuth, wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  const { rows } = await pool.query('SELECT application_id FROM certificates WHERE id = $1', [id]);
  if (!rows[0]) return res.status(404).json({ error: 'Not found' });
  res.json(await historyFor('application', rows[0].application_id || 0, id));
}));
app.get('/api/certificates/:id/qr.svg', requireAuth, wrap(async (req, res) => {
  const { rows } = await pool.query('SELECT public_id, verify_code FROM certificates WHERE id = $1', [parseInt(req.params.id, 10) || 0]);
  if (!rows[0]) return res.status(404).end();
  const svg = await QRCode.toString(verifyUrl(req, rows[0]), { type: 'svg', errorCorrectionLevel: 'M', margin: 1 });
  res.type('image/svg+xml').setHeader('Cache-Control', 'private, max-age=300');
  res.send(svg);
}));

async function saveCert(req, res, id) {
  const vals = certValues(req.body);
  const appId = parseInt(req.body.applicationId, 10) || null;
  const cols = Object.keys(vals);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let rows;
    if (id) {
      const old = (await client.query('SELECT * FROM certificates WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!old) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Not found' }); }
      const changed = cols.filter(c => (old[c] ?? null) !== vals[c]);
      if (changed.length) {
        // Changing an approved (or rejected) certificate sends it back for approval.
        const reopen = old.status === 'valid' || old.status === 'rejected';
        const set = cols.map((c, i) => `${c} = $${i + 1}`).join(', ');
        ({ rows } = await client.query(
          `UPDATE certificates SET ${set}, updated_at = now()${reopen ? ", status = 'pending', approved_by = NULL, approved_at = NULL, status_note = NULL" : ''}
            WHERE id = $${cols.length + 1} RETURNING *`, [...cols.map(c => vals[c]), id]));
        await logEvent(client, 'certificate', id, 'edited', { status: rows[0].status, isPublic: reopen, actor: req.user.id });
      }
    } else {
      const ph = cols.map((_, i) => `$${i + 1}`).join(', ');
      ({ rows } = await client.query(
        `INSERT INTO certificates (${cols.join(', ')}, created_by, application_id, status) VALUES (${ph}, $${cols.length + 1}, $${cols.length + 2}, 'pending') RETURNING *`,
        [...cols.map(c => vals[c]), req.user.id, appId]));
      await assignPublicIds(client, rows[0].id, vals.reg_date);
      await logEvent(client, 'certificate', rows[0].id, 'created', { status: 'pending', actor: req.user.id });
      if (appId) {
        await client.query(`UPDATE applications SET status = 'in_review', updated_at = now() WHERE id = $1`, [appId]);
        await logEvent(client, 'application', appId, 'status', { status: 'in_review', isPublic: false, actor: req.user.id });
      }
    }
    await client.query('COMMIT');
    ({ rows } = await pool.query(CERT_SELECT, [id || rows[0].id]));
    res.json({ ...rowToCert(rows[0]), verifyUrl: verifyUrl(req, rows[0]) });
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    if (e.code === '23505') return res.status(409).json({ error: `प्रमाणपत्र क्र. ${vals.cert_no} आधीच आहे / Certificate No. ${vals.cert_no} already exists` });
    if (e.code === '23503') return res.status(400).json({ error: 'Linked application not found.' });
    throw e;
  } finally { client.release(); }
}
app.post('/api/certificates', requireAuth, wrap((req, res) => saveCert(req, res, null)));
app.put('/api/certificates/:id', requireAuth, wrap((req, res) => saveCert(req, res, parseInt(req.params.id, 10) || 0)));
// Approve / reject / cancel / restore. Admins only.
//   approve: pending|rejected -> valid     reject: pending -> rejected (reason required)
//   cancel:  valid -> cancelled (reason required)     restore: cancelled -> valid
const CERT_ACTIONS = {
  approve: { from: ['pending', 'rejected'], to: 'valid', event: 'approved', appStatus: 'completed' },
  reject:  { from: ['pending'], to: 'rejected', event: 'rejected', appStatus: 'rejected', needsNote: true },
  cancel:  { from: ['valid'], to: 'cancelled', event: 'cancelled', needsNote: true },
  restore: { from: ['cancelled'], to: 'valid', event: 'restored' }
};
app.post('/api/certificates/:id/:action(approve|reject|cancel|restore)', requireAdmin, wrap(async (req, res) => {
  const act = CERT_ACTIONS[req.params.action];
  const id = parseInt(req.params.id, 10) || 0;
  const note = String(req.body.note || '').trim().slice(0, 1000);
  if (act.needsNote && !note) return res.status(400).json({ error: 'कारण लिहा / Please give a reason.' });
  const client = await pool.connect();
  let appRow = null;
  try {
    await client.query('BEGIN');
    const cur = (await client.query('SELECT status, application_id FROM certificates WHERE id = $1 FOR UPDATE', [id])).rows[0];
    if (!cur) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Not found' }); }
    if (!act.from.includes(cur.status)) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: `हे प्रमाणपत्र आता "${cur.status}" आहे / This certificate is "${cur.status}" — that action is not possible.` });
    }
    const approving = act.to === 'valid' && req.params.action === 'approve';
    await client.query(
      `UPDATE certificates SET status = $1, status_note = $2, updated_at = now()
         ${approving ? ', approved_by = $4, approved_at = now()' : ''} WHERE id = $3`,
      approving ? [act.to, note || null, id, req.user.id] : [act.to, note || null, id]);
    await logEvent(client, 'certificate', id, act.event, { status: act.to, note, actor: req.user.id });
    if (cur.application_id && act.appStatus) {
      ({ rows: [appRow] } = await client.query(
        `UPDATE applications SET status = $1, admin_note = CASE WHEN $2 <> '' THEN $2 ELSE admin_note END, updated_at = now()
          WHERE id = $3 RETURNING id, token, CASE WHEN data->>'emailVerified' = 'yes' THEN data->>'email' END AS email`, [act.appStatus, note, cur.application_id]));
      if (appRow) await logEvent(client, 'application', appRow.id, 'status', { status: act.appStatus, isPublic: false, actor: req.user.id });
    }
    await client.query('COMMIT');
  } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; }
  finally { client.release(); }
  if (appRow) notifyApplicant(req, appRow, req.params.action === 'approve'
    ? 'विवाह प्रमाणपत्र मंजूर / Marriage certificate approved' : 'नाकारला / Rejected', note);
  const { rows } = await pool.query(CERT_SELECT, [id]);
  res.json({ ...rowToCert(rows[0]), verifyUrl: verifyUrl(req, rows[0]) });
}));
app.delete('/api/certificates/:id', requireAdmin, wrap(async (req, res) => {
  const { rowCount } = await pool.query('DELETE FROM certificates WHERE id = $1', [parseInt(req.params.id, 10) || 0]);
  if (!rowCount) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
}));

// ---- Users (admins only). Admins approve certificates; operators only enter data. ----
app.get('/api/users', requireAdmin, wrap(async (req, res) => {
  const { rows } = await pool.query('SELECT id, username, role, must_change, created_at FROM users ORDER BY id');
  res.json(rows.map(u => ({ id: u.id, username: u.username, role: u.role, mustChange: u.must_change, createdAt: u.created_at, me: u.id === req.user.id })));
}));
app.post('/api/users', requireAdmin, wrap(async (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  const role = req.body.role === 'admin' ? 'admin' : 'operator';
  if (!/^[A-Za-z0-9._@-]{3,40}$/.test(username)) return res.status(400).json({ error: 'Username: 3–40 letters, numbers or . _ @ -' });
  if (password.length < 8) return res.status(400).json({ error: 'पासवर्ड किमान ८ अक्षरे / Password must be at least 8 characters' });
  try {
    const { rows } = await pool.query('INSERT INTO users (username, password_hash, must_change, role) VALUES ($1, $2, TRUE, $3) RETURNING id',
      [username, await bcrypt.hash(password, 10), role]);
    res.json({ id: rows[0].id });
  } catch (e) { if (e.code === '23505') return res.status(409).json({ error: 'That username is taken.' }); throw e; }
}));
app.patch('/api/users/:id', requireAdmin, wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  if (id === req.user.id) return res.status(400).json({ error: 'स्वतःचे खाते "खाते" विभागात बदला / Change your own account in the Account section.' });
  const sets = [], params = [];
  if (req.body.role) {
    const role = req.body.role === 'admin' ? 'admin' : 'operator';
    params.push(role); sets.push(`role = $${params.length}`);
  }
  if (req.body.password) {
    if (String(req.body.password).length < 8) return res.status(400).json({ error: 'पासवर्ड किमान ८ अक्षरे / Password must be at least 8 characters' });
    params.push(await bcrypt.hash(String(req.body.password), 10)); sets.push(`password_hash = $${params.length}`, 'must_change = TRUE');
  }
  if (!sets.length) return res.status(400).json({ error: 'Nothing to change.' });
  params.push(id);
  const { rowCount } = await pool.query(`UPDATE users SET ${sets.join(', ')}, updated_at = now() WHERE id = $${params.length}`, params);
  if (!rowCount) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
}));
app.delete('/api/users/:id', requireAdmin, wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  if (id === req.user.id) return res.status(400).json({ error: 'You cannot delete your own account.' });
  const { rowCount } = await pool.query('DELETE FROM users WHERE id = $1', [id]);
  if (!rowCount) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
}));

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// ======================= PAGES =======================
const PUB = path.join(__dirname, 'public');
const adminPage = file => wrap(async (req, res) => {
  if (!(await currentUser(req))) return res.redirect('/admin/login');
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(path.join(PUB, 'admin', file));
});
app.get('/admin/login', (req, res) => res.sendFile(path.join(PUB, 'admin', 'login.html')));
app.get(['/admin', '/admin/'], adminPage('index.html'));
app.get('/admin/certificate', adminPage('certificate.html'));
app.get(['/admin-login', '/admin/index.html', '/admin/certificate.html', '/admin/login.html'], (req, res) => res.redirect('/admin'));

app.use(express.static(PUB, { index: false, maxAge: IS_PROD ? '1d' : 0 }));

// Every other path is a page of the public site (client-side router in site.js).
const SITE_ROUTES = ['/', '/home', '/admin-committee', '/smart-village', '/citizen-portal', '/schemes', '/rti', '/grievance',
  '/activity', '/aboutus', '/contact', '/education', '/gallery', '/track', '/marriagecertificate', '/marriage-certificate', '/marriage-apply',
  '/birth-certificate', '/birth-apply', '/death-certificate', '/death-apply', '/residence-certificate', '/residence-apply'];
app.get(SITE_ROUTES, (req, res) => { res.setHeader('Cache-Control', 'no-cache'); res.sendFile(path.join(PUB, 'site.html')); });
app.use((req, res) => res.status(404).sendFile(path.join(PUB, 'site.html')));

app.use((err, req, res, next) => {
  if (err.status) return res.status(err.status).json({ error: err.message });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Data too large.' });
  console.error(err);
  res.status(500).json({ error: 'Server error. Please try again.' });
});

migrate()
  .then(() => app.listen(PORT, () => console.log(`Gram Panchayat site on http://localhost:${PORT}`)))
  .catch(e => { console.error('Database setup failed:', e.message); process.exit(1); });
