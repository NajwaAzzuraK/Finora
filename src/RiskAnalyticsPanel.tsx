import { MARKET_API } from './marketApi'
import { useEffect, useMemo, useRef, useState } from 'react'
import { PORTFOLIO_KEY, normalizeTicker, validatePortfolio } from './portfolio'
import { parsePrices } from './stockAnalytics'
import { calculateRisk, deriveMarketValueWeights, latestAlignedPrices } from './riskAnalytics'
import type { RiskResult, RiskSeries } from './riskAnalytics'

type PositionInput = { ticker: string; shares?: number; weight: string }
type LoadedRiskData = {
  series: RiskSeries[]
  weights: number[]
  marketValue: number | null
  latestPrices: number[]
  asOf: string
  fetchedAt: string
  period: string
}
const money = (value: number | null) => value === null || !Number.isFinite(value) ? '—' : new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value)
const pct = (value: number | null) => value === null || !Number.isFinite(value) ? '—' : `${(value * 100).toFixed(2)}%`
const ratio = (value: number | null) => value === null || !Number.isFinite(value) ? '—' : value.toFixed(2)

function initialManualWeight(count: number) { return count === 0 ? '100' : '0' }

function histogram(values: number[], count = 18) {
  if (!values.length) return [] as Array<{ label: string; count: number; height: number }>
  const min = values[0], max = values[values.length - 1]
  if (min === max) return [{ label: pct(min), count: values.length, height: 100 }]
  const width = (max - min) / count
  const bins = Array.from({ length: count }, (_, i) => ({ label: pct(min + width * (i + .5)), count: 0, height: 0 }))
  for (const value of values) bins[Math.min(count - 1, Math.floor((value - min) / width))].count++
  const peak = Math.max(1, ...bins.map(bin => bin.count))
  return bins.map(bin => ({ ...bin, height: bin.count / peak * 100 }))
}

function MatrixTable({ title, symbols, values, format, correlation = false }: {
  title: string
  symbols: string[]
  values: Array<Array<number | null>>
  format: (value: number | null) => string
  correlation?: boolean
}) {
  return <section className="card risk-matrix-card">
    <h3>{title}</h3>
    <p className="muted">{correlation ? 'Pearson correlation of aligned daily returns; range −1 to +1.' : 'Annualized covariance of daily returns; decimal-return units squared.'}</p>
    <div className="table-wrapper"><table className="risk-matrix"><thead><tr><th>Stock</th>{symbols.map(symbol => <th key={symbol}>{symbol}</th>)}</tr></thead><tbody>{symbols.map((symbol, i) => <tr key={symbol}><th>{symbol}</th>{values[i].map((value, j) => <td key={`${symbol}-${symbols[j]}`} style={correlation && value !== null ? { background: value >= 0 ? `rgba(52,211,153,${0.08 + Math.abs(value) * 0.22})` : `rgba(248,113,113,${0.08 + Math.abs(value) * 0.22})` } : undefined}>{format(value)}</td>)}</tr>)}</tbody></table></div>
  </section>
}

export default function RiskAnalyticsPanel() {
  const [positions, setPositions] = useState<PositionInput[]>([])
  const [weightMode, setWeightMode] = useState<'portfolio' | 'manual'>('manual')
  const [newTicker, setNewTicker] = useState('')
  const [newWeight, setNewWeight] = useState('100')
  const [period, setPeriod] = useState<'1y' | '5y'>('1y')
  const [riskFreeRate, setRiskFreeRate] = useState('6')
  const [manualPortfolioValue, setManualPortfolioValue] = useState('')
  const [loaded, setLoaded] = useState<LoadedRiskData | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => { const controller = pending.current; pending.current = null; controller?.abort() }, [])
  const manualTotal = positions.reduce((sum, item) => sum + (Number(item.weight) || 0), 0)
  const result: RiskResult | null = useMemo(() => {
    if (!loaded) return null
    try { return calculateRisk(loaded.series, loaded.weights, Number(riskFreeRate) / 100) }
    catch { return null }
  }, [loaded, riskFreeRate])
  const bins = useMemo(() => result ? histogram(result.monteCarlo.simulatedReturns) : [], [result])
  const riskRateValid = riskFreeRate.trim() !== '' && Number.isFinite(Number(riskFreeRate)) && Number(riskFreeRate) >= 0 && Number(riskFreeRate) <= 100
  const valueValid = manualPortfolioValue.trim() === '' || (Number.isFinite(Number(manualPortfolioValue)) && Number(manualPortfolioValue) > 0)

  function clearLoaded() { setLoaded(null); setNotice('') }
  function loadPortfolio() {
    setError(''); setNotice('')
    try {
      const raw = localStorage.getItem(PORTFOLIO_KEY)
      if (!raw) throw Error('No local portfolio found. Add holdings in the Portfolio menu first.')
      const holdings = validatePortfolio(JSON.parse(raw))
      if (!holdings.length) throw Error('Your local portfolio is empty. Add holdings first.')
      if (holdings.length > 20) throw Error('Risk Analytics supports up to 20 tickers per calculation. Reduce the portfolio list before loading it.')
      setPositions(holdings.map(item => ({ ticker: item.ticker, shares: item.lots * 100, weight: '' })))
      setWeightMode('portfolio')
      clearLoaded()
      setNotice(`${holdings.length} holdings loaded from this browser's Portfolio. Market-value weights will be calculated from fetched prices.`)
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not read local portfolio.') }
  }
  function switchToManual() {
    if (!positions.length) { setWeightMode('manual'); return }
    const equal = String(Number((100 / positions.length).toFixed(4)))
    setPositions(positions.map(item => ({ ticker: item.ticker, weight: item.weight || equal })))
    setWeightMode('manual'); clearLoaded(); setNotice('Manual weights selected. Adjust the percentages so they total 100%.')
  }
  function addTicker() {
    setError(''); setNotice('')
    try {
      const ticker = normalizeTicker(newTicker)
      if (positions.some(item => item.ticker === ticker)) throw Error('This ticker is already in the list.')
      if (positions.length >= 20) throw Error('A maximum of 20 tickers can be analyzed at once.')
      const weight = positions.length === 0 ? (newWeight.trim() || '100') : (newWeight.trim() || '0')
      if (!Number.isFinite(Number(weight)) || Number(weight) < 0 || Number(weight) > 100) throw Error('Weight must be between 0 and 100%.')
      setPositions([...positions, { ticker, weight }]); setWeightMode('manual'); setNewTicker(''); setNewWeight('0'); clearLoaded()
    } catch (e) { setError(e instanceof Error ? e.message : 'Invalid ticker.') }
  }
  function updateWeight(index: number, value: string) {
    setPositions(positions.map((item, i) => i === index ? { ...item, weight: value } : item)); clearLoaded()
  }
  function removePosition(index: number) {
    setPositions(positions.filter((_, i) => i !== index)); clearLoaded()
  }
  async function runAnalysis() {
    if (busy) return
    setError(''); setNotice(''); setLoaded(null)
    if (!positions.length) { setError('Load your Portfolio or add at least one IDX ticker.'); return }
    if (!riskRateValid) { setError('Enter a risk-free rate between 0 and 100%. This is a user-supplied assumption, not a live market rate.'); return }
    if (!valueValid) { setError('Portfolio market value must be a positive number, or leave it blank.'); return }
    let tickers: string[]
    try { tickers = positions.map(item => normalizeTicker(item.ticker)) }
    catch (e) { setError(e instanceof Error ? e.message : 'Invalid ticker.'); return }
    if (new Set(tickers).size !== tickers.length) { setError('Duplicate ticker symbols are not allowed.'); return }
    let manualWeights: number[] = []
    if (weightMode === 'manual') {
      if (positions.some(item => item.weight.trim() === '' || !Number.isFinite(Number(item.weight)) || Number(item.weight) <= 0 || Number(item.weight) > 100)) { setError('Each manual weight must be greater than 0% and no more than 100%.'); return }
      if (Math.abs(manualTotal - 100) > 0.05) { setError(`Manual weights currently total ${manualTotal.toFixed(2)}%. They must total 100%.`); return }
      manualWeights = positions.map(item => Number(item.weight) / manualTotal)
    }
    if (weightMode === 'portfolio' && positions.some(item => !item.shares || item.shares <= 0)) { setError('Reload the Portfolio holdings or switch to manual weights.'); return }
    const controller = new AbortController()
    pending.current = controller
    const timer = window.setTimeout(() => controller.abort(), 300000)
    setBusy(true)
    try {
      const query = new URLSearchParams({ symbols: tickers.join(','), period })
      const response = await fetch(`${MARKET_API}/api/risk-prices?${query}`, { signal: controller.signal })
      const body = await response.json().catch(() => null)
      if (!response.ok) throw Error(typeof body?.detail === 'string' ? body.detail : `HTTP ${response.status}`)
      if (!body || !Array.isArray(body.series) || !Array.isArray(body.errors)) throw Error('Invalid risk-data response from backend.')
      if (body.errors.length) throw Error(`Market data unavailable for: ${body.errors.map((item: { symbol: string; detail: string }) => `${item.symbol}: ${item.detail}`).join('; ')}. Remove unavailable tickers or retry later.`)
      const series: RiskSeries[] = body.series.map((item: { symbol: string; csv: string; currency: string }) => {
        if (typeof item.symbol !== 'string' || typeof item.csv !== 'string' || item.currency !== 'IDR') throw Error('Backend returned an invalid or non-IDR price series.')
        return { ticker: normalizeTicker(item.symbol), prices: parsePrices(item.csv).prices }
      })
      if (series.length !== tickers.length || series.some((item, i) => item.ticker !== tickers[i])) throw Error('The returned ticker order does not match the selected portfolio.')
      let weights: number[], marketValue: number | null, latestPrices: number[], asOf: string
      if (weightMode === 'portfolio') {
        const derived = deriveMarketValueWeights(series, positions.map(item => item.shares!))
        weights = derived.weights; marketValue = derived.marketValue; latestPrices = derived.latestPrices; asOf = derived.asOf
      } else {
        const latest = latestAlignedPrices(series)
        weights = manualWeights; asOf = latest.asOf; latestPrices = latest.latestPrices
        marketValue = manualPortfolioValue.trim() ? Number(manualPortfolioValue) : null
      }
      const next: LoadedRiskData = { series, weights, marketValue, latestPrices, asOf, fetchedAt: typeof body.fetchedAt === 'string' ? body.fetchedAt : new Date().toISOString(), period }
      // Validate the full calculation before showing a successful state.
      calculateRisk(next.series, next.weights, Number(riskFreeRate) / 100)
      setLoaded(next)
      setNotice(`Risk analysis calculated from ${series.length} IDX ticker(s). Common trading-date alignment: ${asOf}.`)
    } catch (e) {
      setError(controller.signal.aborted ? 'Market-data request timed out. Try a shorter period or fewer tickers.' : e instanceof Error ? e.message : 'Risk analysis failed. Check the backend on port 8000.')
    } finally { window.clearTimeout(timer); if (pending.current === controller) pending.current = null; setBusy(false) }
  }

  return <div className="analytics-page risk-page">
    <section className="card analytics-intro">
      <div className="eyebrow">MARKET DATA LAB · QUANTITATIVE RISK</div>
      <h1>Quantitative Risk Analytics</h1>
      <p className="muted">Measure historical portfolio risk using aligned daily IDX closing prices from Yahoo Finance through the local Python backend.</p>
      <p className="analytics-footnote">Read-only analysis. It does not place orders, change holdings, write to Google Sheets or modify dividend receipts. Historical risk estimates and simulations are not forecasts or guarantees.</p>
      <div className="form-grid">
        <label>History period<select value={period} onChange={e => { setPeriod(e.target.value as '1y' | '5y'); clearLoaded() }}><option value="1y">1 year</option><option value="5y">5 years</option></select></label>
        <label>Risk-free rate assumption (% p.a.)<input type="number" min="0" max="100" step="0.1" value={riskFreeRate} onChange={e => setRiskFreeRate(e.target.value)} /></label>
        <label>Portfolio market value (IDR · optional for manual weights)<input type="number" min="1" step="1" value={manualPortfolioValue} disabled={weightMode === 'portfolio'} placeholder="e.g. 10000000" onChange={e => { setManualPortfolioValue(e.target.value); clearLoaded() }} /></label>
      </div>
      <div className="actions"><button className="secondary" onClick={loadPortfolio} disabled={busy}>Load from Portfolio</button><button className="secondary" onClick={switchToManual} disabled={busy}>Use manual weights</button><button className="primary" onClick={() => void runAnalysis()} disabled={busy || positions.length === 0}>{busy ? 'Fetching & calculating…' : 'Run Risk Analysis'}</button></div>
    </section>

    {error && <p className="warning" role="alert">{error}</p>}{notice && <p className="notice" role="status">{notice}</p>}{loaded && !result && <p className="warning" role="alert">Enter a valid risk-free rate between 0 and 100% to recalculate the Sharpe and Sortino metrics.</p>}

    <section className="card">
      <div className="section-head"><div><h3>Portfolio inputs</h3><p className="muted">{weightMode === 'portfolio' ? 'Holdings imported from the local Portfolio. Weights are calculated from shares × latest aligned closing price.' : 'Enter IDX tickers and portfolio weights. Manual weights must add up to 100%.'}</p></div><span className="risk-mode-tag">{weightMode === 'portfolio' ? 'MARKET-VALUE WEIGHTED' : 'MANUAL WEIGHTS'}</span></div>
      {weightMode === 'manual' && <div className="form-grid risk-add-row"><label>IDX ticker<input maxLength={7} placeholder="BBCA" value={newTicker} onChange={e => setNewTicker(e.target.value.toUpperCase())} /></label><label>Weight (%)<input type="number" min="0.01" max="100" step="0.01" value={newWeight} onChange={e => setNewWeight(e.target.value)} /></label><div className="risk-add-action"><button className="secondary" onClick={addTicker} disabled={busy}>＋ Add ticker</button></div></div>}
      <div className="table-wrapper"><table className="risk-input-table"><thead><tr><th>Ticker</th><th>{weightMode === 'portfolio' ? 'Shares held' : 'Portfolio weight'}</th><th>Weight status</th><th>Action</th></tr></thead><tbody>{positions.map((item, index) => <tr key={`${item.ticker}-${index}`}><td><strong>{item.ticker}</strong></td><td>{weightMode === 'portfolio' ? item.shares?.toLocaleString('id-ID') : <div className="risk-weight-input"><input aria-label={`Weight for ${item.ticker}`} type="number" min="0.01" max="100" step="0.01" value={item.weight} onChange={e => updateWeight(index, e.target.value)} />%</div>}</td><td>{weightMode === 'portfolio' ? 'Calculated from market value after fetch' : 'Manual allocation'}</td><td><button className="danger" disabled={busy} onClick={() => removePosition(index)}>Remove</button></td></tr>)}</tbody></table>{!positions.length && <p className="empty">No positions loaded. Load your existing Portfolio or add tickers with manual weights.</p>}</div>
      {weightMode === 'manual' && positions.length > 0 && <p className={`risk-weight-total ${Math.abs(manualTotal - 100) <= 0.05 ? 'positive' : 'negative'}`}>Total manual allocation: {manualTotal.toFixed(2)}% {Math.abs(manualTotal - 100) <= 0.05 ? '· Valid' : '· Must equal 100%'}</p>}
      <p className="analytics-footnote">Maximum 20 tickers per run. The Portfolio import reads only local holdings from this browser; it does not edit or sync those holdings. Yahoo Finance daily Close is used, so cash dividends are excluded from price returns.</p>
    </section>

    {loaded && result && <>
      <section className="card risk-result-heading"><div className="section-head"><div><div className="eyebrow">RISK REPORT · {loaded.period.toUpperCase()}</div><h2>Portfolio risk results</h2><p className="muted">{result.symbols.join(' · ')} · {result.observations.toLocaleString('id-ID')} aligned daily returns · through {loaded.asOf}</p></div><div className="risk-source"><span>Yahoo Finance / yfinance</span><small>Fetched {new Date(loaded.fetchedAt).toLocaleString('id-ID')}</small></div></div></section>
      <section className="analytics-kpis risk-kpis">
        {[
          { label: 'Annualized volatility', value: pct(result.annualizedVolatility), note: 'Standard deviation × √252' },
          { label: 'Historical VaR · 95% · 1 day', value: pct(result.var95), note: loaded.marketValue ? `Approx. ${money(loaded.marketValue * result.var95)}` : 'Estimated daily loss threshold' },
          { label: 'Historical VaR · 99% · 1 day', value: pct(result.var99), note: loaded.marketValue ? `Approx. ${money(loaded.marketValue * result.var99)}` : 'Estimated daily loss threshold' },
          { label: 'Historical CVaR · 95% · 1 day', value: pct(result.cvar95), note: 'Average loss in the worst 5% of days' },
          { label: 'Historical CVaR · 99% · 1 day', value: pct(result.cvar99), note: 'Average loss in the worst 1% of days' },
          { label: 'Sharpe ratio', value: ratio(result.sharpe), note: `Risk-free assumption ${Number(riskFreeRate).toFixed(2)}% p.a.` },
          { label: 'Sortino ratio', value: ratio(result.sortino), note: 'Downside deviation based' },
          { label: 'Historical maximum drawdown', value: pct(Math.abs(result.maxDrawdown)), note: 'Largest peak-to-trough decline' },
        ].map(item => <div className="card analytics-kpi" key={item.label}><small>{item.label}</small><strong>{item.value}</strong><span>{item.note}</span></div>)}
      </section>

      <section className="card"><div className="section-head"><div><h3>Portfolio allocation & latest prices</h3><p className="muted">Weights used in the historical portfolio calculation.</p></div>{loaded.marketValue !== null && <strong className="risk-total-value">{money(loaded.marketValue)}</strong>}</div><div className="table-wrapper"><table><thead><tr><th>Ticker</th><th>Latest aligned close</th><th>Shares</th><th>Market value / allocation</th><th>Weight</th></tr></thead><tbody>{loaded.series.map((item, i) => {const position=positions.find(p=>p.ticker===item.ticker);const value=loaded.marketValue!==null?loaded.marketValue*loaded.weights[i]:null;return <tr key={item.ticker}><td><strong>{item.ticker}</strong></td><td>{money(loaded.latestPrices[i])}</td><td>{position?.shares?.toLocaleString('id-ID')??'—'}</td><td>{money(value)}</td><td>{pct(loaded.weights[i])}</td></tr>})}</tbody></table></div></section>

      <section className="analytics-grid">
        <div className="card"><h3>Return & risk profile</h3><div className="risk-stat-list">
          {[['Annualized geometric return',pct(result.annualizedReturn)],['Annualized arithmetic return',pct(result.annualizedArithmeticReturn)],['Daily volatility',pct(result.dailyVolatility)],['Average pairwise correlation',ratio(result.averagePairwiseCorrelation)]].map(([label,value])=><div key={label}><span>{label}</span><strong>{value}</strong></div>)}
        </div><p className="analytics-footnote">Annualization uses 252 trading days. Historical annualized return compounds aligned daily portfolio returns; arithmetic return is used in the Sharpe and Sortino numerators.</p></div>
        <div className="card"><h3>Portfolio risk assessment</h3><p className="risk-assessment-copy">At the 95% historical confidence level, the estimated one-day loss threshold is <strong>{pct(result.var95)}</strong>{loaded.marketValue !== null ? <> or approximately <strong>{money(loaded.marketValue * result.var95)}</strong> based on the supplied/current portfolio value</> : ''}. The average loss among the worst 5% of historical days is <strong>{pct(result.cvar95)}</strong>.</p><p className="risk-assessment-copy">The largest historical peak-to-trough decline in this aligned sample was <strong>{pct(Math.abs(result.maxDrawdown))}</strong>. Average pairwise correlation is <strong>{ratio(result.averagePairwiseCorrelation)}</strong>{result.averagePairwiseCorrelation !== null && result.symbols.length > 1 ? (result.averagePairwiseCorrelation > .7 ? ', indicating strong historical co-movement.' : result.averagePairwiseCorrelation < .3 ? ', indicating relatively weak historical co-movement.' : ', indicating moderate historical co-movement.') : '.'}</p><p className="analytics-footnote">These are descriptive historical statistics, not a recommendation or a maximum-loss guarantee. Correlations can change during market stress.</p></div>
      </section>

      <section className="card"><div className="section-head"><div><h3>Monte Carlo simulation · 1 year</h3><p className="muted">10,000 simulated paths · 252 trading days · normal daily-return assumption.</p></div><span className="risk-mode-tag">SCENARIO MODEL</span></div><div className="analytics-kpis risk-monte-kpis">
        {[{label:'5th percentile',value:pct(result.monteCarlo.p05),note:'Lower-tail scenario'},{label:'Median outcome',value:pct(result.monteCarlo.median),note:'50th percentile'},{label:'95th percentile',value:pct(result.monteCarlo.p95),note:'Upper-tail scenario'},{label:'Probability of loss',value:pct(result.monteCarlo.probabilityOfLoss),note:'Simulated ending value below start'},{label:'Average worst 5%',value:pct(result.monteCarlo.cvar05),note:'Mean simulated return in bottom 5%'}].map(item=><div className="card analytics-kpi" key={item.label}><small>{item.label}</small><strong>{item.value}</strong><span>{item.note}</span></div>)}
      </div><div className="risk-histogram" role="img" aria-label="Histogram of simulated one-year portfolio returns">{bins.map((bin, index) => <div key={index} className="risk-histogram-bin" title={`${bin.label}: ${bin.count} simulations`}><div style={{height:`${bin.height}%`}}/></div>)}</div><div className="risk-histogram-labels"><span>Lower simulated returns</span><span>Higher simulated returns</span></div><p className="analytics-footnote">Monte Carlo draws daily returns from a normal distribution using the historical mean and volatility, then compounds them for one year. It does not model fat tails, volatility clustering, regime changes, fees, taxes or dividends. Simulations are scenarios, not forecasts.</p></section>

      <section className="analytics-grid"><MatrixTable title="Correlation matrix" symbols={result.symbols} values={result.correlation} correlation format={value => value === null ? '—' : value.toFixed(2)}/><MatrixTable title="Covariance matrix · annualized" symbols={result.symbols} values={result.annualizedCovariance} format={value => value === null ? '—' : value.toFixed(6)}/></section>
      <section className="card"><h3>Methodology & limitations</h3><ul className="insight-list"><li>Daily simple returns are calculated from closing prices on dates shared by every selected ticker; at least 30 aligned returns are required.</li><li>Portfolio returns apply the selected weights to each historical daily return. Imported holdings use current market-value weights from shares × latest common-date close, held constant through the sample.</li><li>Historical VaR and CVaR are one-day loss estimates from the empirical portfolio-return distribution. VaR is not the worst possible loss.</li><li>Sharpe and Sortino use the risk-free rate assumption entered above. The rate is not fetched automatically.</li><li>Price returns use Yahoo Finance Close, not total-return adjusted prices; cash dividends are excluded. Check corporate actions and official disclosures.</li><li>Market data may be delayed, incomplete or revised. This page is an analytical tool, not personalized financial advice.</li></ul></section>
    </>}
    {!loaded && <section className="card"><p className="empty">Load your portfolio or enter manual ticker weights, then click Run Risk Analysis. Results appear here after historical prices are retrieved.</p></section>}
  </div>
}
