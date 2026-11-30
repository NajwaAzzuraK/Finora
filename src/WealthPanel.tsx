import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'

type WealthKind = 'Asset' | 'Liability'
type AssetCategory = 'Cash' | 'Savings' | 'Investment' | 'Property' | 'Vehicle' | 'Other asset'
type LiabilityCategory = 'Mortgage' | 'Vehicle loan' | 'Credit card' | 'Personal loan' | 'Other liability'
type WealthItem = { id: string; name: string; category: AssetCategory | LiabilityCategory; amount: number; updatedAt: string }
type Snapshot = { month: string; assets: number; liabilities: number; netWorth: number; savedAt: string }
type WealthState = { version: 1; assets: WealthItem[]; liabilities: WealthItem[]; snapshots: Snapshot[] }
type WealthForm = { name: string; category: string; amount: string }

const STORAGE = 'finora.private.wealth.v1'
const assetCategories: AssetCategory[] = ['Cash', 'Savings', 'Investment', 'Property', 'Vehicle', 'Other asset']
const liabilityCategories: LiabilityCategory[] = ['Mortgage', 'Vehicle loan', 'Credit card', 'Personal loan', 'Other liability']
const money = (n: number) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n)
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const thisMonth = () => today().slice(0, 7)
const makeId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
const validMonth = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s)
const validDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s))

function validateItem(raw: unknown, kind: WealthKind): WealthItem {
  if (!raw || typeof raw !== 'object') throw new Error('Invalid wealth record.')
  const x = raw as WealthItem
  const categories = kind === 'Asset' ? assetCategories : liabilityCategories
  if (typeof x.id !== 'string' || !x.id || typeof x.name !== 'string' || !x.name.trim() || x.name.length > 100 || !categories.includes(x.category as never) || !Number.isSafeInteger(x.amount) || x.amount <= 0 || !validDate(x.updatedAt)) throw new Error('A wealth record contains invalid fields.')
  return { id: x.id, name: x.name.trim(), category: x.category, amount: x.amount, updatedAt: x.updatedAt }
}
function validateState(raw: unknown): WealthState {
  if (!raw || typeof raw !== 'object') throw new Error('Invalid wealth backup.')
  const x = raw as WealthState
  if (x.version !== 1 || !Array.isArray(x.assets) || !Array.isArray(x.liabilities) || !Array.isArray(x.snapshots) || x.assets.length + x.liabilities.length > 200 || x.snapshots.length > 120) throw new Error('Unsupported or oversized wealth data.')
  const assets = x.assets.map(v => validateItem(v, 'Asset'))
  const liabilities = x.liabilities.map(v => validateItem(v, 'Liability'))
  const ids = [...assets, ...liabilities].map(v => v.id)
  if (new Set(ids).size !== ids.length) throw new Error('Duplicate wealth record IDs.')
  const snapshots = x.snapshots.map(s => {
    if (!s || !validMonth(s.month) || !Number.isSafeInteger(s.assets) || s.assets < 0 || !Number.isSafeInteger(s.liabilities) || s.liabilities < 0 || !Number.isSafeInteger(s.netWorth) || s.netWorth !== s.assets - s.liabilities || !validDate(s.savedAt)) throw new Error('A monthly snapshot is invalid.')
    return { month: s.month, assets: s.assets, liabilities: s.liabilities, netWorth: s.netWorth, savedAt: s.savedAt }
  }).sort((a, b) => a.month.localeCompare(b.month))
  if (new Set(snapshots.map(s => s.month)).size !== snapshots.length) throw new Error('Duplicate monthly snapshots.')
  return { version: 1, assets, liabilities, snapshots }
}
function readState(): { data: WealthState; error: string } {
  try {
    const raw = localStorage.getItem(STORAGE)
    if (!raw) return { data: { version: 1, assets: [], liabilities: [], snapshots: [] }, error: '' }
    return { data: validateState(JSON.parse(raw)), error: '' }
  } catch {
    return { data: { version: 1, assets: [], liabilities: [], snapshots: [] }, error: 'Saved wealth data could not be validated. Editing is disabled to protect the existing browser data. Export or recover a valid backup before continuing.' }
  }
}
const blankForm: WealthForm = { name: '', category: 'Cash', amount: '' }

export default function WealthPanel() {
  const [initial] = useState(readState)
  const [data, setData] = useState(initial.data)
  const [blocked, setBlocked] = useState(Boolean(initial.error))
  const [error, setError] = useState(initial.error)
  const [notice, setNotice] = useState('')
  const [kind, setKind] = useState<WealthKind>('Asset')
  const [form, setForm] = useState<WealthForm>(blankForm)
  const [editing, setEditing] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [onlyKind, setOnlyKind] = useState<'All' | WealthKind>('All')

  useEffect(() => {
    if (initial.error) return
    try { localStorage.setItem(STORAGE, JSON.stringify(data)); setBlocked(false) }
    catch { setBlocked(true); setError('Browser storage failed. Export your wealth backup before closing or refreshing this page.') }
  }, [data, initial.error])

  const totalAssets = data.assets.reduce((sum, item) => sum + item.amount, 0)
  const totalLiabilities = data.liabilities.reduce((sum, item) => sum + item.amount, 0)
  const netWorth = totalAssets - totalLiabilities
  const debtRatio = totalAssets > 0 ? totalLiabilities / totalAssets * 100 : null
  const categories = useMemo(() => assetCategories.map(category => ({ category, amount: data.assets.filter(x => x.category === category).reduce((sum, x) => sum + x.amount, 0) })).filter(x => x.amount > 0).sort((a, b) => b.amount - a.amount), [data.assets])
  const items = [...data.assets.map(x => ({ ...x, kind: 'Asset' as const })), ...data.liabilities.map(x => ({ ...x, kind: 'Liability' as const }))].filter(x => onlyKind === 'All' || x.kind === onlyKind).sort((a, b) => b.amount - a.amount)
  const snapshots = data.snapshots.slice().sort((a, b) => a.month.localeCompare(b.month))
  const latestSnapshot = snapshots[snapshots.length - 1]
  const firstSnapshot = snapshots[0]
  const growth = firstSnapshot && latestSnapshot && firstSnapshot.month !== latestSnapshot.month ? latestSnapshot.netWorth - firstSnapshot.netWorth : null
  const maxAllocation = Math.max(1, ...categories.map(x => x.amount))

  function persist(next: WealthState) {
    try {
      const checked = validateState(next)
      localStorage.setItem(STORAGE, JSON.stringify(checked))
      setData(checked); setBlocked(false); setError('')
      return true
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save wealth data.'); return false }
  }
  function start(nextKind: WealthKind, item?: WealthItem) {
    setKind(nextKind); setEditing(item?.id ?? null)
    setForm(item ? { name: item.name, category: item.category, amount: String(item.amount) } : { ...blankForm, category: nextKind === 'Asset' ? 'Cash' : 'Mortgage' })
    setShowForm(true); setError(''); setNotice('')
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (blocked || busy) return
    const amount = Number(form.amount)
    const allowed = kind === 'Asset' ? assetCategories : liabilityCategories
    if (!form.name.trim() || form.name.trim().length > 100 || !allowed.includes(form.category as never) || !Number.isSafeInteger(amount) || amount <= 0) { setError('Enter a name, valid category and positive whole-rupiah amount.'); return }
    const record: WealthItem = { id: editing ?? makeId(), name: form.name.trim(), category: form.category as AssetCategory | LiabilityCategory, amount, updatedAt: today() }
    const nextAssets = data.assets.filter(x => x.id !== editing)
    const nextLiabilities = data.liabilities.filter(x => x.id !== editing)
    if (kind === 'Asset') nextAssets.push(record); else nextLiabilities.push(record)
    if (persist({ ...data, assets: nextAssets, liabilities: nextLiabilities })) {
      setShowForm(false); setEditing(null); setForm(blankForm); setNotice(editing ? 'Wealth record updated.' : `${kind} record added.`)
    }
  }
  function remove(id: string, name: string, amount: number, itemKind: WealthKind) {
    if (blocked || busy || !window.confirm(`Remove ${itemKind.toLowerCase()} “${name}” (${money(amount)})?`)) return
    const next = itemKind === 'Asset' ? { ...data, assets: data.assets.filter(x => x.id !== id) } : { ...data, liabilities: data.liabilities.filter(x => x.id !== id) }
    if (persist(next)) { setNotice(`${itemKind} record removed.`); if (editing === id) setShowForm(false) }
  }
  function saveSnapshot() {
    if (blocked || busy) return
    const month = thisMonth()
    const exists = data.snapshots.find(x => x.month === month)
    if (exists && !window.confirm(`A snapshot for ${month} already exists. Replace it with the current totals?`)) return
    const snapshot: Snapshot = { month, assets: totalAssets, liabilities: totalLiabilities, netWorth, savedAt: today() }
    const next = [...data.snapshots.filter(x => x.month !== month), snapshot].sort((a, b) => a.month.localeCompare(b.month))
    if (persist({ ...data, snapshots: next })) setNotice(`Monthly net worth snapshot saved for ${month}.`)
  }
  function exportBackup() {
    const blob = new Blob([JSON.stringify({ ...data, exportedAt: new Date().toISOString() }, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob), a = document.createElement('a')
    a.href = url; a.download = 'finora-wealth-backup.json'; a.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  async function restore(file: File) {
    if (busy) return
    setError(''); setNotice('')
    try {
      if (file.size > 500000) throw new Error('Backup file is too large (maximum 500 KB).')
      const parsed = validateState(JSON.parse(await file.text()))
      if (!window.confirm(`Replace current wealth records with ${parsed.assets.length} assets, ${parsed.liabilities.length} liabilities and ${parsed.snapshots.length} monthly snapshots?`)) return
      if (persist(parsed)) setNotice('Wealth backup restored.')
    } catch (e) { setError(e instanceof Error ? e.message : 'Invalid wealth backup.') }
  }

  const chart = snapshots.slice(-12)
  const chartValues = chart.map(x => x.netWorth)
  const minValue = Math.min(0, ...chartValues), maxValue = Math.max(0, ...chartValues)
  const span = Math.max(1, maxValue - minValue)
  const points = chart.map((x, i) => ({ x: chart.length === 1 ? 350 : 30 + i * (640 / (chart.length - 1)), y: 18 + (maxValue - x.netWorth) / span * 130, label: new Date(`${x.month}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' }) }))
  const path = points.map(p => `${p.x},${p.y}`).join(' ')

  return <div className="analytics-page wealth-page">
    <section className="card analytics-intro">
      <div className="eyebrow">PERSONAL FINANCE · TOTAL WEALTH</div>
      <h1>Wealth Management</h1>
      <p className="muted">Track assets, liabilities, net worth and monthly wealth snapshots in one private workspace.</p>
      <p className="analytics-footnote">This is a separate browser-local ledger. Values are entered manually and are not automatically synchronized with Google Sheets, Portfolio holdings or bank accounts. Avoid counting the same asset twice. Data is not encrypted; export a backup regularly.</p>
      <div className="actions">
        <button className="primary" disabled={blocked || busy} onClick={() => start('Asset')}>＋ Add Asset</button>
        <button className="secondary" disabled={blocked || busy} onClick={() => start('Liability')}>＋ Add Liability</button>
        <button className="secondary" disabled={blocked || busy} onClick={saveSnapshot}>Save monthly snapshot</button>
        <button className="secondary" disabled={blocked || busy} onClick={exportBackup}>Export backup</button>
        <label className="wealth-restore">Restore backup<input type="file" accept=".json,application/json" disabled={blocked || busy} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void restore(f) }}/></label>
      </div>
    </section>
    {error && <p className="warning" role="alert">{error}</p>}{notice && <p className="notice" role="status">{notice}</p>}
    {showForm && <section className="card form-card">
      <div className="section-head"><div><h3>{editing ? 'Edit' : 'Add'} {kind}</h3><p className="muted">Enter the current total value in Indonesian rupiah.</p></div><button className="secondary" onClick={() => { setShowForm(false); setEditing(null) }}>Close form</button></div>
      <form onSubmit={submit}><fieldset disabled={blocked || busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <div className="form-grid"><label>{kind} name<input required maxLength={100} placeholder={kind === 'Asset' ? 'e.g. Emergency cash' : 'e.g. Credit card balance'} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}/></label><label>Category<select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{(kind === 'Asset' ? assetCategories : liabilityCategories).map(c => <option key={c} value={c}>{c}</option>)}</select></label><label>Current value (IDR)<input required type="number" min="1" step="1" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })}/></label></div>
        <p className="muted">Use current estimated value for assets and current outstanding balance for liabilities. For investments, use current market value rather than purchase cost if you want a current net-worth estimate.</p>
        <button className="primary" type="submit">{editing ? 'Save changes' : `Save ${kind}`}</button>
      </fieldset></form>
    </section>}
    <section className="analytics-kpis wealth-kpis">
      <div className="card analytics-kpi"><small>Total assets</small><strong>{money(totalAssets)}</strong><span>{data.assets.length} asset records</span></div>
      <div className="card analytics-kpi wealth-liability-kpi"><small>Total liabilities</small><strong>{money(totalLiabilities)}</strong><span>{data.liabilities.length} liability records</span></div>
      <div className="card analytics-kpi"><small>Net worth</small><strong className={netWorth < 0 ? 'negative' : 'positive'}>{money(netWorth)}</strong><span>Assets minus liabilities</span></div>
      <div className="card analytics-kpi"><small>Liabilities / assets</small><strong>{debtRatio === null ? '—' : `${debtRatio.toFixed(1)}%`}</strong><span>Debt-to-asset ratio</span></div>
    </section>
    <section className="analytics-grid">
      <div className="card"><h3>Asset allocation</h3><p className="muted">Share of recorded assets by category.</p>{categories.length ? categories.map(x => <div className="wealth-allocation" key={x.category}><div className="analytics-category-label"><span>{x.category}</span><strong>{(x.amount / totalAssets * 100).toFixed(1)}%</strong></div><div className="ratio-track"><div className="ratio-fill green" style={{ width: `${x.amount / maxAllocation * 100}%` }}/></div><small>{money(x.amount)}</small></div>) : <p className="empty">Add assets to see your allocation.</p>}</div>
      <div className="card"><h3>Wealth growth</h3><p className="muted">Based on monthly snapshots that you save manually.</p>{chart.length ? <><div className="wealth-chart"><svg viewBox="0 0 700 175" role="img" aria-label="Net worth history chart"><line x1="20" x2="680" y1={18 + (maxValue / span) * 130} y2={18 + (maxValue / span) * 130} stroke="#475569" strokeDasharray="4 4"/><polyline points={path} fill="none" stroke="#34d399" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round"/>{points.map((p, i) => <g key={chart[i].month}><circle cx={p.x} cy={p.y} r="5" fill="#34d399"/><text x={p.x} y="165" textAnchor="middle" fontSize="11" fill="#94a3b8">{p.label}</text></g>)}</svg></div><div className="wealth-growth-summary"><span>{snapshots.length} saved monthly snapshots</span><strong className={growth === null ? '' : growth < 0 ? 'negative' : 'positive'}>{growth === null ? 'Need 2 snapshots' : `${growth >= 0 ? '+' : ''}${money(growth)}`}<small> change since first snapshot</small></strong></div></> : <p className="empty">No history yet. Save your first monthly snapshot to start tracking wealth growth.</p>}</div>
    </section>
    <section className="card"><div className="section-head"><div><h3>Wealth records</h3><p className="muted">Current values, stored locally in this browser.</p></div><select aria-label="Filter wealth records" value={onlyKind} onChange={e => setOnlyKind(e.target.value as 'All' | WealthKind)}><option value="All">All records</option><option value="Asset">Assets only</option><option value="Liability">Liabilities only</option></select></div>
      <div className="table-wrapper"><table><thead><tr><th>Type</th><th>Name</th><th>Category</th><th>Current value</th><th>Last updated</th><th>Actions</th></tr></thead><tbody>{items.map(item => <tr key={item.id}><td><span className={item.kind === 'Asset' ? 'positive' : 'negative'}>{item.kind}</span></td><td><strong>{item.name}</strong></td><td>{item.category}</td><td>{money(item.amount)}</td><td>{item.updatedAt}</td><td><div className="row-actions"><button className="secondary" disabled={blocked || busy} onClick={() => start(item.kind, item)}>Edit</button><button className="danger" disabled={blocked || busy} onClick={() => remove(item.id, item.name, item.amount, item.kind)}>Delete</button></div></td></tr>)}</tbody></table>{!items.length && <p className="empty">No wealth records yet. Add your first asset or liability.</p>}</div>
    </section>
    <section className="card"><div className="section-head"><div><h3>Monthly net worth history</h3><p className="muted">A snapshot is a manual record of the totals on the day you save it.</p></div></div><div className="table-wrapper"><table><thead><tr><th>Month</th><th>Total assets</th><th>Total liabilities</th><th>Net worth</th><th>Saved date</th><th>Action</th></tr></thead><tbody>{snapshots.slice().reverse().map(s => <tr key={s.month}><td>{s.month}</td><td>{money(s.assets)}</td><td>{money(s.liabilities)}</td><td className={s.netWorth < 0 ? 'negative' : 'positive'}>{money(s.netWorth)}</td><td>{s.savedAt}</td><td><button className="danger" disabled={blocked || busy} onClick={() => { if (window.confirm(`Delete the ${s.month} snapshot?`)) { if (persist({ ...data, snapshots: data.snapshots.filter(x => x.month !== s.month) })) setNotice(`Snapshot ${s.month} deleted.`) } }}>Delete</button></td></tr>)}</tbody></table>{!snapshots.length && <p className="empty">No monthly snapshots saved.</p>}</div></section>
    <p className="analytics-footnote">Net worth = recorded assets − recorded liabilities. Wealth growth compares the earliest and latest saved snapshots; it is not an investment return calculation. Keep records updated and do not treat this dashboard as a bank or broker statement.</p>
  </div>
}
