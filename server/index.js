// server/index.js
const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const fetch = require('node-fetch');
const { google } = require('googleapis');
require('dotenv').config();

const { buildAuthUrl, exchangeCodeForTokens, refreshAccessToken } = require('./googleOAuth');

const app = express();
app.use(cors());
app.use(bodyParser.json({ limit: '10mb' }));

const PORT = process.env.PORT || 4000;
const CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const REDIRECT_URI = process.env.OAUTH_REDIRECT_URI || `http://localhost:${PORT}/oauth2callback`;
const STORE_FILE = path.join(__dirname, 'store.json');

function readStore() {
  try {
    return JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'));
  } catch (e) {
    return {};
  }
}
function writeStore(obj) {
  fs.writeFileSync(STORE_FILE, JSON.stringify(obj, null, 2));
}

// --- Google OAuth routes ---
app.get('/auth', (req, res) => {
  const url = buildAuthUrl(CLIENT_ID, REDIRECT_URI);
  res.redirect(url);
});

app.get('/oauth2callback', async (req, res) => {
  const code = req.query.code;
  if (!code) return res.status(400).send('Missing code');
  try {
    const tokens = await exchangeCodeForTokens(CLIENT_ID, CLIENT_SECRET, code, REDIRECT_URI);
    const store = readStore();
    if (tokens.refresh_token) store.refresh_token = tokens.refresh_token;
    store.access_token = tokens.access_token;
    store.expires_in = tokens.expires_in;
    writeStore(store);
    res.send('<h2>OAuth success — refresh token stored on server (demo)</h2><p>You can close this window and return to the app.</p>');
  } catch (err) {
    console.error(err?.response?.data || err);
    res.status(500).send('Exchange failed');
  }
});

// --- Google Drive upload session ---
app.post('/create-drive-session', async (req, res) => {
  const { name, size, mime } = req.body;
  const store = readStore();
  if (!store.refresh_token) return res.status(400).json({ error: 'No refresh token. Please authenticate via /auth first.' });

  try {
    const t = await refreshAccessToken(CLIENT_ID, CLIENT_SECRET, store.refresh_token);
    const accessToken = t.access_token;
    const metadata = { name, mimeType: mime || 'application/octet-stream' };

    const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8'
      },
      body: JSON.stringify(metadata)
    });
    if (!r.ok) {
      const txt = await r.text();
      return res.status(500).json({ error: 'Drive init failed', details: txt });
    }
    const uploadUrl = r.headers.get('location');
    store.last_upload = { name, size, uploadUrl, createdAt: new Date().toISOString() };
    writeStore(store);
    res.json({ uploadUrl });
  } catch (err) {
    console.error(err?.response?.data || err);
    res.status(500).json({ error: 'server error' });
  }
});

app.get('/store', (req, res) => {
  res.json(readStore());
});

// --- Google Drive download proxy ---
app.get('/api/drive/download/:fileId', async (req, res) => {
  const fileId = req.params.fileId;
  const auth = getGoogleOAuthClient(); // implement helper that returns OAuth2 client with valid access token
  const drive = google.drive({ version: 'v3', auth });

  try {
    const response = await drive.files.get({ fileId, alt: 'media' }, { responseType: 'stream' });
    res.setHeader('Content-Disposition', 'attachment; filename="file"');
    response.data.pipe(res);
  } catch (err) {
    console.error(err);
    res.status(500).send('Error fetching file from Drive');
  }
});

// --- OneDrive endpoints (demo) ---
app.post('/api/onedrive/createUploadSession', async (req, res) => {
  const { name, size } = req.body;
  const token = await getOneDriveAccessToken(); // implement helper
  const r = await fetch(`https://graph.microsoft.com/v1.0/me/drive/root:/${name}:/createUploadSession`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ item: { '@microsoft.graph.conflictBehavior': 'replace', name } })
  });
  const data = await r.json();
  res.json({ uploadUrl: data.uploadUrl });
});

app.get('/api/onedrive/download/:fileId', async (req, res) => {
  const fileId = req.params.fileId;
  const token = await getOneDriveAccessToken();
  const r = await fetch(`https://graph.microsoft.com/v1.0/me/drive/items/${fileId}/content`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  if (!r.ok) return res.status(500).send('Error fetching file');
  r.body.pipe(res);
});

// --- Dropbox endpoints (demo) ---
app.post('/api/dropbox/createUploadSession', async (req, res) => {
  const { name, size } = req.body;
  const token = await getDropboxAccessToken(); // implement helper
  const r = await fetch('https://content.dropboxapi.com/2/files/upload_session/start', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Dropbox-API-Arg': JSON.stringify({ close: false }),
      'Content-Type': 'application/octet-stream'
    },
    body: ''
  });
  const data = await r.json();
  res.json({ sessionId: data.session_id });
});

app.post('/api/dropbox/appendChunk', async (req, res) => {
  // Implement Dropbox append using session_id
  res.send({ ok: true });
});

app.get('/api/dropbox/download/:fileId', async (req, res) => {
  const token = await getDropboxAccessToken();
  const fileId = req.params.fileId;
  const r = await fetch('https://content.dropboxapi.com/2/files/download', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Dropbox-API-Arg': JSON.stringify({ path: fileId })
    }
  });
  if (!r.ok) return res.status(500).send('Error fetching file');
  r.body.pipe(res);
});

// --- Placeholder helpers ---
function getGoogleOAuthClient() {
  const store = readStore();
  if (!store.access_token) throw new Error('No access token stored');
  const oAuth2Client = new google.auth.OAuth2(CLIENT_ID, CLIENT_SECRET, REDIRECT_URI);
  oAuth2Client.setCredentials({ access_token: store.access_token });
  return oAuth2Client;
}

async function getOneDriveAccessToken() {
  // implement your refresh flow and return valid access token
  throw new Error('Not implemented');
}

async function getDropboxAccessToken() {
  // implement your refresh flow and return valid access token
  throw new Error('Not implemented');
}

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log(`Visit http://localhost:${PORT}/auth to authenticate and store refresh token (demo).`);
});

module.exports = app;
