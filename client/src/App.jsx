import React, { useState, useRef, useEffect } from 'react'
import { encryptAndUploadFile, getDefaultChunkSize } from './encrypt'
import { makeServerDriveAdapter } from './driveAdapter'
import { streamDownloadAndDecrypt } from './download'

export default function App() {
  const [status, setStatus] = useState('idle')
  const [progress, setProgress] = useState(0)
  const [manifest, setManifest] = useState(null)
  const [isUploading, setIsUploading] = useState(false)
  const [isPaused, setIsPaused] = useState(false)
  const fileRef = useRef()
  const passRef = useRef()
  const abortControllerRef = useRef(null)

  const serverBase = 'http://localhost:4000'
  const adapter = makeServerDriveAdapter(serverBase)

  useEffect(() => {
    return () => {
      // cleanup
      if (abortControllerRef.current) abortControllerRef.current.abort()
    }
  }, [])

  async function handleSignIn() {
    window.open(`${serverBase}/auth`, '_blank')
    alert('Complete consent in the popped window. Then continue in the app.')
  }

  async function handleUpload() {
    const file = fileRef.current.files[0]
    const pass = passRef.current.value
    if (!file || !pass) return alert('select file and enter passphrase')

    setIsUploading(true)
    setStatus('encrypting')
    setProgress(0)

    try {
      // adapter will be used inside chunkUpload
      let first = true
      let manifested = null
      const CHUNK = getDefaultChunkSize()

      await encryptAndUploadFile(file, pass, async (index, uint8) => {
        if (isPaused) {
          // simple pause: wait until unpaused
          await new Promise(resolve => {
            const id = setInterval(() => {
              if (!isPaused) { clearInterval(id); resolve() }
            }, 250)
          })
        }

        if (first) {
          await adapter.initUpload(file.name, { name: file.name, size: file.size, mime: file.type })
          first = false
        }

        // ensure adapter knows chunk size
        adapter.setChunkSize(CHUNK)
        await adapter.uploadChunk(index, uint8)
        const pct = Math.min(100, ((index + 1) / Math.ceil(file.size / CHUNK)) * 100)
        setProgress(pct)
      }, getDefaultChunkSize()).then(m => {
        manifested = m
      })

      setManifest(manifested)
      setStatus('done')
    } catch (err) {
      console.error(err)
      setStatus('error')
      alert('Upload failed: ' + err.message)
    } finally {
      setIsUploading(false)
    }
  }

  function togglePause() {
    setIsPaused(p => !p)
  }

  async function handleDownload() {
    if (!manifest) return alert('No manifest available')
    const pass = passRef.current.value
    if (!pass) return alert('Enter passphrase to decrypt')

    // fetch chunk function via adapter: downloadChunk(index)
    const fileSize = (manifest.chunkSize * (manifest.totalChunks - 1)) + 0 // unknown last chunk size; adapter should provide sizes

    abortControllerRef.current = new AbortController()

    try {
      await streamDownloadAndDecrypt(manifest, 'downloaded-' + Date.now() + '.bin', fileSize, async (index) => {
        return await adapter.downloadChunk(index)
      }, pass, { onProgress: (done, total) => setProgress((done/total)*100), signal: abortControllerRef.current.signal })
      alert('Download complete')
    } catch (err) {
      console.error(err)
      alert('Download failed: ' + err.message)
    }
  }

  return (
    <div style={{ padding: 20 }}>
      <h2>Hybrid Drive Encryptor (Demo)</h2>
      <button onClick={handleSignIn}>Sign in with Google (server)</button>
      <div style={{ marginTop: 12 }}>
        <input ref={fileRef} type="file" />
      </div>
      <div style={{ marginTop: 12 }}>
        <input ref={passRef} placeholder="Passphrase" />
      </div>
      <div style={{ marginTop: 12 }}>
        <button onClick={handleUpload} disabled={isUploading}>Encrypt & Upload</button>
        <button onClick={togglePause} disabled={!isUploading}>{isPaused ? 'Resume' : 'Pause'}</button>
        <button onClick={handleDownload}>Download & Decrypt</button>
      </div>

      <div style={{ marginTop: 20 }}>
        <div>Status: {status}</div>
        <div>Progress: {progress.toFixed(2)}%</div>
        <pre>{manifest ? JSON.stringify(manifest, null, 2) : 'no manifest yet'}</pre>
      </div>
    </div>
  )
}