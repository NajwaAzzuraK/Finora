import { useEffect, useMemo, useState } from 'react'
import { MARKET_API } from './marketApi'
import {
  createBackupPayload,
  decryptBackup,
  encryptBackup,
  encryptedBackupSupported,
  restoreBackupPayload,
  summarizeBackup,
  validateBackupPayload,
  type ValidatedBackup
} from './dataBackup'

const money = (n: number) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n)
function downloadFile(content: string, filename: string, type: string) {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url; anchor.download = filename; anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function timestamp() { return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) }

export default function SecurityBackupPanel() {
  const [passphrase, setPassphrase] = useState('')
  const [confirmPassphrase, setConfirmPassphrase] = useState('')
  const [restorePassphrase, setRestorePassphrase] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [encryptedFileText, setEncryptedFileText] = useState('')
  const [encryptedSelected, setEncryptedSelected] = useState(false)
  const [pending, setPending] = useState<ValidatedBackup | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [cloudEnabled, setCloudEnabled] = useState(false)
  const [cloudMeta, setCloudMeta] = useState<{hasBackup:boolean;updatedAt:string|null;sizeBytes:number}>({hasBackup:false,updatedAt:null,sizeBytes:0})
  const [cloudBusy, setCloudBusy] = useState(false)
  const [cloudError, setCloudError] = useState('')
  const supported = encryptedBackupSupported()
  const api = `${MARKET_API}/api`

  async function refreshCloudMeta() {
    const response = await fetch(`${api}/cloud-backup/meta`, { credentials: 'include', cache: 'no-store' })
    if (!response.ok) throw new Error(response.status === 401 ? 'Your private session expired. Sign in again.' : 'Could not read private cloud-backup status.')
    const data = await response.json() as {hasBackup:boolean;updatedAt:string|null;sizeBytes:number}
    setCloudMeta(data)
  }

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const response = await fetch(`${api}/auth/status`, { cache: 'no-store' })
        if (!response.ok) throw new Error('Account service unavailable.')
        const status = await response.json() as {authEnabled?:boolean;cloudBackupEnabled?:boolean}
        if (!active) return
        setCloudEnabled(Boolean(status.cloudBackupEnabled))
        if (status.cloudBackupEnabled) await refreshCloudMeta()
      } catch (e) { if (active) setCloudError(e instanceof Error ? e.message : 'Cloud backup status unavailable.') }
    })()
    return () => { active = false }
  }, [refresh])

  async function uploadEncryptedCloud() {
    setCloudError(''); setError(''); setNotice('')
    if (!supported) { setCloudError('Encrypted cloud backup requires HTTPS.'); return }
    if (passphrase.length < 12 || passphrase !== confirmPassphrase) { setCloudError('Enter matching backup passphrases of at least 12 characters in the Encrypted Backup section above.'); return }
    if (!window.confirm('Upload a new encrypted backup to your private account? This replaces the previous cloud backup.')) return
    setCloudBusy(true)
    try {
      const payload = createBackupPayload()
      const encrypted = await encryptBackup(payload, passphrase)
      const response = await fetch(`${api}/cloud-backup`, { method: 'PUT', credentials: 'include', headers: {'Content-Type':'application/json'}, body: JSON.stringify({backup: JSON.parse(encrypted)}) })
      const data = await response.json().catch(() => ({})) as {detail?:string;updatedAt?:string;sizeBytes?:number}
      if (!response.ok) throw new Error(data.detail ?? 'Could not upload encrypted cloud backup.')
      setPassphrase(''); setConfirmPassphrase('')
      setNotice('Encrypted backup uploaded. The server stores ciphertext only; keep a separate offline copy too.')
      await refreshCloudMeta()
    } catch (e) { setCloudError(e instanceof Error ? e.message : 'Cloud backup upload failed.') }
    finally { setCloudBusy(false) }
  }

  async function downloadEncryptedCloud() {
    setCloudError(''); setError(''); setNotice(''); setCloudBusy(true)
    try {
      const response = await fetch(`${api}/cloud-backup/download`, { credentials: 'include', cache: 'no-store' })
      const data = await response.json().catch(() => ({})) as {detail?:string;backup?:Record<string,unknown>;updatedAt?:string}
      if (!response.ok || !data.backup) throw new Error(data.detail ?? 'No encrypted cloud backup is available.')
      const text = JSON.stringify(data.backup, null, 2)
      if (new Blob([text]).size > 16 * 1024 * 1024) throw new Error('Cloud backup exceeds the supported 16 MB file limit.')
      setSelectedFile(null); setPending(null); setEncryptedFileText(text); setEncryptedSelected(true); setRestorePassphrase('')
      setNotice(`Encrypted cloud backup loaded from ${data.updatedAt ? new Date(data.updatedAt).toLocaleString('id-ID') : 'your private account'}. Enter its backup passphrase in Restore a backup, then decrypt and validate.`)
    } catch (e) { setCloudError(e instanceof Error ? e.message : 'Cloud backup download failed.') }
    finally { setCloudBusy(false) }
  }
  const summary = useMemo(() => {
    try { return summarizeBackup(createBackupPayload().data) }
    catch { return null }
  }, [refresh])

  async function exportEncrypted() {
    setError(''); setNotice('')
    if (passphrase.length < 12) { setError('Use a passphrase with at least 12 characters.'); return }
    if (passphrase !== confirmPassphrase) { setError('Passphrases do not match.'); return }
    setBusy(true)
    try {
      const payload = createBackupPayload()
      const encrypted = await encryptBackup(payload, passphrase)
      downloadFile(encrypted, `finora-encrypted-backup-${timestamp()}.finora.json`, 'application/json')
      setNotice('Encrypted backup created. Keep the file and passphrase in separate safe places.')
      setPassphrase(''); setConfirmPassphrase('')
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not create encrypted backup.') }
    finally { setBusy(false) }
  }
  function exportPlain() {
    setError(''); setNotice('')
    if (!window.confirm('This JSON backup is NOT encrypted. Anyone who obtains the file may read your personal financial records. Continue?')) return
    try {
      const payload = createBackupPayload()
      downloadFile(JSON.stringify(payload, null, 2), `finora-unencrypted-backup-${timestamp()}.json`, 'application/json')
      setNotice('Unencrypted JSON backup downloaded. Store it in a protected location.')
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not create JSON backup.') }
  }
  async function chooseFile(file: File | null) {
    setError(''); setNotice(''); setPending(null); setSelectedFile(file); setEncryptedFileText(''); setEncryptedSelected(false); setRestorePassphrase('')
    if (!file) return
    if (file.size > 16 * 1024 * 1024) { setError('Selected file is too large (maximum 16 MB).'); setSelectedFile(null); return }
    try {
      const text = await file.text()
      const raw = JSON.parse(text) as Record<string, unknown>
      if (raw?.format === 'finora-encrypted-backup') {
        setEncryptedSelected(true); setEncryptedFileText(text); setNotice('Encrypted backup detected. Enter the passphrase used when exporting it.')
      } else {
        const parsed = validateBackupPayload(raw)
        setPending(parsed); setNotice('Backup validated. Review the record counts before restoring.')
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not read the selected backup.') }
  }
  async function unlockBackup() {
    if (!encryptedFileText || !restorePassphrase) { setError('Enter the backup passphrase.'); return }
    setBusy(true); setError(''); setNotice('')
    try {
      const parsed = await decryptBackup(encryptedFileText, restorePassphrase)
      setPending(parsed); setRestorePassphrase(''); setNotice('Encrypted backup decrypted and validated. Review the record counts before restoring.')
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not decrypt backup.') }
    finally { setBusy(false) }
  }
  function restore() {
    if (!pending || busy) return
    const counts = summarizeBackup(pending.data)
    const description = `${counts.transactions} transactions, ${counts.holdings} holdings, ${counts.dividendReceipts} dividend receipts, ${counts.wealthAssets} assets, ${counts.wealthLiabilities} liabilities and ${counts.wealthSnapshots} snapshots`
    if (!window.confirm(`Replace all Finora browser-local records with this backup (${description})? This cannot be undone unless you have another backup. Google Sheets and .env.local credentials are not affected.`)) return
    setBusy(true); setError(''); setNotice('')
    try {
      restoreBackupPayload(pending)
      setNotice('Restore completed. Local Finora records have been replaced and the Personal Local view has been refreshed.')
      setPending(null); setSelectedFile(null); setEncryptedFileText(''); setEncryptedSelected(false); setRefresh(x => x + 1)
    } catch (e) { setError(e instanceof Error ? e.message : 'Restore failed.') }
    finally { setBusy(false) }
  }
  const counts = pending ? summarizeBackup(pending.data) : null
  return <div className="analytics-page security-page">
    <section className="card analytics-intro">
      <div className="eyebrow">PRIVACY · BACKUP · RECOVERY</div>
      <h1>Security & Backups</h1>
      <p className="muted">Create an encrypted copy of your Finora browser records and restore a validated backup when needed.</p>
      <div className="security-status"><span className="security-status-dot"/><div><strong>Local browser storage</strong><small>Finora data stays in this browser profile unless you export or restore it.</small></div></div>
      <p className="analytics-footnote">Important: localStorage is not encrypted at rest. The encrypted backup protects the exported file only; it does not encrypt data currently stored by the browser.</p>
    </section>

    {error && <p className="warning" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}

    <section className="security-grid">
      <div className="card security-card">
        <div className="security-card-icon"><span>↗</span></div>
        <div className="eyebrow">RECOMMENDED</div>
        <h2>Encrypted backup</h2>
        <p className="muted">Encrypt a complete local-data backup with AES-256-GCM. A passphrase is required to restore it.</p>
        {!supported && <p className="warning">Web Crypto is unavailable. Open Finora through localhost or HTTPS to create encrypted backups.</p>}
        <label>Backup passphrase<input type="password" autoComplete="new-password" minLength={12} value={passphrase} onChange={e => setPassphrase(e.target.value)} placeholder="At least 12 characters"/></label>
        <label>Confirm passphrase<input type="password" autoComplete="new-password" minLength={12} value={confirmPassphrase} onChange={e => setConfirmPassphrase(e.target.value)} placeholder="Repeat your passphrase"/></label>
        <button className="primary" disabled={!supported || busy || passphrase.length < 12 || passphrase !== confirmPassphrase} onClick={() => void exportEncrypted()}>{busy ? 'Working…' : 'Create encrypted backup'}</button>
        <small className="muted">AES-256-GCM · PBKDF2-SHA-256 · 310,000 iterations</small>
      </div>
      <div className="card security-card">
        <div className="security-card-icon secondary-icon"><span>⇩</span></div>
        <div className="eyebrow">RECOVERY</div>
        <h2>Restore a backup</h2>
        <p className="muted">Choose a Finora JSON backup. It will be validated before any browser data is changed.</p>
        <label className="file-picker">Choose backup file<input type="file" accept=".json,application/json" disabled={busy} onChange={e => { const file = e.target.files?.[0] ?? null; e.target.value = ''; void chooseFile(file) }}/></label>
        {encryptedSelected && <><label>Backup passphrase<input type="password" autoComplete="current-password" value={restorePassphrase} onChange={e => setRestorePassphrase(e.target.value)} placeholder="Enter backup passphrase"/></label><button className="secondary" disabled={busy || !restorePassphrase} onClick={() => void unlockBackup()}>{busy ? 'Decrypting…' : 'Decrypt & validate'}</button></>}
        {counts && <div className="backup-preview"><strong>Backup preview</strong><small>Created: {new Date(pending!.createdAt).toLocaleString('id-ID')} · App version {pending!.appVersion}</small><div className="backup-counts">{[['Transactions', counts.transactions], ['Stock holdings', counts.holdings], ['Dividend receipts', counts.dividendReceipts], ['Wealth assets', counts.wealthAssets], ['Liabilities', counts.wealthLiabilities], ['Wealth snapshots', counts.wealthSnapshots]].map(([label, value]) => <div key={String(label)}><span>{label}</span><strong>{value}</strong></div>)}</div><button className="primary" disabled={busy} onClick={restore}>Restore all local records</button><small className="muted">Restoring replaces all four Finora local data groups.</small></div>}
        <button className="text-button" disabled={!selectedFile || busy} onClick={() => { setSelectedFile(null); setPending(null); setEncryptedFileText(''); setEncryptedSelected(false); setNotice('Selected backup cleared.'); setError('') }}>Clear selected backup</button>
      </div>
    </section>

    {cloudEnabled && <section className="card cloud-backup-card">
      <div className="section-head"><div><div className="eyebrow">PRIVATE CLOUD · END-TO-END ENCRYPTED FILE</div><h2>Private cloud backup</h2><p className="muted">Upload or retrieve your encrypted Finora backup across devices. This is manual backup transfer, not live data sync.</p></div><span className="cloud-lock-label">AES-256-GCM</span></div>
      {cloudError && <p className="warning" role="alert">{cloudError}</p>}
      <div className="cloud-backup-status"><div><strong>{cloudMeta.hasBackup ? 'Encrypted backup available' : 'No cloud backup yet'}</strong><small>{cloudMeta.hasBackup ? `Last upload: ${cloudMeta.updatedAt ? new Date(cloudMeta.updatedAt).toLocaleString('id-ID') : 'Unknown'} · ${(cloudMeta.sizeBytes/1024).toFixed(1)} KB` : 'Create a local encrypted backup first, then upload it here.'}</small></div><button className="secondary" disabled={cloudBusy} onClick={() => void refreshCloudMeta().catch(e => setCloudError(e instanceof Error ? e.message : 'Refresh failed.'))}>Refresh</button></div>
      <div className="actions cloud-backup-actions"><button className="primary" disabled={cloudBusy || !supported || passphrase.length < 12 || passphrase !== confirmPassphrase} onClick={() => void uploadEncryptedCloud()}>{cloudBusy ? 'Working…' : 'Encrypt & upload current data'}</button><button className="secondary" disabled={cloudBusy || !cloudMeta.hasBackup} onClick={() => void downloadEncryptedCloud()}>Load latest cloud backup</button></div>
      <p className="analytics-footnote">The server stores only the encrypted backup envelope and cannot decrypt it without your passphrase. Upload replaces the previous cloud copy. Downloading only loads it into the restore panel; you must decrypt, validate and confirm restore. Keep a separate offline backup. Changes are not synchronized automatically between devices.</p>
    </section>}

    <section className="card">
      <div className="section-head"><div><div className="eyebrow">BACKUP INVENTORY</div><h2>Local records included</h2><p className="muted">Counts are read from the four Finora-owned localStorage records.</p></div><button className="secondary" onClick={() => setRefresh(x => x + 1)}>Refresh counts</button></div>
      {summary ? <div className="backup-counts inventory-counts">{[['Personal transactions', summary.transactions], ['Stock holdings', summary.holdings], ['Dividend receipts', summary.dividendReceipts], ['Wealth assets', summary.wealthAssets], ['Liabilities', summary.wealthLiabilities], ['Net-worth snapshots', summary.wealthSnapshots]].map(([label, value]) => <div key={String(label)}><span>{label}</span><strong>{value}</strong></div>)}</div> : <p className="warning">One or more local records could not be validated. Create a backup only after resolving the data issue; a malformed record is never silently skipped.</p>}
      <div className="actions security-export-actions"><button className="secondary" disabled={!summary || busy} onClick={exportPlain}>Export unencrypted JSON</button><small className="muted">Use only when a compatible plain-text copy is specifically needed.</small></div>
    </section>

    <section className="card security-notes">
      <h2>What is and isn't included?</h2>
      <ul>
        <li><strong>Included:</strong> Personal Local transactions, stock holdings, dividend receipts, and Wealth Management records and snapshots.</li>
        <li><strong>Not included:</strong> Google Sheets contents (already stored in your Google account), market-price caches, temporary planner/simulation inputs, browser settings, and credentials in <code>.env.local</code>.</li>
        <li><strong>Not automatic:</strong> backups are created only when you press the export button. Store the backup file separately from your laptop. On Render Free and Vercel, cloud backup is disabled because server files are not durable. Download and restore encrypted files manually.</li>
        <li><strong>Passphrase:</strong> Finora does not store or recover it. If you lose it, the encrypted backup cannot be decrypted.</li>
        <li><strong>Older Wealth-only backup:</strong> restore that single-module file from the Wealth Management menu. Security & Backups accepts complete Finora backups only.</li>
      </ul>
      <div className="security-warning"><strong>Device security still matters.</strong> Use a Windows account password, lock your device when away, keep browser access private, and never share your backup passphrase. Active browser-local records remain unencrypted at rest. Online sign-in protects access to the app and cloud-backup API, but it does not encrypt the browser profile or provide live device synchronization.</div>
    </section>
    <footer>Finora V6.0 · Security & Backups · Encrypted private backup</footer>
  </div>
}
