'use strict';
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const QRCode = require('qrcode');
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
  const { rows } = await pool.query('SELECT id, username, password_hash, must_change FROM users WHERE id = $1', [p.uid]);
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

function httpErr(status, message) { const e = new Error(message); e.status = status; return e; }
const DATA_URL_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

// ---------------------------------------------------------------------------
// Certificates helpers
// ---------------------------------------------------------------------------
function rowToCert(r) {
  const c = { id: r.id, publicId: r.public_id, verifyCode: r.verify_code, status: r.status,
    applicationId: r.application_id, createdAt: r.created_at, updatedAt: r.updated_at };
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
  submitLimit.hit(ip);
  const year = new Date().getFullYear();
  for (let i = 0; i < 5; i++) {
    const token = `${APP_TYPES[type].prefix}-${year}-${randCode(6, '0123456789')}`;
    try {
      await pool.query(
        'INSERT INTO applications (token, type, name, mobile, data, ip) VALUES ($1, $2, $3, $4, $5, $6)',
        [token, type, appName(type, data).slice(0, 200), data.mobile || null, data, ip]);
      return res.json({ token });
    } catch (e) { if (e.code !== '23505') throw e; }
  }
  throw httpErr(500, 'Please try again.');
}));

// Track an application: needs token + the mobile number used, so tokens alone reveal nothing.
app.get('/api/public/applications/:token', wrap(async (req, res) => {
  const ip = req.ip;
  if (verifyLimit.blocked(ip)) return res.status(429).json({ error: 'Too many requests, try later.' });
  verifyLimit.hit(ip);
  const mobile = String(req.query.mobile || '').replace(/\D/g, '').slice(-10);
  const { rows } = await pool.query(
    `SELECT a.token, a.type, a.status, a.admin_note, a.created_at, a.updated_at, a.mobile,
            c.public_id, c.verify_code, c.status AS cert_status
       FROM applications a LEFT JOIN certificates c ON c.application_id = a.id
      WHERE a.token = $1`, [String(req.params.token).trim().toUpperCase()]);
  const r = rows[0];
  if (!r || !r.mobile || r.mobile !== mobile) return res.status(404).json({ error: 'अर्ज सापडला नाही / Application not found. Check the token and mobile number.' });
  res.json({ token: r.token, type: r.type, status: r.status, note: r.admin_note || '', createdAt: r.created_at, updatedAt: r.updated_at,
    certificate: r.public_id && r.cert_status === 'valid' ? { id: r.public_id, code: r.verify_code } : null });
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
  res.json({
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
  res.json({ username: u.username, mustChange: u.must_change });
}));
app.post('/api/logout', (req, res) => { setSessionCookie(res, ''); res.json({ ok: true }); });
app.get('/api/me', requireAuth, (req, res) => res.json({ username: req.user.username, mustChange: req.user.must_change }));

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
  res.json({ applications: a.rows, certificates: c.rows, recent: recent.rows });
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
  res.json(rows[0]);
}));
app.patch('/api/applications/:id', requireAuth, wrap(async (req, res) => {
  const status = String(req.body.status || '');
  if (!APP_STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status' });
  const note = String(req.body.note || '').slice(0, 1000);
  const { rows } = await pool.query(
    'UPDATE applications SET status = $1, admin_note = $2, updated_at = now() WHERE id = $3 RETURNING id, status, admin_note',
    [status, note, parseInt(req.params.id, 10) || 0]);
  if (!rows[0]) return res.status(404).json({ error: 'Not found' });
  res.json(rows[0]);
}));
app.delete('/api/applications/:id', requireAuth, wrap(async (req, res) => {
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
  const params = [];
  let where = '';
  if (q) {
    params.push('%' + q.replace(/[%_\\]/g, m => '\\' + m) + '%');
    where = `WHERE cert_no ILIKE $1 OR public_id ILIKE $1 OR husband_name_mr ILIKE $1 OR husband_name_en ILIKE $1
             OR wife_name_mr ILIKE $1 OR wife_name_en ILIKE $1 OR husband_aadhaar ILIKE $1 OR wife_aadhaar ILIKE $1`;
  }
  const { rows } = await pool.query(
    `SELECT id, public_id, status, cert_no, reg_date, husband_name_mr, husband_name_en, wife_name_mr, wife_name_en, marriage_date, created_at
       FROM certificates ${where} ORDER BY created_at DESC LIMIT 300`, params);
  res.json(rows.map(r => ({
    id: r.id, publicId: r.public_id, status: r.status, certNo: r.cert_no, regDate: r.reg_date,
    hNameMr: r.husband_name_mr, hNameEn: r.husband_name_en, wNameMr: r.wife_name_mr, wNameEn: r.wife_name_en,
    marDate: r.marriage_date, createdAt: r.created_at
  })));
}));
app.get('/api/certificates/:id', requireAuth, wrap(async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM certificates WHERE id = $1', [parseInt(req.params.id, 10) || 0]);
  if (!rows[0]) return res.status(404).json({ error: 'Not found' });
  res.json({ ...rowToCert(rows[0]), verifyUrl: verifyUrl(req, rows[0]) });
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
      const set = cols.map((c, i) => `${c} = $${i + 1}`).join(', ');
      ({ rows } = await client.query(`UPDATE certificates SET ${set}, updated_at = now() WHERE id = $${cols.length + 1} RETURNING *`,
        [...cols.map(c => vals[c]), id]));
      if (!rows[0]) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Not found' }); }
    } else {
      const ph = cols.map((_, i) => `$${i + 1}`).join(', ');
      ({ rows } = await client.query(
        `INSERT INTO certificates (${cols.join(', ')}, created_by, application_id) VALUES (${ph}, $${cols.length + 1}, $${cols.length + 2}) RETURNING *`,
        [...cols.map(c => vals[c]), req.user.id, appId]));
      await assignPublicIds(client, rows[0].id, vals.reg_date);
      if (appId) await client.query(`UPDATE applications SET status = 'completed', updated_at = now() WHERE id = $1`, [appId]);
      ({ rows } = await client.query('SELECT * FROM certificates WHERE id = $1', [rows[0].id]));
    }
    await client.query('COMMIT');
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
app.patch('/api/certificates/:id/status', requireAuth, wrap(async (req, res) => {
  const status = req.body.status === 'cancelled' ? 'cancelled' : 'valid';
  const { rows } = await pool.query('UPDATE certificates SET status = $1, updated_at = now() WHERE id = $2 RETURNING id, status',
    [status, parseInt(req.params.id, 10) || 0]);
  if (!rows[0]) return res.status(404).json({ error: 'Not found' });
  res.json(rows[0]);
}));
app.delete('/api/certificates/:id', requireAuth, wrap(async (req, res) => {
  const { rowCount } = await pool.query('DELETE FROM certificates WHERE id = $1', [parseInt(req.params.id, 10) || 0]);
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
  '/activity', '/aboutus', '/contact', '/track', '/marriagecertificate', '/marriage-certificate', '/marriage-apply',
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
