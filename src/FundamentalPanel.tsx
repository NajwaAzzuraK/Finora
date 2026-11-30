import { MARKET_API } from './marketApi'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'

type Snapshot = {
  symbol: string; name: string | null; sector: string | null; industry: string | null
  currency: string | null; financialCurrency: string | null; fetchedAt: string; source: string
  metrics: Record<string, number | null>; trailingDividendYield: number | null; priceBasis: string | null
}
type Metric = { label: string; key: string; format: 'multiple' | 'percent' | 'percentRaw' | 'money' | 'financial' | 'number'; description: string }
const metrics: Metric[] = [
  {label:'Trailing P/E',key:'trailingPE',format:'multiple',description:'Price relative to trailing earnings. Negative earnings can make P/E uninformative.'},
  {label:'Forward P/E',key:'forwardPE',format:'multiple',description:'Price relative to forecast earnings; depends on estimates.'},
  {label:'Price / Book (PBV)',key:'priceToBook',format:'multiple',description:'Price relative to book value per share.'},
  {label:'EPS · trailing',key:'trailingEps',format:'money',description:'Reported trailing earnings per share (provider currency basis).'},
  {label:'Return on equity (ROE)',key:'returnOnEquity',format:'percent',description:'Profitability relative to equity, as reported by provider.'},
  {label:'Return on assets (ROA)',key:'returnOnAssets',format:'percent',description:'Profitability relative to assets, as reported by provider.'},
  {label:'Debt / Equity (DER)',key:'debtToEquity',format:'percentRaw',description:'Provider debt/equity expressed as percent; 100% equals 1×. Bank leverage differs from other sectors.'},
  {label:'Profit margin',key:'profitMargins',format:'percent',description:'Net profit relative to revenue, as reported by provider.'},
  {label:'Trailing dividend yield',key:'trailingDividendYield',format:'percent',description:'Trailing annual dividend per share / provider reference price. Not a forecast or guaranteed payout.'},
  {label:'Market capitalization',key:'marketCap',format:'money',description:'Provider estimate of total equity market value.'},
  {label:'Total revenue',key:'totalRevenue',format:'financial',description:'Provider-reported revenue; reporting period may differ from other fields.'},
  {label:'Total debt',key:'totalDebt',format:'financial',description:'Reported debt; not necessarily total liabilities.'},
  {label:'Total cash',key:'totalCash',format:'financial',description:'Provider-reported cash balance.'},
  {label:'Beta',key:'beta',format:'number',description:'Provider beta estimate; benchmark and period depend on the source.'},
]
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const fmt = (v: number, digits = 2) => v.toLocaleString('id-ID', { maximumFractionDigits: digits })
function valueFor(d: Snapshot, m: Metric) {
  const v = m.key === 'trailingDividendYield' ? d.trailingDividendYield : d.metrics[m.key]
  if (!finite(v)) return '—'
  if (m.format === 'multiple') return `${fmt(v)}×`
  if (m.format === 'percent') return `${fmt(v*100)}%`
  if (m.format === 'percentRaw') return `${fmt(v)}%`
  if (m.format === 'money' || m.format === 'financial') {
    const currency = m.format === 'financial' ? d.financialCurrency : d.currency
    return `${currency || 'Currency unknown'} ${fmt(v)}`
  }
  return fmt(v)
}
export default function FundamentalPanel() {
  const [symbol, setSymbol] = useState('BBCA')
  const [data, setData] = useState<Snapshot | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  async function load(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const ticker = symbol.trim().toUpperCase()
    if (!/^[A-Z]{4}(\.JK)?$/.test(ticker)) { setError('Enter a four-letter IDX company ticker, e.g. BBCA.'); return }
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    setBusy(true); setError(''); setData(null)
    const timeout = window.setTimeout(() => controller.abort(), 45000)
    try {
      const res = await fetch(MARKET_API + '/api/fundamentals?' + new URLSearchParams({symbol:ticker}), {signal:controller.signal})
      const result = await res.json().catch(() => null)
      if (!res.ok) throw Error(res.status === 404 ? 'Restart the updated Python backend. The fundamentals endpoint is missing.' : typeof result?.detail === 'string' ? result.detail : `HTTP ${res.status}`)
      if (!result || result.symbol !== ticker.replace(/\.JK$/, '')+'.JK' || !result.metrics || typeof result.metrics !== 'object' || typeof result.fetchedAt !== 'string') throw Error('Unexpected provider response.')
      if (pending.current === controller && !controller.signal.aborted) setData(result as Snapshot)
    } catch (err) {
      if (pending.current === controller) setError(controller.signal.aborted ? 'Request timed out. Please retry.' : `${err instanceof Error ? err.message : 'Request failed'} Check that Python backend is running on port 8000.`)
    } finally {
      window.clearTimeout(timeout)
      if (pending.current === controller) { pending.current = null; setBusy(false) }
    }
  }
  const groups = [{title:'Valuation', items:metrics.slice(0,4)}, {title:'Profitability & leverage',items:metrics.slice(4,8)}, {title:'Dividends & company size',items:metrics.slice(8)}]
  return <div className="mapped-dashboard fundamental-page">
    <section className="card sheets-card">
      <div className="eyebrow">MARKET DATA LAB · FUNDAMENTALS</div><h1>Fundamental Analysis</h1>
      <p className="muted">Explore provider-reported company ratios and financial metrics for IDX equities. Read-only; no personal or Google Sheets data is sent.</p>
      <form onSubmit={load}>
        <div className="form-grid"><label>IDX ticker<input value={symbol} onChange={e=>setSymbol(e.target.value.toUpperCase())} placeholder="BBCA" maxLength={7} required /></label></div>
        <button className="primary" type="submit" disabled={busy}>{busy?'Loading fundamentals…':'Fetch Fundamentals'}</button>
      </form>
      {error && <p className="warning" role="alert">{error}</p>}
      <p className="muted">Yahoo Finance / yfinance · on-demand snapshots · backend cache up to five minutes. Missing figures are displayed as —, not zero.</p>
    </section>
    {!data && !busy && <section className="card"><p className="empty">Enter a company ticker and fetch fundamentals to begin.</p></section>}
    {data && <>
      <section className="card"><div className="section-head"><div><h3>{data.symbol} · {data.name || 'Company name unavailable'}</h3><p className="muted">{data.sector || 'Sector unavailable'} · {data.industry || 'Industry unavailable'}</p></div><span className="positive">Snapshot loaded</span></div>
        <p className="muted">Fetched: {new Date(data.fetchedAt).toLocaleString('id-ID')} (request time, not reporting date). Quote currency: {data.currency || 'Unknown'} · Financial reporting currency: {data.financialCurrency || 'Unknown'}.</p>
        <p className="muted">Metrics can use different reporting periods. For banks, compare leverage and profitability with similar institutions rather than universal thresholds.</p>
      </section>
      {groups.map(group=><section key={group.title}><h3>{group.title}</h3><div className="kpi-grid">{group.items.map(m=><div className="card kpi-card" key={m.key}><p>{m.label}</p><h2>{valueFor(data,m)}</h2><small>{m.description}</small></div>)}</div></section>)}
      <section className="card"><h3>Dividend calculation basis</h3><p className="muted">Trailing annual dividend per share: {finite(data.metrics.trailingAnnualDividendRate)?`${data.currency || 'Unknown'} ${fmt(data.metrics.trailingAnnualDividendRate)}`:'—'}. Reference price: {data.priceBasis && finite(data.metrics[data.priceBasis])?`${data.currency || 'Unknown'} ${fmt(data.metrics[data.priceBasis]!) } (${data.priceBasis})`:'—'}.</p><p className="muted">Yield is calculated only when dividend rate and positive IDR price are available. It does not include capital gains, tax or fees.</p></section>
      <section className="card"><h3>Reading the data</h3><p className="muted">No buy/sell ratings are generated. A low P/E or P/B alone does not establish undervaluation. Verify important figures against company financial statements and exchange disclosures. Provider data may be incomplete, stale or revised.</p></section>
    </>}
  </div>
}
