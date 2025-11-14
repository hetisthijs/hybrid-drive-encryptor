// Core encryption + chunking + manifest creation
// Exposes encryptAndUploadFile(file, passphrase, chunkUploadCallback, providedChunkSize)

const b64 = {
    enc: (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))),
    dec: (str) => Uint8Array.from(atob(str), c => c.charCodeAt(0)),
  }
  
  async function derivePassKey(passphrase, salt, iterations = 310000) {
    const enc = new TextEncoder();
    const baseKey = await crypto.subtle.importKey('raw', enc.encode(passphrase), { name: 'PBKDF2' }, false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, baseKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt', 'wrapKey', 'unwrapKey']);
  }
  
  async function generateFileKey() {
    return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  }
  
  async function wrapFileKey(passKey, fileKey) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const wrapped = await crypto.subtle.wrapKey('raw', fileKey, passKey, { name: 'AES-GCM', iv });
    const out = new Uint8Array(iv.byteLength + wrapped.byteLength);
    out.set(iv, 0);
    out.set(new Uint8Array(wrapped), iv.byteLength);
    return out;
  }
  
  async function encryptChunk(fileKey, chunk) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, fileKey, chunk);
    const out = new Uint8Array(iv.byteLength + cipher.byteLength);
    out.set(iv, 0);
    out.set(new Uint8Array(cipher), iv.byteLength);
    return out;
  }
  
  async function* readChunks(file, chunkSize) {
    let offset = 0;
    while (offset < file.size) {
      const buf = await file.slice(offset, offset + chunkSize).arrayBuffer();
      yield new Uint8Array(buf);
      offset += chunkSize;
    }
  }
  
  export async function encryptAndUploadFile(file, passphrase, chunkUpload, chunkSize = 16 * 1024 * 1024) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iterations = 310000;
    const passKey = await derivePassKey(passphrase, salt, iterations);
    const fileKey = await generateFileKey();
    const wrapped = await wrapFileKey(passKey, fileKey);
  
    let index = 0;
    for await (const chunk of readChunks(file, chunkSize)) {
      const encrypted = await encryptChunk(fileKey, chunk);
      await chunkUpload(index, encrypted);
      index++;
    }
  
    const manifest = {
      version: 1,
      alg: 'AES-GCM',
      kdf: 'PBKDF2',
      kdfHash: 'SHA-256',
      iterations,
      salt: b64.enc(salt.buffer),
      chunkSize,
      totalChunks: index,
      wrappedFileKey: b64.enc(wrapped),
      ivMode: 'prefixed'
    };
  
    return manifest;
  }
  
  // download + decrypt omitted for brevity; can be added similarly
  
  export function downloadAndDecryptFile() {
    throw new Error('Not implemented in this minimal demo');
  }
  
  export function getDefaultChunkSize() { return 16 * 1024 * 1024 }