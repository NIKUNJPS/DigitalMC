# DigitalMC — ग्रामपंचायत गंगावऱ्हे-सावरगाव

Official-style website for Gangavarhe-Savargaon Gram Panchayat (Nashik) with online applications
and a marriage registration certificate system with QR verification.

## What's inside

**Public website** (`/`)
- Home, Admin Committee, Smart Village, Citizen Portal, Schemes, RTI, Grievance, Activity, About Us — Marathi / English toggle
- Online applications for birth, death, residence and **marriage** certificates, plus grievances and contact messages.
  Every submission gets a token (e.g. `MR-2026-123456`).
- `/track` — citizens check status with token + mobile number
- `/marriagecertificate` — **certificate verification**. Each certificate's QR code opens
  `/marriagecertificate?id=GVS-MC-2026-00001&code=XXXXXXXX` and shows whether it is genuine or cancelled
  (Aadhaar is masked). The ID and code are also printed under the QR for manual checking.

**Admin** (`/admin`, default login `Admin` / `Admin@123`, which must be changed on first login)
- Dashboard with counts and recent applications
- Marriage certificates: create, edit, print (Form E, A4), cancel / restore, open the public verification page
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
   ```
3. `npm install` then `npm run dev`, open http://localhost:5500

Tables (`users`, `settings`, `applications`, `certificates`) are created/updated automatically on start.

## Deploy on Render (Blueprint)

`render.yaml` defines the web service. Set `DATABASE_URL` in Render; `SESSION_SECRET` is generated.
If you attach a custom domain, set `PUBLIC_BASE_URL` to it so QR codes always use that domain.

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
