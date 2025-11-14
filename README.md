# Hybrid Drive Encryptor (full runnable example)

This project demonstrates a hybrid architecture for client-side envelope encryption + resumable uploads to Google Drive.

**Two parts:**
- `server/` — Node/Express server that performs Google OAuth (server-side code flow) and exposes `/create-drive-session` to produce Drive resumable upload URLs using a server-held refresh token.
- `client/` — React + Vite frontend that encrypts files with envelope encryption (fileKey wrapped by passphrase-derived key), chunks them, and uploads encrypted chunks to the resumable URL.

## Prerequisites
- Node 18+ / npm
- A Google Cloud project with Drive API enabled
- A configured OAuth 2.0 Client (type: Web application) with redirect URI pointing to `http://localhost:4000/oauth2callback` (server's callback)

## Setup

1. Create Google OAuth credentials in Google Cloud Console. Add `http://localhost:4000/oauth2callback` to authorized redirect URIs.
2. Copy your **Client ID** and **Client Secret** into `server/.env` (use `.env.example` as guide).
3. Install and run server and client:

```bash
# from project root
cd server
npm install
cp .env.example .env   # edit .env with your values
npm start

# open new terminal for client
cd ../client
npm install
npm run dev
```

4. Visit `http://localhost:5173` (Vite default) to open the UI.
5. Click **Sign in with Google (server)** to perform server-side OAuth (this will store a refresh token in server/store.json for demo purposes).
6. Choose a file, enter a passphrase, and press **Encrypt & Upload**.

## Notes

* This demo stores the refresh token in `server/store.json` (insecure, for demo only). In production, store securely (database, encrypted vault).
* The server returns a Drive resumable `uploadUrl`. The client then uploads encrypted chunks directly to that URL using `PUT` + `Content-Range`.
* Adjust chunk size in `client/src/encrypt.js` (default 16 MiB).

### New features in this version
- Download & decrypt implemented client-side using streamSaver.js so decrypted data streams to disk.
- UI supports pause/resume and shows per-chunk progress.
- Adapters for OneDrive and Dropbox are included as examples; you still need to create app credentials and server-side session helpers for them.