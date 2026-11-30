import { MARKET_API } from './marketApi'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { calculatePortfolio, normalizeTicker, PORTFOLIO_KEY, validateHolding, validatePortfolio } from './portfolio'
import type { Holding, Quote } from './portfolio'
import { parsePrices } from './stockAnalytics'
const money = (n: number | null) => n === null ? '—' : new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 2 }).format(n)
const pct = (n: number | null) => n === null ? '—' : `${n.toFixed(2)}%`
const tone = (n: number | null) => n === null ? '' : n < 0 ? 'negative' : 'positive'
const blank = { ticker: '', lots: '', averageCost: '' }
function load() {
  try { const raw = localStorage.getItem(PORTFOLIO_KEY); return { holdings: raw ? validatePortfolio(JSON.parse(raw)) : [], error: '' } }
  catch { return { holdings: [] as Holding[], error: 'Saved portfolio cannot be read. Editing is disabled to avoid overwriting it.' } }
}
export async function fetchQuote(ticker: string, signal: AbortSignal): Promise<Quote> {
  const res = await fetch(`${MARKET_API}/api/prices?symbol=${encodeURIComponent(ticker)}&period=1mo`, { signal })
  if (!res.ok) throw Error(`Market data unavailable (HTTP ${res.status}).`)
  const raw: unknown = await res.json()
  if (!raw || typeof raw !== 'object') throw Error('Invalid market response.')
  const data = raw as { symbol?: string; currency?: string; csv?: string; fetchedAt?: string }
  if (data.symbol !== `${ticker}.JK` || data.currency !== 'IDR' || typeof data.csv !== 'string' || typeof data.fetchedAt !== 'string' || !Number.isFinite(Date.parse(data.fetchedAt))) throw Error('Unexpected market data response.')
  const parsed = parsePrices(data.csv)
  if (parsed.adjusted) throw Error('Portfolio valuation requires Close, not Adj Close.')
  const last = parsed.prices[parsed.prices.length - 1]
  return { ticker, price: last.close, date: last.date, fetchedAt: data.fetchedAt }
}
export default function PortfolioPanel({ active }: { active: boolean }) {
  const [initial] = useState(load)
  const [holdings, setHoldings] = useState(initial.holdings)
  const [quotes, setQuotes] = useState<Record<string, Quote>>({})
  const [failures, setFailures] = useState<Record<string, string>>({})
  const [form, setForm] = useState(blank)
  const [editing, setEditing] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [error, setError] = useState(initial.error)
  const [storageError, setStorageError] = useState(initial.error)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => { if (!active) controller.current?.abort(); return () => controller.current?.abort() }, [active])
  useEffect(() => {
    const refreshAfterRestore = () => {
      controller.current?.abort(); controller.current = null
      const restored = load()
      setHoldings(restored.holdings); setStorageError(restored.error); setError(restored.error)
      setQuotes({}); setFailures({}); setShowForm(false); setEditing(null)
      setNotice(restored.error ? 'Backup restore completed, but portfolio data could not be validated.' : 'Backup restored. Refresh prices to update valuation.')
    }
    window.addEventListener('finora:backup-restored', refreshAfterRestore)
    return () => window.removeEventListener('finora:backup-restored', refreshAfterRestore)
  }, [])
  const report = calculatePortfolio(holdings, quotes)
  const blocked = Boolean(storageError)
  function save(next: Holding[]) {
    try {
      const checked = validatePortfolio(next)
      localStorage.setItem(PORTFOLIO_KEY, JSON.stringify(checked))
      setHoldings(checked); setQuotes(old => Object.fromEntries(Object.entries(old).filter(([ticker]) => checked.some(h => h.ticker === ticker)))); setFailures({}); setError(''); setStorageError(''); return true
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save portfolio.'); return false }
  }
  function start(h?: Holding) {
    setEditing(h?.ticker ?? null); setForm(h ? { ticker: h.ticker, lots: String(h.lots), averageCost: String(h.averageCost) } : blank)
    setShowForm(true); setError(''); setNotice('')
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (blocked || busy) return
    try {
      const h = validateHolding({ ticker: normalizeTicker(form.ticker), lots: Number(form.lots), averageCost: Number(form.averageCost) })
      if (holdings.some(x => x.ticker === h.ticker && x.ticker !== editing)) throw Error('Ticker already exists. Edit the existing position instead.')
      const next = editing ? holdings.map(x => x.ticker === editing ? h : x) : [...holdings, h]
      if (save(next)) { setShowForm(false); setEditing(null); setNotice('Position saved on this browser. Refresh prices for valuation.') }
    } catch(e) { setError(e instanceof Error ? e.message : 'Invalid position.') }
  }
  function remove(h: Holding) {
    if (blocked || busy || !window.confirm(`Remove ${h.ticker} from local holdings? This does not place a sell order.`)) return
    if (save(holdings.filter(x => x.ticker !== h.ticker))) { setNotice('Position removed. No broker order was placed.'); if (editing === h.ticker) setShowForm(false) }
  }
  async function refresh() {
    if (!active || controller.current || !holdings.length) return
    const ac = new AbortController(); controller.current = ac; setBusy(true); setNotice(''); setFailures({})
    const next: Record<string, Quote> = {}, failed: Record<string, string> = {}
    try {
      for (const h of holdings) {
        if (ac.signal.aborted) break
        const timeout = new AbortController()
        const cancel = () => timeout.abort()
        ac.signal.addEventListener('abort', cancel, { once: true })
        const timer = window.setTimeout(cancel, 25000)
        try { next[h.ticker] = await fetchQuote(h.ticker, timeout.signal) }
        catch(e) { if (!ac.signal.aborted) failed[h.ticker] = timeout.signal.aborted ? 'Request timed out.' : e instanceof Error ? e.message : 'Price unavailable.' }
        finally { window.clearTimeout(timer); ac.signal.removeEventListener('abort', cancel) }
      }
      if (!ac.signal.aborted) {
        // Drop failed prices rather than silently mixing stale and fresh prices.
        setQuotes(next); setFailures(failed)
        setNotice(`Updated ${Object.keys(next).length} of ${holdings.length} positions. Prices are daily and may be delayed or incomplete.`)
      }
    } finally { if (controller.current === ac) { controller.current = null; setBusy(false) } }
  }
  function exportBackup() {
    const blob = new Blob([JSON.stringify({ version: 1, holdings }, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = 'finora-portfolio-backup.json'; a.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  async function restore(file: File) {
    if (blocked || busy) return
    try {
      if (file.size > 100000) throw Error('Backup file is too large.')
      const data = JSON.parse(await file.text())
      if (data?.version !== 1) throw Error('Unsupported backup format.')
      const next = validatePortfolio(data.holdings)
      if (!window.confirm(`Replace local holdings with ${next.length} positions from backup?`)) return
      if (save(next)) { setQuotes({}); setFailures({}); setShowForm(false); setNotice('Backup restored. Refresh prices to update valuation.') }
    } catch(e) { setError(e instanceof Error ? e.message : 'Invalid backup.') }
  }
  return <div className="analytics-page portfolio-page">
    <section className="card analytics-intro"><div className="eyebrow">INVESTMENT WORKSPACE · LOCAL HOLDINGS</div><h1>Investment Portfolio</h1><p className="muted">Track current IDX positions, average purchase cost, market value and unrealized gain/loss. No orders are sent to a broker.</p><p className="analytics-footnote">Holdings are stored in this browser, unencrypted and separate from Google Sheets. Only ticker symbols are sent to the local market backend. Export a backup regularly.</p><div className="actions"><button className="primary" disabled={blocked || busy} onClick={()=>start()}>＋ Add Holding</button><button className="secondary" disabled={busy || !holdings.length} onClick={()=>void refresh()}>{busy?'Updating prices…':'Refresh Prices'}</button>{busy&&<button className="secondary" onClick={()=>controller.current?.abort()}>Cancel refresh</button>}<button className="secondary" disabled={blocked} onClick={exportBackup}>Export backup</button><label className="portfolio-restore">Restore backup<input type="file" accept=".json,application/json" disabled={blocked||busy} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void restore(f)}}/></label></div></section>
    {error&&<p className="warning" role="alert">{error}</p>}{notice&&<p className="notice" role="status">{notice}</p>}
    {showForm&&<section className="card form-card"><div className="section-head"><h3>{editing?'Edit holding':'Add holding'}</h3><button className="secondary" onClick={()=>setShowForm(false)}>Close form</button></div><form onSubmit={submit}><div className="form-grid"><label>IDX ticker<input required maxLength={7} placeholder="BBCA" value={form.ticker} onChange={e=>setForm({...form,ticker:e.target.value})}/></label><label>Lots (1 lot = 100 shares)<input type="number" min="1" step="1" required value={form.lots} onChange={e=>setForm({...form,lots:e.target.value})}/></label><label>Average purchase price per share (IDR)<input type="number" min="0.01" step="0.01" required value={form.averageCost} onChange={e=>setForm({...form,averageCost:e.target.value})}/></label></div><p className="muted">Enter your aggregate current position from your broker. Exclude fees, or include them in your average cost if desired; this app does not calculate fees automatically.</p><button className="primary" disabled={blocked||busy} type="submit">Save Holding</button></form></section>}
    <section className="analytics-kpis">{[{label:'Total cost basis',v:money(report.cost),note:`${holdings.length} positions`},{label:'Market value',v:money(report.value),note:`${report.pricedCount}/${holdings.length} positions priced`},{label:'Unrealized gain / loss',v:money(report.pnl),note:'Before unrecorded fees and taxes',color:tone(report.pnl)},{label:'Unrealized return',v:pct(report.returnPct),note:'Gain / loss ÷ cost basis',color:tone(report.pnl)}].map(k=><div className="card analytics-kpi" key={k.label}><small>{k.label}</small><strong className={k.color}>{k.v}</strong><span>{k.note}</span></div>)}</section>
    {holdings.length>0&&!report.complete&&<p className="warning">Full portfolio value and gain/loss are unavailable until every holding has a price. Priced positions only: {money(report.partialValue)} market value.</p>}
    <section className="card"><h3>Current Holdings</h3><p className="muted">Daily Close from Yahoo Finance; today's bar can be incomplete or delayed. Dates may differ between stocks. Adjust holdings manually after corporate actions or trades.</p><div className="table-wrapper"><table><thead><tr>{['Ticker','Lots / shares','Avg cost / share','Cost basis','Latest close / date','Market value','Unrealized P/L','Return','Actions'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{report.rows.map(r=><tr key={r.ticker}><td><strong>{r.ticker}</strong></td><td>{r.lots.toLocaleString('id-ID')} / {r.shares.toLocaleString('id-ID')}</td><td>{money(r.averageCost)}</td><td>{money(r.cost)}</td><td>{money(r.quote?.price??null)}<small className="portfolio-date">{r.quote ? `${r.quote.date} · fetched ${new Date(r.quote.fetchedAt).toLocaleString('id-ID')}` : failures[r.ticker] || 'Not fetched'}</small></td><td>{money(r.value)}</td><td className={tone(r.pnl)}>{money(r.pnl)}</td><td className={tone(r.pnl)}>{pct(r.returnPct)}</td><td><div className="row-actions"><button className="secondary" disabled={blocked||busy} onClick={()=>start(r)}>Edit</button><button className="danger" disabled={blocked||busy} onClick={()=>remove(r)}>Remove</button></div></td></tr>)}</tbody></table>{!holdings.length&&<p className="empty">No holdings yet. Add your first position, then refresh prices.</p>}</div></section>
    <section className="card"><h3>Portfolio Allocation · Market Value</h3>{report.complete&&report.value!==null&&report.value>0?report.rows.map(r=><div className="analytics-category" key={r.ticker}><div className="analytics-category-label"><span>{r.ticker}</span><strong>{pct(r.value!/report.value!*100)}</strong></div><div className="ratio-track"><div className="ratio-fill green" style={{width:`${r.value!/report.value!*100}%`}}/></div><small>{money(r.value)}</small></div>):<p className="empty">Refresh all positions to calculate allocation.</p>}<p className="analytics-footnote">This is a position snapshot, not a transaction ledger or total-return calculation. Dividends, cash, realized returns, taxes, fees and liabilities are not tracked here.</p></section>
  </div>
}
