# Style Transfer Studio — Smart Trial Room

A laptop-webcam virtual fitting-room prototype with sign-up, sign-in, and protected try-on access.

## Included
- Live laptop webcam preview (browser permission required)
- Capture / retake customer photo
- Garment catalogue with selectable items
- Optional upload of your own garment image
- Flask backend proxy for TryOnCloud (API key stays server-side)
- Real PNG result display, download, and QR share link
- Clear setup and API error states
- Sign up / sign in with hashed passwords and signed 12-hour bearer tokens
- Protected virtual try-on endpoint and logout
- Login and signup rate limits

## Requirements
- Node.js 18+
- Python 3.10+
- Chrome / Edge recommended
- Webcam permission
- TryOnCloud API key for real AI generation

## 1. Start backend (Windows PowerShell)

```powershell
cd backend
py -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Open `backend/.env` and set unique secrets:
```env
APP_SECRET_KEY=use-a-long-random-secret-here
TRYONCLOUD_API_KEY=your_rotated_tryoncloud_key
```

Then run:
```powershell
python app.py
```
Backend runs at http://localhost:5000.

For safe integration testing without spending a credit, set:
```env
TRYONCLOUD_MOCK=true
```
Mock mode validates the API request and returns the original person image, not an AI-generated try-on. Set it to `false` for real generation.

## 2. Start frontend (new terminal)

```powershell
cd frontend
npm install
npm run dev
```

Open the local URL printed by Vite (usually http://localhost:5173).

## 3. Real AI try-on
The backend calls:
`POST https://www.tryoncloud.com/api/v1/generate`

It sends multipart fields `person_image` and `garment_image`, with `X-API-KEY` on the server. The response is PNG bytes. API docs:
https://www.tryoncloud.com/docs/generate

TryOnCloud currently advertises 10 free try-ons for new accounts; confirm current account allowance and pricing in its dashboard before using real mode. Real generations may consume credits.

## Authentication notes

- The app opens on Sign In / Create Account. The webcam and try-on workspace load only after authentication.
- Passwords are stored as Werkzeug password hashes, never as plaintext.
- Auth tokens are held in `sessionStorage` and expire after 12 hours. Signing out clears the browser session token.
- Login and signup are limited to 5 attempts per minute per IP using Flask-Limiter. For multi-instance production, configure a shared rate-limit storage backend.
- Local development uses SQLite at `backend/users.sqlite3`. On Render, attach a persistent disk and set `DB_PATH=/var/data/users.sqlite3`. This SQLite setup is suitable only for a single backend instance; for scaling/multiple instances, migrate to managed PostgreSQL. Back up the database.
- Set `APP_SECRET_KEY` to a long random value in Render. The backend refuses to start on Render if it is missing. Never reuse the development secret.
- Set `FRONTEND_ORIGIN` to the exact Vercel production origin (no trailing slash).
- Set `VITE_API_BASE_URL` in Vercel to the Render backend URL, then redeploy the frontend.
- Do not expose `TRYONCLOUD_API_KEY` as a `VITE_` variable. Keep it only in backend environment variables.

## Important
- Never put your TryOnCloud API key in React/Vite frontend code.
- Do not commit `.env`.
- Use only customer photos captured with clear consent.
- The included catalogue uses remote demo garment images. For a store demo, upload your own clean product photos.
- Webcam access works on `localhost` or HTTPS, not arbitrary insecure network URLs.
- This remains a prototype. Before public launch, use HTTPS, review privacy/consent and image-retention policies, set production secrets, use a persistent database, and run end-to-end security tests.

## Frontend configuration

The frontend reads its backend URL from `VITE_API_BASE_URL` and falls back to `http://localhost:5000` for local development. Copy `frontend/.env.example` to `frontend/.env` and set the deployed backend URL when hosting the frontend separately.

## Security note

Never commit `backend/.env` or paste API keys into source files. Configure `TRYONCLOUD_API_KEY` as a private environment variable in your local backend environment or hosting provider. The distributable project archive intentionally excludes `.env` files.
