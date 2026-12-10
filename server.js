'use strict';
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const { Pool, types } = require('pg');

// Return DATE columns as plain 'YYYY-MM-DD' strings (no timezone shifting).
types.setTypeParser(1082, v => v);

const PORT = process.env.PORT || 5500;
const IS_PROD = process.env.NODE_ENV === 'production';
const SESSION_SECRET = process.env.SESSION_SECRET;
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
CREATE INDEX IF NOT EXISTS certificates_created_idx ON certificates (created_at DESC);
`;

async function migrate() {
  await pool.query(SCHEMA);
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM users');
  if (rows[0].n === 0) {
    const hash = await bcrypt.hash(DEFAULT_PASS, 10);
    await pool.query('INSERT INTO users (username, password_hash, must_change) VALUES ($1, $2, TRUE)', [DEFAULT_USER, hash]);
    console.log(`Created default login "${DEFAULT_USER}" — change it after first sign-in.`);
  }
}

// ---------------------------------------------------------------------------
// Sessions: HMAC-signed cookie. Survives server restarts (no server memory),
// and changing the password invalidates every existing session.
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
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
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
  if (mac.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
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

// Simple login throttle: 8 failed attempts per IP+username per 15 minutes.
const attempts = new Map();
function throttled(key) {
  const a = attempts.get(key);
  if (!a) return false;
  if (Date.now() - a.first > 15 * 60e3) { attempts.delete(key); return false; }
  return a.count >= 8;
}
function noteFail(key) {
  const a = attempts.get(key);
  if (!a || Date.now() - a.first > 15 * 60e3) attempts.set(key, { first: Date.now(), count: 1 }); else a.count++;
}

// ---------------------------------------------------------------------------
// Helpers for certificates
// ---------------------------------------------------------------------------
function rowToCert(r) {
  const c = { id: r.id, createdAt: r.created_at, updatedAt: r.updated_at };
  for (const [k, col] of Object.entries(CERT_FIELDS)) c[k] = r[col] ?? '';
  return c;
}
function certValues(body) {
  const out = {};
  for (const [k, col] of Object.entries(CERT_FIELDS)) {
    let v = body[k];
    v = v == null ? '' : String(v).trim();
    if (PHOTO_FIELDS.has(k)) {
      if (v && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) throw httpErr(400, 'Invalid photo.');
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
function httpErr(status, message) { const e = new Error(message); e.status = status; return e; }
const LIST_COLS = 'id, cert_no, reg_date, husband_name_mr, husband_name_en, wife_name_mr, wife_name_en, marriage_date, created_at';

// ---------------------------------------------------------------------------
// App
// ---------------------------------------------------------------------------
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '5mb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

app.get('/healthz', wrap(async (req, res) => { await pool.query('SELECT 1'); res.json({ ok: true }); }));

// --- auth ---
app.post('/api/login', wrap(async (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  const key = req.ip + '|' + username.toLowerCase();
  if (throttled(key)) return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
  const { rows } = await pool.query('SELECT * FROM users WHERE lower(username) = lower($1)', [username]);
  const u = rows[0];
  // Compare against a dummy hash for unknown users so timing doesn't reveal which usernames exist.
  const ok = await bcrypt.compare(password, u ? u.password_hash : DUMMY_HASH) && !!u;
  if (!u || !ok) { noteFail(key); return res.status(401).json({ error: 'चुकीचे नाव किंवा पासवर्ड / Wrong username or password' }); }
  attempts.delete(key);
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

// --- office settings (Gram Panchayat details + emblem) ---
app.get('/api/settings', requireAuth, wrap(async (req, res) => {
  const { rows } = await pool.query("SELECT value FROM settings WHERE key = 'office'");
  res.json(rows[0] ? rows[0].value : {});
}));
app.put('/api/settings', requireAuth, wrap(async (req, res) => {
  const v = {};
  for (const k of OFFICE_KEYS) {
    const s = req.body[k] == null ? '' : String(req.body[k]);
    if (k === 'emblem') {
      if (s && (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s) || s.length > 1_000_000)) return res.status(400).json({ error: 'Invalid emblem image.' });
    } else if (s.length > 300) return res.status(400).json({ error: 'Text too long.' });
    v[k] = s;
  }
  await pool.query(
    `INSERT INTO settings (key, value) VALUES ('office', $1)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [v]);
  res.json(v);
}));

// --- certificates ---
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
    where = `WHERE cert_no ILIKE $1 OR husband_name_mr ILIKE $1 OR husband_name_en ILIKE $1
             OR wife_name_mr ILIKE $1 OR wife_name_en ILIKE $1 OR husband_aadhaar ILIKE $1 OR wife_aadhaar ILIKE $1`;
  }
  const { rows } = await pool.query(`SELECT ${LIST_COLS} FROM certificates ${where} ORDER BY created_at DESC LIMIT 200`, params);
  res.json(rows.map(r => ({
    id: r.id, certNo: r.cert_no, regDate: r.reg_date, hNameMr: r.husband_name_mr, hNameEn: r.husband_name_en,
    wNameMr: r.wife_name_mr, wNameEn: r.wife_name_en, marDate: r.marriage_date
  })));
}));

app.get('/api/certificates/:id', requireAuth, wrap(async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM certificates WHERE id = $1', [parseInt(req.params.id, 10) || 0]);
  if (!rows[0]) return res.status(404).json({ error: 'Not found' });
  res.json(rowToCert(rows[0]));
}));

async function saveCert(req, res, id) {
  const vals = certValues(req.body);
  const cols = Object.keys(vals);
  try {
    let rows;
    if (id) {
      const set = cols.map((c, i) => `${c} = $${i + 1}`).join(', ');
      ({ rows } = await pool.query(`UPDATE certificates SET ${set}, updated_at = now() WHERE id = $${cols.length + 1} RETURNING *`,
        [...cols.map(c => vals[c]), id]));
      if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    } else {
      const ph = cols.map((_, i) => `$${i + 1}`).join(', ');
      ({ rows } = await pool.query(`INSERT INTO certificates (${cols.join(', ')}, created_by) VALUES (${ph}, $${cols.length + 1}) RETURNING *`,
        [...cols.map(c => vals[c]), req.user.id]));
    }
    res.json(rowToCert(rows[0]));
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: `प्रमाणपत्र क्र. ${vals.cert_no} आधीच आहे / Certificate No. ${vals.cert_no} already exists` });
    throw e;
  }
}
app.post('/api/certificates', requireAuth, wrap((req, res) => saveCert(req, res, null)));
app.put('/api/certificates/:id', requireAuth, wrap((req, res) => saveCert(req, res, parseInt(req.params.id, 10) || 0)));

app.delete('/api/certificates/:id', requireAuth, wrap(async (req, res) => {
  const { rowCount } = await pool.query('DELETE FROM certificates WHERE id = $1', [parseInt(req.params.id, 10) || 0]);
  if (!rowCount) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
}));

// --- pages ---
const PUB = path.join(__dirname, 'public');
app.get('/login', (req, res) => res.sendFile(path.join(PUB, 'login.html')));
app.get(['/', '/index.html'], wrap(async (req, res) => {
  if (!(await currentUser(req))) return res.redirect('/login');
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(path.join(PUB, 'index.html'));
}));
app.use(express.static(PUB, { index: false }));

app.use((err, req, res, next) => {
  if (err.status) return res.status(err.status).json({ error: err.message });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Data too large.' });
  console.error(err);
  res.status(500).json({ error: 'Server error. Please try again.' });
});

migrate()
  .then(() => app.listen(PORT, () => console.log(`Marriage certificate app on http://localhost:${PORT}`)))
  .catch(e => { console.error('Database setup failed:', e.message); process.exit(1); });
