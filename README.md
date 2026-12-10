# DigitalMC — Marriage Certificate Generator

Web app for a Gram Panchayat to create, save and print the Maharashtra
**Certificate of Registration of Marriage (Form E)**, with the Gram Panchayat QR on every certificate.

- Login protected (default `Admin` / `Admin@123`, which the app asks you to change on first login)
- Certificates are saved in PostgreSQL (Neon), with search, edit, reprint and delete
- Gram Panchayat / Taluka / District details are entered once and shared by every user
- Prints on one A4 page (Print → A4, turn off "Headers and footers")

## Run locally

1. Install Node.js 20 or later.
2. Create a `.env` file (never commit it):
   ```
   DATABASE_URL="postgresql://...your Neon connection string..."
   SESSION_SECRET="any long random text"
   PORT=5500
   ```
3. Install and start:
   ```
   npm install
   npm run dev
   ```
4. Open http://localhost:5500

Tables are created automatically on first start (`users`, `settings`, `certificates`).

## Deploy on Render (Blueprint)

1. Push this repository to GitHub.
2. In Render: **New → Blueprint**, pick this repository. Render reads `render.yaml`.
3. When asked for `DATABASE_URL`, paste the Neon connection string.
   `SESSION_SECRET` is generated automatically.
4. After deploy, open the site, sign in with `Admin` / `Admin@123` and change the login straight away.

## Forgot the login?

Delete the user row and restart the service; the default `Admin` / `Admin@123` login is created again:

```sql
DELETE FROM users;
```

## Files

| Path | What it is |
|---|---|
| `server.js` | Express server: login, account, certificate and settings API, database setup |
| `public/index.html` | Certificate form, live preview and print layout |
| `public/login.html` | Login page |
| `public/qr.png` | QR printed on every certificate |
| `public/emblem.png` | (optional) emblem shown at the top — or upload it in the app |
| `render.yaml` | Render Blueprint |
