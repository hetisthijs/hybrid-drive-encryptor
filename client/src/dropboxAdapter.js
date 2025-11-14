// Dropbox adapter stub using upload_session/start, append_v2, finish
export function makeDropboxAdapter(serverBase) {
    // For Dropbox you typically use the Dropbox API; server should create access token (refreshable)
    let sessionId = null;
    let chunkSize = null;
    let totalSize = null;
  
    return {
      async initUpload(name, { name: fileName, size }) {
        const r = await fetch(serverBase + '/create-dropbox-session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: fileName, size }) });
        const j = await r.json();
        sessionId = j.sessionId;
        totalSize = size;
      },
      setChunkSize(sz) { chunkSize = sz },
      async uploadChunk(index, uint8arr) {
        if (!sessionId) throw new Error('initUpload first');
        if (!chunkSize) chunkSize = uint8arr.length;
        // For demo simplicity, delegate to server to append chunk (server will call Dropbox append endpoints)
        const r = await fetch('/server/proxy-dropbox-append', { method: 'POST', body: uint8arr });
        if (!r.ok) throw new Error('Dropbox append failed');
      },
      async downloadChunk(index) { throw new Error('Not implemented') },
      getChunkSize() { return chunkSize || 16 * 1024 * 1024 }
    }
  }