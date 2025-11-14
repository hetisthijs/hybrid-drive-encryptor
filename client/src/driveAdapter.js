export function makeServerDriveAdapter(serverBase) {
    let uploadUrl = null;
    let totalSize = null;
    let chunkSize = null;
    let fileId = null;
  
    return {
      async initUpload(name, { name: fileName, size, mime }) {
        const r = await fetch(serverBase + '/create-drive-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: fileName || name, size, mime })
        });
        const j = await r.json();
        if (!j.uploadUrl) throw new Error('no uploadUrl from server');
        uploadUrl = j.uploadUrl;
        totalSize = size;
      },
      setChunkSize(sz) { chunkSize = sz },
      async uploadChunk(index, uint8arr) {
        if (!uploadUrl) throw new Error('initUpload first');
        if (!chunkSize) chunkSize = uint8arr.length;
        const start = index * chunkSize;
        const end = start + uint8arr.length - 1;
        const headers = {
          'Content-Length': `${uint8arr.length}`,
          'Content-Range': `bytes ${start}-${end}/${totalSize}`
        };
        const r = await fetch(uploadUrl, { method: 'PUT', headers, body: uint8arr });
        if (r.status === 308) return; // resume
        if (!r.ok) {
          const txt = await r.text();
          throw new Error('Drive upload error: ' + r.status + ' ' + txt);
        }
        return;
      },
      // For downloads: use Drive files.get?alt=media with range headers - requires file id
      // In this demo we assume server stores last upload and you can fetch the file via server proxy or share link
      async downloadChunk(index) {
        throw new Error('Download via Drive not implemented in demo adapter. Implement server proxy to fetch ranges from Drive.')
      },
      getChunkSize() { return chunkSize || 16 * 1024 * 1024 }
    }
  }