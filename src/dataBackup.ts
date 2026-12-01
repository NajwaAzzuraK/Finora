import { DIVIDEND_KEY, validateReceipts } from './dividendTracker'
import { PORTFOLIO_KEY, validatePortfolio } from './portfolio'

export const PERSONAL_KEY = 'finora.personal.transactions.v1'
export const WEALTH_KEY = 'finora.private.wealth.v1'
export const BACKUP_KEYS = [PERSONAL_KEY, PORTFOLIO_KEY, DIVIDEND_KEY, WEALTH_KEY] as const
const FORMAT = 'finora-local-backup'
const ENCRYPTED_FORMAT = 'finora-encrypted-backup'
const BACKUP_VERSION = 1
const PBKDF2_ITERATIONS = 310000
const MAX_BACKUP_BYTES = 10 * 1024 * 1024

type PersonalTransaction = { id: string; date: string; name: string; category: string; amount: number; kind: 'Income' | 'Expense' }
type WealthItem = { id: string; name: string; category: string; amount: number; updatedAt: string }
type WealthSnapshot = { month: string; assets: number; liabilities: number; netWorth: number; savedAt: string }
type WealthState = { version: 1; assets: WealthItem[]; liabilities: WealthItem[]; snapshots: WealthSnapshot[] }
export type BackupData = { [PERSONAL_KEY]: PersonalTransaction[]; [PORTFOLIO_KEY]: ReturnType<typeof validatePortfolio>; [DIVIDEND_KEY]: ReturnType<typeof validateReceipts>; [WEALTH_KEY]: WealthState }
export type ValidatedBackup = { format: typeof FORMAT; version: 1; app: 'Finora'; appVersion: string; createdAt: string; data: BackupData }
export type BackupSummary = { transactions: number; holdings: number; dividendReceipts: number; wealthAssets: number; wealthLiabilities: number; wealthSnapshots: number }

const incomeCategories = ['Salary', 'Freelance', 'Allowance', 'Other income']
const expenseCategories = ['Food', 'Housing', 'Transport', 'Education', 'Lifestyle', 'Health', 'Bills', 'Other expense']
const assetCategories = ['Cash', 'Savings', 'Investment', 'Property', 'Vehicle', 'Other asset']
const liabilityCategories = ['Mortgage', 'Vehicle loan', 'Credit card', 'Personal loan', 'Other liability']

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const d = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value
}
function validMonth(value: unknown): value is string { return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) }
function validatePersonal(raw: unknown): PersonalTransaction[] {
  if (!Array.isArray(raw) || raw.length > 50000) throw new Error('Personal Local data is invalid or exceeds 50,000 transactions.')
  const rows = raw.map((item) => {
    if (!item || typeof item !== 'object') throw new Error('A Personal Local transaction is invalid.')
    const x = item as PersonalTransaction
    const allowed = x.kind === 'Income' ? incomeCategories : x.kind === 'Expense' ? expenseCategories : []
    if (typeof x.id !== 'string' || !x.id || x.id.length > 200 || !validDate(x.date) || typeof x.name !== 'string' || !x.name.trim() || x.name.length > 120 || !allowed.includes(x.category) || !Number.isSafeInteger(x.amount) || x.amount <= 0) throw new Error('A Personal Local transaction contains invalid fields.')
    return { id: x.id, date: x.date, name: x.name, category: x.category, amount: x.amount, kind: x.kind }
  })
  if (new Set(rows.map(x => x.id)).size !== rows.length) throw new Error('Duplicate Personal Local transaction IDs.')
  return rows
}
function validateWealthItem(raw: unknown, categories: string[]): WealthItem {
  if (!raw || typeof raw !== 'object') throw new Error('A wealth record is invalid.')
  const x = raw as WealthItem
  if (typeof x.id !== 'string' || !x.id || x.id.length > 200 || typeof x.name !== 'string' || !x.name.trim() || x.name.length > 100 || !categories.includes(x.category) || !Number.isSafeInteger(x.amount) || x.amount <= 0 || !validDate(x.updatedAt)) throw new Error('A wealth record contains invalid fields.')
  return { id: x.id, name: x.name.trim(), category: x.category, amount: x.amount, updatedAt: x.updatedAt }
}
function validateWealth(raw: unknown): WealthState {
  if (!raw || typeof raw !== 'object') throw new Error('Wealth Management data is invalid.')
  const x = raw as WealthState
  if (x.version !== 1 || !Array.isArray(x.assets) || !Array.isArray(x.liabilities) || !Array.isArray(x.snapshots) || x.assets.length + x.liabilities.length > 200 || x.snapshots.length > 120) throw new Error('Wealth Management data has an unsupported version or exceeds its limits.')
  const assets = x.assets.map(v => validateWealthItem(v, assetCategories))
  const liabilities = x.liabilities.map(v => validateWealthItem(v, liabilityCategories))
  const ids = [...assets, ...liabilities].map(v => v.id)
  if (new Set(ids).size !== ids.length) throw new Error('Duplicate Wealth Management record IDs.')
  const snapshots = x.snapshots.map(s => {
    if (!s || !validMonth(s.month) || !Number.isSafeInteger(s.assets) || s.assets < 0 || !Number.isSafeInteger(s.liabilities) || s.liabilities < 0 || !Number.isSafeInteger(s.netWorth) || s.netWorth !== s.assets - s.liabilities || !validDate(s.savedAt)) throw new Error('A Wealth Management monthly snapshot is invalid.')
    return { month: s.month, assets: s.assets, liabilities: s.liabilities, netWorth: s.netWorth, savedAt: s.savedAt }
  }).sort((a, b) => a.month.localeCompare(b.month))
  if (new Set(snapshots.map(s => s.month)).size !== snapshots.length) throw new Error('Duplicate Wealth Management snapshot months.')
  return { version: 1, assets, liabilities, snapshots }
}

export function summarizeBackup(data: BackupData): BackupSummary {
  return { transactions: data[PERSONAL_KEY].length, holdings: data[PORTFOLIO_KEY].length, dividendReceipts: data[DIVIDEND_KEY].length, wealthAssets: data[WEALTH_KEY].assets.length, wealthLiabilities: data[WEALTH_KEY].liabilities.length, wealthSnapshots: data[WEALTH_KEY].snapshots.length }
}

export function createBackupPayload(): ValidatedBackup {
  const storage = window.localStorage
  const read = (key: string, fallback: unknown) => {
    const raw = storage.getItem(key)
    return raw === null ? fallback : JSON.parse(raw) as unknown
  }
  const data: BackupData = {
    [PERSONAL_KEY]: validatePersonal(read(PERSONAL_KEY, [])),
    [PORTFOLIO_KEY]: validatePortfolio(read(PORTFOLIO_KEY, [])),
    [DIVIDEND_KEY]: validateReceipts(read(DIVIDEND_KEY, [])),
    [WEALTH_KEY]: validateWealth(read(WEALTH_KEY, { version: 1, assets: [], liabilities: [], snapshots: [] }))
  }
  const payload: ValidatedBackup = { format: FORMAT, version: BACKUP_VERSION, app: 'Finora', appVersion: '6.0', createdAt: new Date().toISOString(), data }
  if (new TextEncoder().encode(JSON.stringify(payload)).byteLength > MAX_BACKUP_BYTES) throw new Error('Backup exceeds the 10 MB safety limit.')
  return payload
}

export function validateBackupPayload(raw: unknown): ValidatedBackup {
  if (!raw || typeof raw !== 'object') throw new Error('The selected file is not a valid Finora backup.')
  const x = raw as Partial<ValidatedBackup>
  if (x.format !== FORMAT || x.version !== BACKUP_VERSION || x.app !== 'Finora' || typeof x.createdAt !== 'string' || !Number.isFinite(Date.parse(x.createdAt)) || !x.data || typeof x.data !== 'object') throw new Error('Unsupported backup format or version.')
  const keys = Object.keys(x.data)
  if (keys.length !== BACKUP_KEYS.length || BACKUP_KEYS.some(key => !Object.prototype.hasOwnProperty.call(x.data, key))) throw new Error('The backup is incomplete or contains unsupported data keys.')
  const source = x.data as Record<string, unknown>
  const data: BackupData = {
    [PERSONAL_KEY]: validatePersonal(source[PERSONAL_KEY]),
    [PORTFOLIO_KEY]: validatePortfolio(source[PORTFOLIO_KEY]),
    [DIVIDEND_KEY]: validateReceipts(source[DIVIDEND_KEY]),
    [WEALTH_KEY]: validateWealth(source[WEALTH_KEY])
  }
  return { format: FORMAT, version: BACKUP_VERSION, app: 'Finora', appVersion: typeof x.appVersion === 'string' ? x.appVersion.slice(0, 30) : 'unknown', createdAt: x.createdAt, data }
}

export function restoreBackupPayload(payload: ValidatedBackup): void {
  const validated = validateBackupPayload(payload)
  const storage = window.localStorage
  const next: Record<string, string> = Object.fromEntries(BACKUP_KEYS.map(key => [key, JSON.stringify(validated.data[key])]))
  const size = Object.values(next).reduce((sum, value) => sum + new Blob([value]).size, 0)
  if (size > 4 * 1024 * 1024) throw new Error('Restored data exceeds the 4 MB browser-storage safety limit. Export or remove older records before restoring.')
  const previous = new Map<string, string | null>(BACKUP_KEYS.map(key => [key, storage.getItem(key)]))
  const written: string[] = []
  try {
    for (const key of BACKUP_KEYS) { storage.setItem(key, next[key]); written.push(key) }
  } catch (error) {
    let rollbackFailed = false
    for (const key of written.reverse()) {
      try { const old = previous.get(key); if (old === null || old === undefined) storage.removeItem(key); else storage.setItem(key, old) }
      catch { rollbackFailed = true }
    }
    throw new Error(rollbackFailed ? 'Restore failed and automatic rollback was incomplete. Do not close this browser; export any recoverable data immediately.' : `Restore failed. Previous browser records were preserved. ${error instanceof Error ? error.message : ''}`)
  }
  window.dispatchEvent(new Event('finora:backup-restored'))
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  return btoa(binary)
}
function fromBase64(value: unknown, maxBytes: number): Uint8Array {
  if (typeof value !== 'string' || value.length > maxBytes * 2 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) throw new Error('Encrypted backup contains invalid binary data.')
  const binary = atob(value)
  if (binary.length > maxBytes) throw new Error('Encrypted backup is too large.')
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i)
  return out
}
function requireCrypto(): Crypto {
  if (!window.isSecureContext || !window.crypto?.subtle) throw new Error('Encrypted backups require a secure browser context. Use http://localhost:5173 or HTTPS.')
  return window.crypto
}

function asArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(buffer).set(bytes)
  return buffer
}

async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const cryptoApi = requireCrypto()
  const material = await cryptoApi.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  )

  return cryptoApi.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: asArrayBuffer(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256'
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

export function encryptedBackupSupported(): boolean { return Boolean(window.isSecureContext && window.crypto?.subtle) }
export async function encryptBackup(payload: ValidatedBackup, password: string): Promise<string> {
  if (password.length < 12) throw new Error('Use a passphrase with at least 12 characters.')
  const cryptoApi = requireCrypto()
  const salt = cryptoApi.getRandomValues(new Uint8Array(16))
  const iv = cryptoApi.getRandomValues(new Uint8Array(12))
  const key = await deriveKey(password, salt)
  const plaintext = new TextEncoder().encode(JSON.stringify(payload))
  const encrypted = await cryptoApi.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext)
  const envelope = { format: ENCRYPTED_FORMAT, version: 1, cipher: 'AES-256-GCM', kdf: 'PBKDF2-SHA-256', iterations: PBKDF2_ITERATIONS, salt: toBase64(salt), iv: toBase64(iv), ciphertext: toBase64(new Uint8Array(encrypted)), createdAt: payload.createdAt }
  return JSON.stringify(envelope, null, 2)
}
export async function decryptBackup(text: string, password: string): Promise<ValidatedBackup> {
  if (text.length > MAX_BACKUP_BYTES * 2) throw new Error('Encrypted backup exceeds the 10 MB safety limit.')
  const cryptoApi = requireCrypto()
  const envelope = JSON.parse(text) as Record<string, unknown>
  if (!envelope || envelope.format !== ENCRYPTED_FORMAT || envelope.version !== 1 || envelope.cipher !== 'AES-256-GCM' || envelope.kdf !== 'PBKDF2-SHA-256' || envelope.iterations !== PBKDF2_ITERATIONS) throw new Error('Unsupported encrypted backup format.')
  const salt = fromBase64(envelope.salt, 16)
  const iv = fromBase64(envelope.iv, 12)
  const ciphertext = fromBase64(envelope.ciphertext, MAX_BACKUP_BYTES)
  if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 16) throw new Error('Encrypted backup metadata is incomplete.')
  const key = await deriveKey(password, salt)
  try {
    const plaintext = await cryptoApi.subtle.decrypt(
  { name: 'AES-GCM', iv: asArrayBuffer(iv) },
  key,
  asArrayBuffer(ciphertext)
  )
    return validateBackupPayload(JSON.parse(new TextDecoder().decode(plaintext)) as unknown)
  } catch {
    throw new Error('Could not decrypt this backup. Check the passphrase or file integrity.')
  }
}
