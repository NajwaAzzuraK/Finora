export type Price = { date: string; close: number }
export type PriceData = { prices: Price[]; adjusted: boolean; skipped: number }
export type StockPoint = Price & {
  daily: number | null
  sma20: number | null
  sma50: number | null
  sma200: number | null
  drawdown: number
  cumulative: number
  rsi14: number | null
  macd: number | null
  macdSignal: number | null
  macdHistogram: number | null
  bollingerUpper: number | null
  bollingerMiddle: number | null
  bollingerLower: number | null
}

// Supports comma, semicolon or tab delimiters, quoted fields, BOM and CRLF.
function parseRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], field = '', quoted = false
  const push = () => { row.push(field.trim()); field = '' }
  const end = () => { push(); if (row.some(Boolean)) rows.push(row); row = [] }
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '"') {
      if (quoted && text[i + 1] === '"') { field += '"'; i++ }
      else if (quoted || !field.trim()) quoted = !quoted
      else throw Error('Unexpected quote in CSV.')
    } else if (!quoted && c === delimiter) push()
    else if (!quoted && (c === '\n' || c === '\r')) { end(); if (c === '\r' && text[i + 1] === '\n') i++ }
    else field += c
  }
  if (quoted) throw Error('Unclosed quoted field in CSV.')
  end()
  return rows
}

const normal = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

export function parsePrices(raw: string): PriceData {
  const text = raw.replace(/^\uFEFF/, '').trim()
  if (!text) throw Error('The file is empty.')
  if (text.length > 2_000_000) throw Error('CSV exceeds the 2 MB limit.')
  const first = text.split(/\r?\n/, 1)[0]
  const delimiter = first.includes('\t') ? '\t' : first.includes(';') ? ';' : ','
  const [header, ...rows] = parseRows(text, delimiter)
  const names = header.map(normal)
  const di = names.findIndex(x => x === 'date' || x === 'tanggal')
  const ai = names.findIndex(x => ['adjclose', 'adjustedclose'].includes(x))
  const ci = ai >= 0 ? ai : names.findIndex(x => ['close', 'closingprice', 'penutupan'].includes(x))
  if (di < 0 || ci < 0) throw Error('Use Date and Close headers (or Adj Close). Dates must be YYYY-MM-DD.')
  if (rows.length > 10000) throw Error('Use at most 10,000 price observations.')
  const map = new Map<string, Price>()
  let skipped = 0
  for (const row of rows) {
    const date = row[di] ?? '', rawValue = row[ci] ?? ''
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date || !/^\d+(?:\.\d+)?$/.test(rawValue)) { skipped++; continue }
    const close = Number(rawValue)
    if (!Number.isFinite(close) || close <= 0 || close > 1e12 || close < 1e-9) { skipped++; continue }
    if (map.has(date)) {
      if (map.get(date)!.close !== close) throw Error(`Conflicting prices on ${date}. Keep only one daily price.`)
      skipped++
      continue
    }
    map.set(date, { date, close })
  }
  const prices = [...map.values()].sort((a, b) => a.date.localeCompare(b.date))
  if (prices.length < 2) throw Error('At least two valid daily observations are required. Use decimal dots and no thousands separators.')
  return { prices, adjusted: ai >= 0, skipped }
}

function movingAverage(values: number[], end: number, period: number): number | null {
  if (end + 1 < period) return null
  const slice = values.slice(end + 1 - period, end + 1)
  return slice.reduce((sum, value) => sum + value, 0) / period
}

function emaSeries(values: number[], period: number): number[] {
  const alpha = 2 / (period + 1)
  const result = new Array<number>(values.length)
  let current = values[0]
  result[0] = current
  for (let i = 1; i < values.length; i++) {
    current = values[i] * alpha + current * (1 - alpha)
    result[i] = current
  }
  return result
}

function rsiSeries(prices: Price[], period = 14): Array<number | null> {
  const result: Array<number | null> = new Array(prices.length).fill(null)
  if (prices.length <= period) return result
  let gain = 0, loss = 0
  for (let i = 1; i <= period; i++) {
    const change = prices[i].close - prices[i - 1].close
    gain += Math.max(change, 0)
    loss += Math.max(-change, 0)
  }
  let averageGain = gain / period
  let averageLoss = loss / period
  const value = () => averageLoss === 0 ? (averageGain === 0 ? 50 : 100) : 100 - 100 / (1 + averageGain / averageLoss)
  result[period] = value()
  for (let i = period + 1; i < prices.length; i++) {
    const change = prices[i].close - prices[i - 1].close
    averageGain = (averageGain * (period - 1) + Math.max(change, 0)) / period
    averageLoss = (averageLoss * (period - 1) + Math.max(-change, 0)) / period
    result[i] = value()
  }
  return result
}

function macdSeries(prices: Price[]): { macd: Array<number | null>; signal: Array<number | null>; histogram: Array<number | null> } {
  const closes = prices.map(p => p.close)
  const fast = emaSeries(closes, 12)
  const slow = emaSeries(closes, 26)
  const macd: Array<number | null> = fast.map((value, i) => i < 25 ? null : value - slow[i])
  const signal: Array<number | null> = new Array(prices.length).fill(null)
  const histogram: Array<number | null> = new Array(prices.length).fill(null)
  const alpha = 2 / 10
  const seed: number[] = []
  let current: number | null = null
  for (let i = 0; i < macd.length; i++) {
    const value = macd[i]
    if (value === null) continue
    if (current === null) {
      seed.push(value)
      if (seed.length === 9) {
        current = seed.reduce((sum, x) => sum + x, 0) / seed.length
        signal[i] = current
      }
    } else {
      current = value * alpha + current * (1 - alpha)
      signal[i] = current
    }
    if (signal[i] !== null) histogram[i] = value - signal[i]!
  }
  return { macd, signal, histogram }
}

function bollingerSeries(prices: Price[], period = 20, deviations = 2) {
  return prices.map((_, i) => {
    if (i + 1 < period) return { middle: null, upper: null, lower: null }
    const values = prices.slice(i + 1 - period, i + 1).map(p => p.close)
    const mean = values.reduce((sum, value) => sum + value, 0) / period
    const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / period
    const standardDeviation = Math.sqrt(variance)
    return { middle: mean, upper: mean + deviations * standardDeviation, lower: mean - deviations * standardDeviation }
  })
}

export function analyzePrices(prices: Price[]) {
  if (prices.length < 2) throw Error('Need at least two prices.')
  const closes = prices.map(p => p.close)
  const rsi = rsiSeries(prices)
  const macd = macdSeries(prices)
  const bollinger = bollingerSeries(prices)
  let peak = prices[0].close, sum = 0
  const points: StockPoint[] = prices.map((p, i) => {
    peak = Math.max(peak, p.close)
    sum += p.close
    return {
      ...p,
      daily: i ? p.close / prices[i - 1].close - 1 : null,
      sma20: movingAverage(closes, i, 20),
      sma50: movingAverage(closes, i, 50),
      sma200: movingAverage(closes, i, 200),
      drawdown: p.close / peak - 1,
      cumulative: p.close / prices[0].close - 1,
      rsi14: rsi[i],
      macd: macd.macd[i],
      macdSignal: macd.signal[i],
      macdHistogram: macd.histogram[i],
      bollingerUpper: bollinger[i].upper,
      bollingerMiddle: bollinger[i].middle,
      bollingerLower: bollinger[i].lower,
    }
  })
  const returns = points.slice(1).map(p => p.daily!)
  const n = returns.length
  const mean = returns.reduce((a, b) => a + b, 0) / n
  const sd = n > 1 ? Math.sqrt(returns.reduce((s, r) => s + (r - mean) ** 2, 0) / (n - 1)) : null
  const last = points[points.length - 1]
  return {
    points, last, first: points[0], mean,
    volatility: sd === null ? null : sd * Math.sqrt(252),
    dailyVolatility: sd,
    maxDrawdown: Math.min(...points.map(p => p.drawdown)),
    positiveDays: returns.filter(r => r > 0).length / n,
    best: Math.max(...returns), worst: Math.min(...returns),
    averagePrice: sum / prices.length,
  }
}
