import { MARKET_API } from './marketApi'
import { useEffect, useMemo, useState } from 'react'
import { analyzePrices, parsePrices } from './stockAnalytics'
import type { PriceData, StockPoint } from './stockAnalytics'

const pct = (v: number | null) => v === null ? '—' : `${(v * 100).toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}%`
const num = (v: number | null) => v === null ? '—' : v.toLocaleString('en-US', { maximumFractionDigits: 4 })
type ChartKey = Exclude<keyof StockPoint, 'date'>
type ChartSeries = { key: ChartKey; label: string; color: string }
type ReferenceLine = { value: number; label: string; color: string }

function PriceChart({
  points, series, percent = false, fixedRange, referenceLines = [],
}: {
  points: StockPoint[]
  series: ChartSeries[]
  percent?: boolean
  fixedRange?: [number, number]
  referenceLines?: ReferenceLine[]
}) {
  const w = 760, h = 250, left = 78, right = 15, top = 18, bottom = 37
  const values = points.flatMap(p => series.map(s => p[s.key]).filter((v): v is number => v !== null && Number.isFinite(v)))
  if (!values.length) return <p className="empty">Not enough observations to calculate this indicator yet.</p>
  let min = fixedRange?.[0] ?? Math.min(...values)
  let max = fixedRange?.[1] ?? Math.max(...values)
  if (!fixedRange && percent) { min = Math.min(min, 0); max = Math.max(max, 0) }
  if (min === max) { min -= Math.max(Math.abs(min) * .01, .0001); max += Math.max(Math.abs(max) * .01, .0001) }
  const x = (i: number) => left + i / Math.max(points.length - 1, 1) * (w - left - right)
  const y = (v: number) => top + (max - v) / (max - min) * (h - top - bottom)
  const ticks = Array.from({ length: 5 }, (_, i) => min + (max - min) * i / 4)
  const dates = [...new Set([0, Math.floor((points.length - 1) / 3), Math.floor(2 * (points.length - 1) / 3), points.length - 1])]
  return <>
    <div className="forecast-chart-scroll">
      <svg className="forecast-chart" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={series.map(s => s.label).join(', ') + ' chart'}>
        {ticks.map(t => <g key={t}>
          <line x1={left} x2={w - right} y1={y(t)} y2={y(t)} stroke="#334155" strokeDasharray="4 4" />
          <text x={left - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#94a3b8">{percent ? pct(t) : num(t)}</text>
        </g>)}
        {referenceLines.map(line => <g key={`${line.label}-${line.value}`}>
          <line x1={left} x2={w - right} y1={y(line.value)} y2={y(line.value)} stroke={line.color} strokeDasharray="6 5" strokeWidth="1.5" />
          <text x={w - right - 4} y={y(line.value) - 5} textAnchor="end" fontSize="10" fill={line.color}>{line.label}</text>
        </g>)}
        {series.map(s => {
          const coords = points.flatMap((p, i) => p[s.key] === null ? [] : [`${x(i)},${y(p[s.key]!)}`])
          return <polyline key={s.key} points={coords.join(' ')} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" />
        })}
        {dates.map(i => <text key={i} x={x(i)} y={h - 12} textAnchor={i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'} fill="#94a3b8" fontSize="11">{points[i].date}</text>)}
      </svg>
    </div>
    <div className="legend">{series.map(s => <span key={s.key}><i style={{ background: s.color }} />{s.label}</span>)}</div>
  </>
}

export default function StockPanel({ active = true }: { active?: boolean }) {
  const [dataset, setDataset] = useState<PriceData | null>(null)
  const [ticker, setTicker] = useState('')
  const [currency, setCurrency] = useState('IDR')
  const [source, setSource] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [windowSize, setWindowSize] = useState('all')
  const [symbol, setSymbol] = useState('BBCA')
  const [period, setPeriod] = useState('1y')
  const [auto, setAuto] = useState(true)
  const [request, setRequest] = useState<{ symbol: string; period: string } | null>(null)
  const [marketInfo, setMarketInfo] = useState<{ symbol: string; currency: string; fetchedAt: string; period: string } | null>(null)
  const [fileLabel, setFileLabel] = useState({ ticker: '', currency: 'IDR' })
  const [marketBusy, setMarketBusy] = useState(false)

  useEffect(() => {
    if (!active || !request) { setMarketBusy(false); return }
    let stopped = false
    let controller: AbortController | null = null
    async function fetchMarket() {
      if (stopped || controller) return
      const c = new AbortController()
      controller = c
      setMarketBusy(true)
      setError('')
      const timeout = window.setTimeout(() => c.abort(), 45000)
      try {
        const response = await fetch(MARKET_API + '/api/prices?' + new URLSearchParams(request!), { signal: c.signal })
        if (!response.ok) {
          const body = await response.json().catch(() => ({}))
          throw Error(typeof body.detail === 'string' ? body.detail : `HTTP ${response.status}`)
        }
        const body = await response.json()
        if (typeof body.csv !== 'string' || typeof body.symbol !== 'string' || body.currency !== 'IDR' || !Number.isFinite(Date.parse(body.fetchedAt))) throw Error('Invalid market response.')
        const data = parsePrices(body.csv)
        if (stopped) return
        setDataset(data)
        setMarketInfo({ symbol: body.symbol, currency: body.currency, fetchedAt: body.fetchedAt, period: body.period })
        setSource('Yahoo Finance / yfinance')
        setWindowSize('all')
      } catch (e) {
        if (!stopped) setError((e instanceof Error ? e.message : String(e)) + ' — Check that the Python backend is running on port 8000. Previously loaded data is unchanged.')
      } finally {
        window.clearTimeout(timeout)
        controller = null
        if (!stopped) setMarketBusy(false)
      }
    }
    void fetchMarket()
    const interval = auto ? window.setInterval(() => { if (document.visibilityState === 'visible') void fetchMarket() }, 300000) : undefined
    return () => {
      stopped = true
      controller?.abort()
      if (interval !== undefined) window.clearInterval(interval)
    }
  }, [request, auto, active])

  const displayTicker = marketInfo?.symbol || fileLabel.ticker || 'Imported security'
  const displayCurrency = marketInfo?.currency || fileLabel.currency
  const result = useMemo(() => dataset ? analyzePrices(dataset.prices) : null, [dataset])
  const visible = result ? (windowSize === 'all' ? result.points : result.points.slice(-Number(windowSize))) : []

  async function load(file: File) {
    setRequest(null)
    setLoading(true)
    setError('')
    try {
      if (file.size > 2_000_000) throw Error('File exceeds 2 MB.')
      const data = parsePrices(await file.text())
      setDataset(data)
      setMarketInfo(null)
      setFileLabel({ ticker: ticker.trim(), currency })
      setSource(file.name)
      setWindowSize('all')
    } catch (e) {
      setError((e instanceof Error ? e.message : String(e)) + ' Existing imported data is unchanged.')
    } finally {
      setLoading(false)
    }
  }

  const latest = result?.last
  const rsiLabel = latest?.rsi14 === null || latest?.rsi14 === undefined
    ? 'Requires at least 15 observations'
    : latest.rsi14 >= 70 ? 'Above 70 · higher-momentum zone' : latest.rsi14 <= 30 ? 'Below 30 · lower-momentum zone' : 'Between 30 and 70 · middle range'
  const macdLabel = latest?.macdHistogram === null || latest?.macdHistogram === undefined
    ? 'Requires more history for signal line'
    : latest.macdHistogram > 0 ? 'MACD above signal line' : latest.macdHistogram < 0 ? 'MACD below signal line' : 'MACD equals signal line'
  const bollingerLabel = latest?.bollingerUpper === null || latest?.bollingerUpper === undefined
    ? 'Requires 20 observations'
    : latest.close > latest.bollingerUpper ? 'Close above upper band' : latest.close < latest.bollingerLower! ? 'Close below lower band' : 'Close within the bands'
  const sma200Label = latest?.sma200 === null || latest?.sma200 === undefined
    ? 'Requires 200 observations'
    : latest.close >= latest.sma200 ? 'Close above SMA200' : 'Close below SMA200'

  return <div className="analytics-page stock-page">
    <section className="card analytics-intro">
      <div className="eyebrow">MARKET DATA LAB · AUTOMATIC MARKET DATA</div>
      <h2>Stock Market Analytics</h2>
      <p className="muted">Fetch IDX daily prices automatically from Yahoo Finance through the local Python backend. CSV remains available as a fallback. No data is sent to Google Sheets.</p>
      <div className="form-grid">
        <label>IDX ticker<input maxLength={12} value={symbol} onChange={e => setSymbol(e.target.value.toUpperCase())} placeholder="BBCA or ^JKSE" /></label>
        <label>History period<select value={period} onChange={e => setPeriod(e.target.value)}>{[['1mo', '1 month'], ['3mo', '3 months'], ['6mo', '6 months'], ['1y', '1 year'], ['5y', '5 years']].map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
        <label><input type="checkbox" style={{ width: 'auto', justifySelf: 'start' }} checked={auto} onChange={e => setAuto(e.target.checked)} /> Auto refresh every 5 minutes</label>
      </div>
      <div className="actions">
        <button disabled={loading || marketBusy || !symbol.trim()} onClick={() => setRequest({ symbol: symbol.trim(), period })}>{marketBusy ? 'Fetching…' : 'Fetch Market Data'}</button>
        <button className="secondary" disabled={!request} onClick={() => setRequest(null)}>Stop updates</button>
      </div>
      {request && <p className="muted">Selected request: {request.symbol} · {request.period}. {auto ? 'Refresh while Stock Market is open and browser tab visible.' : 'Manual refresh only.'}</p>}
      {marketInfo && <p className="muted">Loaded: {marketInfo.symbol} · {marketInfo.period} · Fetched {new Date(marketInfo.fetchedAt).toLocaleString()} (request time, not exchange timestamp). Daily latest bar may be incomplete or delayed.</p>}
      <details><summary>CSV fallback</summary><div className="form-grid">
        <label>Ticker (your label)<input maxLength={24} placeholder="e.g. BBCA" value={ticker} onChange={e => setTicker(e.target.value.toUpperCase())} /></label>
        <label>Currency (label only)<select value={currency} onChange={e => setCurrency(e.target.value)}><option>IDR</option><option>USD</option><option>SGD</option><option>Other</option></select></label>
        <label>Historical CSV<input type="file" accept=".csv,.tsv,.txt,text/csv" disabled={loading || marketBusy} onChange={e => { const file = e.target.files?.[0]; if (file) void load(file); e.target.value = '' }} /></label>
      </div></details>
      {loading && <p role="status">Reading CSV…</p>}
      {error && <p className="warning" role="alert">{error}</p>}
      <details><summary>CSV format & data requirements</summary><p className="muted">Required: Date, Close (or Adj Close). Use ISO dates, plain positive numbers with decimal dots, no thousands separators, one observation per trading session, one ticker and one currency. Adjusted close is used if present. Sort order is handled automatically. No fabricated prices. Market fetch is daily, not a live quote feed.</p><pre>Date,Close{'\n'}YYYY-MM-DD,closing_price</pre></details>
      {dataset && <div className="actions"><span className="muted">{source} · {dataset.prices.length} observations · {dataset.adjusted ? 'Adjusted close' : 'Close'} · {dataset.skipped} skipped/duplicate rows</span><button className="secondary" disabled={loading} onClick={() => { setRequest(null); setDataset(null); setMarketInfo(null); setSource(''); setError('') }}>Clear data</button></div>}
      {dataset && dataset.skipped > 0 && <p className="warning">Some rows were invalid or identical duplicates and were excluded. Verify the source before interpreting returns.</p>}
    </section>

    {!result ? <section className="card"><p className="empty">No market data loaded. Enter an IDX ticker and click Fetch Market Data, or import a CSV.</p></section> : <>
      <section className="card"><div className="section-head"><div><h3>{displayTicker} · {displayCurrency}</h3><p className="muted">{result.first.date} to {result.last.date} · daily historical series, not a real-time quote</p></div></div></section>
      <section className="analytics-kpis">
        {[
          { label: 'Latest daily price', value: `${displayCurrency} ${num(result.last.close)}`, note: result.last.date },
          { label: 'Period price return', value: pct(result.last.cumulative), note: 'Last / first − 1' },
          { label: 'Annualized volatility', value: pct(result.volatility), note: 'Sample daily SD × √252' },
          { label: 'Maximum drawdown', value: pct(result.maxDrawdown), note: 'Largest peak-to-trough decline' },
        ].map(k => <div className="card analytics-kpi" key={k.label}><small>{k.label}</small><strong>{k.value}</strong><span>{k.note}</span></div>)}
      </section>

      <section className="card">
        <div className="section-head"><div><h3>Price & moving averages</h3><p className="muted">SMA20, SMA50 and SMA200 require 20, 50 and 200 daily observations respectively.</p></div>
          <label className="month-label">Chart range<select value={windowSize} onChange={e => setWindowSize(e.target.value)}><option value="all">All observations</option><option value="90">Last 90</option><option value="30">Last 30</option></select></label>
        </div>
        <PriceChart points={visible} series={[{ key: 'close', label: 'Close', color: '#34d399' }, { key: 'sma20', label: 'SMA20', color: '#60a5fa' }, { key: 'sma50', label: 'SMA50', color: '#fbbf24' }, { key: 'sma200', label: 'SMA200', color: '#c084fc' }]} />
      </section>

      <section className="card">
        <div className="section-head"><div><h3>Advanced technical analysis</h3><p className="muted">Calculated from the loaded daily closing-price series. These are descriptive indicators, not buy or sell recommendations.</p></div></div>
        <div className="analytics-kpis">
          <div className="card analytics-kpi"><small>RSI · 14</small><strong>{num(latest?.rsi14 ?? null)}</strong><span>{rsiLabel}</span></div>
          <div className="card analytics-kpi"><small>MACD · 12, 26, 9</small><strong>{num(latest?.macd ?? null)}</strong><span>{macdLabel}</span></div>
          <div className="card analytics-kpi"><small>Bollinger Bands · 20, 2σ</small><strong>{latest?.bollingerLower !== null && latest?.bollingerLower !== undefined ? `${num(latest.bollingerLower)} – ${num(latest.bollingerUpper)}` : '—'}</strong><span>{bollingerLabel}</span></div>
          <div className="card analytics-kpi"><small>Long-term trend · SMA200</small><strong>{num(latest?.sma200 ?? null)}</strong><span>{sma200Label}</span></div>
        </div>
        <p className="analytics-footnote">RSI uses Wilder smoothing (14 sessions). MACD is EMA12 minus EMA26 with an EMA9 signal line. Bollinger Bands use a 20-session simple average plus/minus two population standard deviations. SMA200 is the 200-session simple moving average. Indicators are unavailable until sufficient observations exist.</p>
      </section>

      <div className="analytics-grid">
        <section className="card"><h3>Relative Strength Index (RSI 14)</h3><p className="muted">Reference levels at 30 and 70. The range filter controls the displayed observations.</p>
          <PriceChart points={visible} series={[{ key: 'rsi14', label: 'RSI 14', color: '#38bdf8' }]} fixedRange={[0, 100]} referenceLines={[{ value: 30, label: '30', color: '#fbbf24' }, { value: 70, label: '70', color: '#fb7185' }]} />
        </section>
        <section className="card"><h3>MACD (12, 26, 9)</h3><p className="muted">MACD line, signal line and histogram. A positive histogram means MACD is above its signal line.</p>
          <PriceChart points={visible} series={[{ key: 'macd', label: 'MACD', color: '#34d399' }, { key: 'macdSignal', label: 'Signal', color: '#fbbf24' }, { key: 'macdHistogram', label: 'Histogram', color: '#60a5fa' }]} referenceLines={[{ value: 0, label: 'Zero', color: '#94a3b8' }]} />
        </section>
      </div>

      <section className="card"><h3>Bollinger Bands (20, 2σ)</h3><p className="muted">Closing price compared with the upper, middle and lower volatility bands.</p>
        <PriceChart points={visible} series={[{ key: 'close', label: 'Close', color: '#f8fafc' }, { key: 'bollingerUpper', label: 'Upper band', color: '#fbbf24' }, { key: 'bollingerMiddle', label: 'Middle band', color: '#60a5fa' }, { key: 'bollingerLower', label: 'Lower band', color: '#a78bfa' }]} />
      </section>

      <div className="analytics-grid">
        <section className="card"><h3>Cumulative return</h3><p className="muted">Relative to first imported price.</p><PriceChart points={visible} percent series={[{ key: 'cumulative', label: 'Cumulative return', color: '#34d399' }]} /></section>
        <section className="card"><h3>Drawdown</h3><p className="muted">Relative to running peak across the full dataset.</p><PriceChart points={visible} percent series={[{ key: 'drawdown', label: 'Drawdown', color: '#fb7185' }]} /></section>
      </div>

      <section className="card"><h3>Return statistics</h3><div className="table-wrapper"><table><thead><tr><th>Metric</th><th>Value</th></tr></thead><tbody>
        {[
          ['Average daily return', pct(result.mean)], ['Daily volatility', pct(result.dailyVolatility)], ['Positive sessions', pct(result.positiveDays)],
          ['Best daily return', pct(result.best)], ['Worst daily return', pct(result.worst)], ['Latest SMA20', num(result.last.sma20)],
          ['Latest SMA50', num(result.last.sma50)], ['Latest SMA200', num(result.last.sma200)], ['Latest RSI14', num(result.last.rsi14)],
          ['Latest MACD', num(result.last.macd)], ['MACD signal', num(result.last.macdSignal)], ['MACD histogram', num(result.last.macdHistogram)],
          ['Bollinger upper', num(result.last.bollingerUpper)], ['Bollinger middle', num(result.last.bollingerMiddle)], ['Bollinger lower', num(result.last.bollingerLower)],
        ].map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}
      </tbody></table></div><p className="analytics-footnote">Assumes consecutive daily trading observations and 252 sessions per year. Missing sessions are not imputed; irregular sampling invalidates daily volatility interpretation. Unadjusted prices exclude dividends and may be distorted by corporate actions; adjusted prices reflect only adjustments supplied by your provider. Historical statistics and technical indicators are not forecasts or trading signals.</p></section>

      <section className="card"><h3>Recent historical observations</h3><div className="table-wrapper"><table><thead><tr>{['Date', 'Close', 'Daily return', 'SMA20', 'SMA50', 'SMA200', 'RSI14', 'MACD', 'MACD signal', 'MACD hist.'].map(x => <th key={x}>{x}</th>)}</tr></thead><tbody>
        {result.points.slice(-30).reverse().map(p => <tr key={p.date}><td>{p.date}</td><td>{num(p.close)}</td><td>{pct(p.daily)}</td><td>{num(p.sma20)}</td><td>{num(p.sma50)}</td><td>{num(p.sma200)}</td><td>{num(p.rsi14)}</td><td>{num(p.macd)}</td><td>{num(p.macdSignal)}</td><td>{num(p.macdHistogram)}</td></tr>)}
      </tbody></table></div></section>
    </>}
    <footer>Finora V4.2 · Advanced technical analysis · Daily market data · No orders or recommendations</footer>
  </div>
}
