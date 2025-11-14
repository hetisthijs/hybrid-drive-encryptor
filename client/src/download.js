import streamSaver from 'streamsaver';

const b64 = {
  enc: (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))),
  dec: (str) => Uint8Array.from(atob(str), c => c.charCodeAt(0)),
}

export async function unwrapFileKey(passphrase, manifest) {
  const salt = b64.dec(manifest.salt);
  const iterations = manifest.iterations;
  // derive passKey
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(passphrase), { name: 'PBKDF2' }, false, ['deriveKey']);
  const passKey = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, baseKey, { name: 'AES-GCM', length: 256 }, false, ['decrypt', 'unwrapKey']);

  const wrapped = b64.dec(manifest.wrappedFileKey);
  const iv = wrapped.slice(0, 12);
  const wrappedKey = wrapped.slice(12);
  // unwrap
  const fileKey = await crypto.subtle.unwrapKey('raw', wrappedKey, passKey, { name: 'AES-GCM', iv }, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
  return fileKey;
}

export async function streamDownloadAndDecrypt(manifest, fileName, fileSize, fetchChunkFn, passphrase, options = {}) {
  // fetchChunkFn(index) should return Uint8Array (IV + ciphertext) for chunk index
  const fileKey = await unwrapFileKey(passphrase, manifest);
  const chunkSize = manifest.chunkSize;
  const totalChunks = manifest.totalChunks;

  const fileStream = streamSaver.createWriteStream(fileName, { size: fileSize });
  const writer = fileStream.getWriter();

  for (let i = 0; i < totalChunks; i++) {
    const encChunk = await fetchChunkFn(i);
    const iv = encChunk.slice(0, 12);
    const cipher = encChunk.slice(12);
    const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, fileKey, cipher);
    const plain = new Uint8Array(plainBuf);
    await writer.write(plain);
    if (options.onProgress) options.onProgress(i + 1, totalChunks);
    // allow cancellation
    if (options.signal && options.signal.aborted) {
      await writer.close();
      throw new Error('Download aborted');
    }
  }

  await writer.close();
}