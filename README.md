# DigitalMC — ग्रामपंचायत गंगावऱ्हे-सावरगाव

Official-style website for Gangavarhe-Savargaon Gram Panchayat (Nashik) with online applications
and a marriage registration certificate system with QR verification.

## What's inside

**Public website** (`/`)
- Home, Admin Committee, Smart Village, Citizen Portal, Schemes, RTI, Grievance, Activity, About Us — Marathi / English toggle
- Online applications for birth, death, residence and **marriage** certificates, plus grievances and contact messages.
  Every submission gets a token (e.g. `MR-2026-123456`).
- `/track` — citizens check status with their token (unique ID) + mobile number, **or token + email OTP**,
  and see the full progress history (submitted → certificate prepared → approved, with dates)
- Optional email on applications: verified by a 6-digit **email OTP** before submitting; verified
  emails get the token, status changes and the approval by email
- `/marriagecertificate` — **certificate verification**. Each certificate's QR code opens
  `/marriagecertificate?id=GVS-MC-2026-00001&code=XXXXXXXX` and shows whether it is genuine or cancelled
  (Aadhaar is masked). The ID and code are also printed under the QR for manual checking.

**Admin** (`/admin`, default login `Admin` / `Admin@123`, which must be changed on first login)
- Dashboard with counts, **certificates awaiting approval** and recent applications
- **Approval workflow** for marriage certificates:
  - a new certificate is saved as **pending**; its QR verification says "not approved yet" and its print carries
    a "NOT APPROVED" mark
  - an **admin** approves it (→ valid, records who and when) or rejects it with a reason the applicant sees
  - an approved certificate can be cancelled (reason required) and restored; editing an approved certificate
    sends it back for approval
  - every step is logged: history per certificate / application in the admin, public steps on `/track`
- **Users & roles** (Users tab, admins only): *Admin* approves / rejects / cancels / deletes and manages users;
  *Operator* enters applications and certificates but cannot approve
- Marriage certificates: create, edit, print (Form E, A4), open the public verification page
- Applications by type: view details and photos, change status, add a note the citizen sees when tracking
- Marriage application → **"प्रमाणपत्र तयार करा"** pre-fills the certificate; saving links them and marks the application completed

## Run locally

1. Node.js 20+.
2. `.env` (never commit it):
   ```
   DATABASE_URL="postgresql://...neon connection string..."
   SESSION_SECRET="any long random text"
   PORT=5500
   # Optional: domain printed in QR codes (defaults to the address the admin is using)
   # PUBLIC_BASE_URL="https://your-domain.example"
   # Optional email (OTP + status emails). Without these, email features are switched off.
   # SMTP_HOST="smtp-relay.brevo.com"
   # SMTP_PORT=587
   # SMTP_USER="..."
   # SMTP_PASS="..."
   # MAIL_FROM="Gram Panchayat <nsk.gangavarhe@gmail.com>"
   ```
3. `npm install` then `npm run dev`, open http://localhost:5500

Tables (`users`, `settings`, `applications`, `certificates`, `events`, `email_otps`) are created/updated automatically on start.
Upgrading keeps existing certificates **valid** and makes the existing login an **admin**; only new certificates need approval.

## Deploy on Render (Blueprint)

`render.yaml` defines the web service. Set `DATABASE_URL` in Render; `SESSION_SECRET` is generated.
If you attach a custom domain, set `PUBLIC_BASE_URL` to it so QR codes always use that domain.

## Email setup (for OTP)

Any SMTP service works. Free options that cover a village office easily:
- **Brevo** — free 300 emails/day. Host `smtp-relay.brevo.com`, port `587` (or `2525`), user + SMTP key from Brevo.
- **Gmail** — the office Gmail with an *App password* (needs 2-step verification). Host `smtp.gmail.com`, port `587`.

Set the five `SMTP_*` / `MAIL_FROM` variables in Render → Environment, then redeploy. The admin Account page shows
whether email is on. Note: Render's free plan may block outgoing mail on port 587; if OTP emails time out there,
use Brevo on port `2525` or a paid instance.

## Running cost (estimate)

| Item | Free tier | When you'd pay |
|---|---|---|
| Database (Neon Postgres) | 0.5 GB storage | ≈ 1,500–2,000 marriage records with photos (~250 KB each: application + certificate). Other applications are ~2–5 KB. Past that, Neon's paid plan (usage-based, a few USD/month at this size) |
| Email OTP (Brevo / Gmail) | 300/day (Brevo), ~500/day (Gmail) | ~5–6 emails per marriage application → free up to thousands of applications/month |
| Web server (Render) | Free (sleeps after 15 min idle, ~30–60 s first load) | Starter ≈ USD 7/month to stay always on |
| SMS OTP (not used) | — | ₹0.15–0.30 per SMS plus one-time DLT sender registration — why email OTP was chosen |

Prices change; check neon.tech/pricing, render.com/pricing and brevo.com/pricing before deciding.

## Demo login

On the first start after this version is deployed, the server sets the admin login to
**`admin` / `admin@123`** (once only; it reuses the existing `Admin` account). Change the password
in Admin → Account after the demo. To skip this, set `DEMO_LOGIN=off` in Render before deploying.

## Forgot the admin login?

Run `DELETE FROM users;` in Neon and restart the service — the default `Admin` / `Admin@123` comes back.

## Files

| Path | What it is |
|---|---|
| `server.js` | Express server: public + admin APIs, QR generation, sessions, database setup |
| `public/site.html`, `site.js`, `site.css` | Public website (client-side routing, no build step) |
| `public/admin/index.html` | Admin dashboard |
| `public/admin/certificate.html` | Marriage certificate editor / print layout |
| `public/admin/login.html` | Admin login |
| `public/assets/` | Images |
| `render.yaml` | Render Blueprint |
