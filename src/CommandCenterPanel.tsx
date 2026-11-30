import { MARKET_API } from './marketApi'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Finance } from './financeMapping'
import type { AssetItem } from './assetWrite'
import { PORTFOLIO_KEY, validatePortfolio } from './portfolio'
import type { Holding } from './portfolio'
import { DIVIDEND_KEY, validateReceipts } from './dividendTracker'
import type { DividendReceipt } from './dividendTracker'
import { parsePrices } from './stockAnalytics'

type SheetAssets = { items: AssetItem[]; goal: AssetItem; total: number | null; lastUpdate: unknown }
type Props = { finance: Finance | null; sheetAssets: SheetAssets | null; onNavigate?: (mode: 'Planner'|'SpendingInsights'|'Stress') => void }
type WealthItem = { id: string; name: string; category: string; amount: number; updatedAt: string }
type LocalTransaction = { id: string; date: string; name: string; category: string; amount: number; kind: 'Income' | 'Expense' }
type LocalSources = {
  wealthAssets: WealthItem[]
  wealthLiabilities: WealthItem[]
  holdings: Holding[]
  dividends: DividendReceipt[]
  transactions: LocalTransaction[]
  errors: string[]
}
type PricedPosition = { ticker: string; shares: number; averageCost: number; price: number | null; value: number | null; cost: number; date: string | null; error: string }

const WEALTH_KEY = 'finora.private.wealth.v1'
const PERSONAL_KEY = 'finora.personal.transactions.v1'
const money = (n: number | null | undefined) => n === null || n === undefined || !Number.isFinite(n) ? '—' : new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n)
const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
const safeRead = <T,>(key: string, fallback: T): T | null => {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback }
  catch { return null }
}
function readLocalSources(): LocalSources {
  const errors: string[] = []
  const wealthRaw = safeRead<unknown>(WEALTH_KEY, { version: 1, assets: [], liabilities: [], snapshots: [] })
  let wealthAssets: WealthItem[] = [], wealthLiabilities: WealthItem[] = []
  if (wealthRaw && typeof wealthRaw === 'object' && (wealthRaw as { version?: unknown }).version === 1 && Array.isArray((wealthRaw as { assets?: unknown }).assets) && Array.isArray((wealthRaw as { liabilities?: unknown }).liabilities)) {
    const x = wealthRaw as { assets: WealthItem[]; liabilities: WealthItem[] }
    const valid = (a: unknown): a is WealthItem => !!a && typeof a === 'object' && typeof (a as WealthItem).id === 'string' && typeof (a as WealthItem).name === 'string' && Number.isSafeInteger((a as WealthItem).amount) && (a as WealthItem).amount > 0
    if (x.assets.every(valid) && x.liabilities.every(valid)) { wealthAssets = x.assets; wealthLiabilities = x.liabilities }
    else errors.push('Wealth records contain invalid values and were excluded from this overview.')
  } else if (wealthRaw === null) errors.push('Wealth records could not be read from browser storage.')

  const portfolioRaw = safeRead<unknown>(PORTFOLIO_KEY, [])
  let holdings: Holding[] = []
  try { holdings = validatePortfolio(portfolioRaw) }
  catch { errors.push('Portfolio holdings could not be validated and were excluded.') }

  const dividendRaw = safeRead<unknown>(DIVIDEND_KEY, [])
  let dividends: DividendReceipt[] = []
  try { dividends = validateReceipts(dividendRaw) }
  catch { errors.push('Dividend receipts could not be validated and were excluded.') }

  const personalRaw = safeRead<unknown>(PERSONAL_KEY, [])
  let transactions: LocalTransaction[] = []
  if (Array.isArray(personalRaw) && personalRaw.every(t => t && typeof t.id === 'string' && typeof t.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.date) && typeof t.name === 'string' && (t.kind === 'Income' || t.kind === 'Expense') && Number.isSafeInteger(t.amount) && t.amount > 0)) transactions = personalRaw as LocalTransaction[]
  else if (personalRaw === null) errors.push('Personal Local transactions could not be read and were excluded.')

  return { wealthAssets, wealthLiabilities, holdings, dividends, transactions, errors }
}

async function fetchPosition(h: Holding): Promise<PricedPosition> {
  const shares = h.lots * 100, cost = shares * h.averageCost
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 25000)
  try {
    const response = await fetch(`${MARKET_API}/api/prices?symbol=${encodeURIComponent(h.ticker)}&period=1mo`, { cache: 'no-store', signal: controller.signal })
    if (!response.ok) throw new Error(`Market backend returned HTTP ${response.status}.`)
    const payload = await response.json() as { symbol?: string; currency?: string; csv?: string }
    if (payload.symbol !== `${h.ticker}.JK` || payload.currency !== 'IDR' || typeof payload.csv !== 'string') throw new Error('Unexpected market data response.')
    const parsed = parsePrices(payload.csv)
    if (parsed.adjusted) throw new Error('Adjusted Close is not used for portfolio valuation.')
    const last = parsed.prices[parsed.prices.length - 1]
    return { ticker: h.ticker, shares, averageCost: h.averageCost, price: last.close, value: shares * last.close, cost, date: last.date, error: '' }
  } catch (e) {
    return { ticker: h.ticker, shares, averageCost: h.averageCost, price: null, value: null, cost, date: null, error: controller.signal.aborted ? 'Market data request timed out.' : e instanceof Error ? e.message : 'Price unavailable.' }
  } finally { window.clearTimeout(timer) }
}

export default function CommandCenterPanel({ finance, sheetAssets, onNavigate }: Props) {
  const [local, setLocal] = useState<LocalSources>(readLocalSources)
  const [positions, setPositions] = useState<PricedPosition[]>([])
  const [loadingPrices, setLoadingPrices] = useState(false)
  const [priceMessage, setPriceMessage] = useState('')
  const [lastUpdated, setLastUpdated] = useState('')

  const refreshPrices = useCallback(async (holdingsOverride?: Holding[]) => {
    const latest = readLocalSources()
    setLocal(latest)
    const holdings = holdingsOverride ?? latest.holdings
    if (!holdings.length) { setPositions([]); setPriceMessage('No local portfolio holdings found. Add holdings in the Portfolio menu first.'); return }
    setLoadingPrices(true); setPriceMessage('')
    try {
      const result = await Promise.all(holdings.map(fetchPosition))
      setPositions(result)
      const priced = result.filter(x => x.value !== null).length
      setLastUpdated(new Date().toLocaleString('id-ID'))
      setPriceMessage(priced === result.length ? `Updated ${priced} of ${result.length} positions. Prices are daily closes and may be delayed.` : `Only ${priced} of ${result.length} positions have prices. The total portfolio value is not shown as complete.`)
    } finally { setLoadingPrices(false) }
  }, [])

  useEffect(() => { void refreshPrices() }, [refreshPrices])

  const nowMonth = monthKey()
  const selectedMonthNumber = finance ? (finance.reportMonth ?? Number(nowMonth.slice(5, 7))) : Number(nowMonth.slice(5, 7))
  const selected = finance?.months.find(x => x.month === selectedMonthNumber)
  const selectedMonthKey = finance ? `${finance.year}-${String(selectedMonthNumber).padStart(2, '0')}` : ''
  const sheetSpending = finance ? finance.spending.filter(x => x.date.slice(0, 7) === selectedMonthKey).reduce((s, x) => s + x.amount, 0) : null
  const sheetCashFlow = selected?.income === null || selected?.income === undefined || sheetSpending === null ? null : selected.income - sheetSpending
  const wealthAssets = local.wealthAssets.reduce((s, x) => s + x.amount, 0)
  const wealthLiabilities = local.wealthLiabilities.reduce((s, x) => s + x.amount, 0)
  const wealthNetWorth = wealthAssets - wealthLiabilities
  const completePortfolio = positions.length > 0 && positions.every(x => x.value !== null)
  const portfolioValue = completePortfolio ? positions.reduce((s, x) => s + (x.value ?? 0), 0) : null
  const portfolioPartial = positions.reduce((s, x) => s + (x.value ?? 0), 0)
  const portfolioCost = completePortfolio ? positions.reduce((s, x) => s + x.cost, 0) : null
  const portfolioPnl = portfolioValue !== null && portfolioCost !== null ? portfolioValue - portfolioCost : null
  const dividendYear = new Date().getFullYear()
  const dividendYtd = local.dividends.filter(x => x.date.startsWith(`${dividendYear}-`)).reduce((s, x) => s + x.net, 0)
  const dividendAll = local.dividends.reduce((s, x) => s + x.net, 0)
  const personalMonth = local.transactions.filter(x => x.date.slice(0, 7) === nowMonth)
  const personalIncome = personalMonth.filter(x => x.kind === 'Income').reduce((s, x) => s + x.amount, 0)
  const personalExpense = personalMonth.filter(x => x.kind === 'Expense').reduce((s, x) => s + x.amount, 0)
  const sheetAssetItems = sheetAssets?.items ?? []
  const sheetAssetTotal = sheetAssets?.total ?? finance?.asset ?? null
  const sourceCount = [Boolean(finance), local.wealthAssets.length + local.wealthLiabilities.length > 0, local.holdings.length > 0, local.dividends.length > 0, local.transactions.length > 0].filter(Boolean).length
  const portfolioRows = useMemo(() => positions, [positions])

  function refreshAll() {
    setLocal(readLocalSources())
    void refreshPrices()
  }

  return <div className="analytics-page command-page">
    <section className="card analytics-intro">
      <div className="eyebrow">FINORA · UNIFIED FINANCIAL WORKSPACE</div>
      <h1>Financial Command Center</h1>
      <p className="muted">A consolidated view of your cash flow, wealth records, IDX portfolio and actual dividend receipts.</p>
      <p className="analytics-footnote">Read-only overview. Existing records remain in their original sources: Google Sheets and separate browser-local modules. This page does not edit or move your records. Values from different sources are shown separately to prevent accidental double counting.</p>
      <div className="actions">
        <button className="primary" onClick={refreshAll} disabled={loadingPrices}>{loadingPrices ? 'Refreshing…' : '↻ Refresh local sources'}</button>
        <span className="muted">{sourceCount} of 5 sources contain data</span>
      </div>
    </section>

    <section className="analytics-kpis command-kpis">
      <div className="card analytics-kpi"><small>Google Sheets · Monthly cash flow</small><strong className={sheetCashFlow !== null && sheetCashFlow < 0 ? 'negative' : 'positive'}>{money(sheetCashFlow)}</strong><span>{finance ? `${selected?.month ? new Date(finance.year, selected.month - 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : finance.year} · income less spending` : 'Connect Google Sheets to load'}</span></div>
      <div className="card analytics-kpi"><small>Wealth ledger · Net worth</small><strong className={wealthNetWorth < 0 ? 'negative' : 'positive'}>{money(wealthNetWorth)}</strong><span>{local.wealthAssets.length} assets · {local.wealthLiabilities.length} liabilities</span></div>
      <div className="card analytics-kpi"><small>Portfolio · Market value</small><strong>{money(portfolioValue)}</strong><span>{local.holdings.length} positions · {completePortfolio ? 'all prices loaded' : 'refresh prices for complete value'}</span></div>
      <div className="card analytics-kpi"><small>Dividends · Received this year</small><strong className="positive">{money(dividendYtd)}</strong><span>{local.dividends.length} actual receipt records · lifetime {money(dividendAll)}</span></div>
    </section>

    {onNavigate && <section className="command-quicklinks" aria-label="Planning shortcuts">
      <button type="button" onClick={()=>onNavigate('Planner')}><span className="quicklink-icon" aria-hidden="true">◎</span><span><strong>Plan your next move</strong><small>Allocate cash and set financial priorities</small></span><span aria-hidden="true">›</span></button>
      <button type="button" onClick={()=>onNavigate('SpendingInsights')}><span className="quicklink-icon" aria-hidden="true">◷</span><span><strong>Review your spending</strong><small>Explore trends and potential savings</small></span><span aria-hidden="true">›</span></button>
      <button type="button" onClick={()=>onNavigate('Stress')}><span className="quicklink-icon" aria-hidden="true">◇</span><span><strong>Test your resilience</strong><small>Simulate financial stress scenarios</small></span><span aria-hidden="true">›</span></button>
    </section>}

    <section className="card command-sources">
      <div className="section-head"><div><h3>Data source status</h3><p className="muted">Each module keeps its original data store.</p></div><span className="muted">{sourceCount} / 5 sources populated</span></div>
      <div className="command-source-grid">
        <div><span>Google Sheets</span><strong className={finance ? 'positive' : 'muted'}>{finance ? 'Snapshot loaded' : 'Not connected'}</strong></div>
        <div><span>Wealth Management</span><strong className={local.wealthAssets.length + local.wealthLiabilities.length ? 'positive' : 'muted'}>{local.wealthAssets.length + local.wealthLiabilities.length} records</strong></div>
        <div><span>Portfolio</span><strong className={local.holdings.length ? 'positive' : 'muted'}>{local.holdings.length} positions</strong></div>
        <div><span>Dividend receipts</span><strong className={local.dividends.length ? 'positive' : 'muted'}>{local.dividends.length} receipts</strong></div>
        <div><span>Personal Local</span><strong className={local.transactions.length ? 'positive' : 'muted'}>{local.transactions.length} transactions</strong></div>
      </div>
      <p className="analytics-footnote">Use Sync Now inside Google Sheets to update its snapshot. The button above refreshes browser-local records and portfolio prices only.</p>
    </section>

    <section className="analytics-grid">
      <div className="card">
        <h3>Google Sheets · Monthly finance</h3>
        <p className="muted">Source: connected Spending and Budgeting tabs. {finance ? `Report year ${finance.year}.` : 'Not connected in this session.'}</p>
        {finance ? <div className="command-metric-list">
          <div><span>Income allocation</span><strong>{money(selected?.income)}</strong></div>
          <div><span>Actual spending</span><strong>{money(sheetSpending)}</strong></div>
          <div><span>Budget allocation</span><strong>{money(selected?.budget)}</strong></div>
          <div><span>Planned savings</span><strong>{money(selected?.savings)}</strong></div>
          <div><span>Cash flow</span><strong className={sheetCashFlow !== null && sheetCashFlow < 0 ? 'negative' : 'positive'}>{money(sheetCashFlow)}</strong></div>
        </div> : <p className="empty">Open Google Sheets and connect your finance spreadsheet. The summary will appear here after a successful sync.</p>}
      </div>
      <div className="card">
        <h3>Wealth ledger · Recorded position</h3>
        <p className="muted">Manually entered records from Wealth Management.</p>
        <div className="command-metric-list">
          <div><span>Total recorded assets</span><strong>{money(wealthAssets)}</strong></div>
          <div><span>Total liabilities</span><strong>{money(wealthLiabilities)}</strong></div>
          <div><span>Recorded net worth</span><strong className={wealthNetWorth < 0 ? 'negative' : 'positive'}>{money(wealthNetWorth)}</strong></div>
          <div><span>Debt / assets</span><strong>{wealthAssets > 0 ? `${(wealthLiabilities / wealthAssets * 100).toFixed(1)}%` : '—'}</strong></div>
        </div>
        {!local.wealthAssets.length && !local.wealthLiabilities.length && <p className="empty">No Wealth Management records found in this browser yet.</p>}
      </div>
    </section>

    <section className="analytics-grid">
      <div className="card">
        <div className="section-head"><div><h3>IDX portfolio valuation</h3><p className="muted">Latest available daily close · Yahoo Finance through local Python backend.</p></div><button className="secondary" onClick={() => void refreshPrices()} disabled={loadingPrices}>{loadingPrices ? 'Loading…' : 'Refresh prices'}</button></div>
        {priceMessage && <p className={positions.some(x => x.error) ? 'warning' : 'notice'} role="status">{priceMessage}</p>}
        {lastUpdated && <p className="muted">Last fetched: {lastUpdated}</p>}
        {positions.length > 0 ? <><div className="command-metric-list"><div><span>{completePortfolio ? 'Total market value' : 'Partial market value'}</span><strong>{money(completePortfolio ? portfolioValue : portfolioPartial)}</strong></div><div><span>Cost basis</span><strong>{money(portfolioCost ?? positions.reduce((s, x) => s + (x.value !== null ? x.cost : 0), 0))}</strong></div>{completePortfolio && <div><span>Unrealized gain / loss</span><strong className={portfolioPnl !== null && portfolioPnl < 0 ? 'negative' : 'positive'}>{money(portfolioPnl)}</strong></div>}</div><div className="table-wrapper"><table><thead><tr><th>Ticker</th><th>Shares</th><th>Latest close</th><th>Market value</th><th>Price date / status</th></tr></thead><tbody>{portfolioRows.map(x => <tr key={x.ticker}><td><strong>{x.ticker}</strong></td><td>{x.shares.toLocaleString('id-ID')}</td><td>{money(x.price)}</td><td>{money(x.value)}</td><td>{x.date ?? x.error}</td></tr>)}</tbody></table></div></> : <p className="empty">No saved portfolio holdings were found. Add holdings in the Portfolio menu.</p>}
      </div>
      <div className="card">
        <h3>Actual dividend receipts</h3>
        <p className="muted">Cash receipts manually recorded in the Dividends module. Historical distribution estimates are not counted as cash received.</p>
        <div className="command-metric-list"><div><span>Received in {dividendYear}</span><strong className="positive">{money(dividendYtd)}</strong></div><div><span>All recorded receipts</span><strong>{money(dividendAll)}</strong></div><div><span>Receipt count</span><strong>{local.dividends.length}</strong></div></div>
        {!local.dividends.length && <p className="empty">No actual dividend receipts recorded in this browser.</p>}
      </div>
    </section>

    <section className="analytics-grid">
      <div className="card">
        <h3>Google Sheets · Asset snapshot</h3>
        <p className="muted">Values read from the connected Assets tab. This snapshot may overlap with Wealth Management or Portfolio records.</p>
        {finance ? <><h2 className="positive">{money(sheetAssetTotal)}</h2><div className="table-wrapper"><table><thead><tr><th>Asset</th><th>Type</th><th>Account</th><th>Value</th></tr></thead><tbody>{sheetAssetItems.map(x => <tr key={x.address}><td>{x.label}</td><td>{x.kind}</td><td>{x.account || '—'}</td><td>{money(x.amount)}</td></tr>)}</tbody></table>{!sheetAssetItems.length && <p className="empty">No detailed asset rows found.</p>}</div></> : <p className="empty">Connect Google Sheets to inspect the Assets snapshot.</p>}
      </div>
      <div className="card">
        <h3>Personal Local · Monthly cash flow</h3>
        <p className="muted">Separate browser-local transactions for {new Date(`${nowMonth}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}.</p>
        <div className="command-metric-list"><div><span>Income</span><strong className="positive">{money(personalIncome)}</strong></div><div><span>Expenses</span><strong className="negative">{money(personalExpense)}</strong></div><div><span>Net cash flow</span><strong className={personalIncome - personalExpense < 0 ? 'negative' : 'positive'}>{money(personalIncome - personalExpense)}</strong></div><div><span>Transactions</span><strong>{personalMonth.length}</strong></div></div>
        {!local.transactions.length && <p className="empty">No Personal Local transactions recorded. This is separate from Google Sheets spending.</p>}
      </div>
    </section>

    {local.errors.length > 0 && <section className="card"><h3>Data source warnings</h3>{local.errors.map((x, i) => <p className="warning" key={i}>{x}</p>)}</section>}
    <section className="card"><h3>Data integration notes</h3><ul className="command-notes"><li>Google Sheets monthly finance and Assets are read from the active connection. Use Sync Now in Google Sheets to refresh its snapshot.</li><li>Wealth Management, Portfolio holdings, Dividend receipts and Personal Local transactions are read from this browser's local storage.</li><li>Portfolio valuation uses the latest available daily Close and is not a real-time quote. If any holding cannot be priced, only a partial value is shown.</li><li>Figures are deliberately not added into one combined net-worth number: Google Sheets Assets, manual Wealth records and Portfolio holdings may contain the same money or investment.</li><li>Data remains in its original module. This Command Center is a read-only summary and does not write to Google Sheets, bank or broker accounts.</li></ul></section>
  </div>
}
