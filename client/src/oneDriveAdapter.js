// OneDrive adapter stub: implement similar resumable session creation on server and return uploadUrl
export function makeOneDriveAdapter(serverBase) {
    let uploadUrl = null;
    let chunkSize = null;
    let totalSize = null;
    return {
      async initUpload(name, { name: fileName, size, mime }) {
        // call server endpoint to create OneDrive session (server must have refresh token for MS Graph)
        const r = await fetch(serverBase + '/create-onedrive-session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: fileName, size }) });
        const j = await r.json();
        uploadUrl = j.uploadUrl;
        totalSize = size;
      },
      setChunkSize(sz) { chunkSize = sz },
      async uploadChunk(index, uint8arr) {
        if (!uploadUrl) throw new Error('initUpload first');
        if (!chunkSize) chunkSize = uint8arr.length;
        const start = index * chunkSize;
        const end = start + uint8arr.length - 1;
        const r = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Range': `bytes ${start}-${end}/${totalSize}` }, body: uint8arr });
        if (!r.ok) throw new Error('OneDrive upload error');
      },
      async downloadChunk(index) { throw new Error('Not implemented') },
      getChunkSize() { return chunkSize || 16 * 1024 * 1024 }
    }
  }