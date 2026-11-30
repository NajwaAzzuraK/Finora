import type { Price } from './stockAnalytics'

export type RiskSeries = { ticker: string; prices: Price[] }
export type RiskMonteCarlo = {
  paths: number
  horizonDays: number
  p05: number
  median: number
  p95: number
  probabilityOfLoss: number
  cvar05: number
  simulatedReturns: number[]
}
export type RiskResult = {
  symbols: string[]
  weights: number[]
  dates: string[]
  observations: number
  portfolioReturns: number[]
  annualizedReturn: number
  annualizedArithmeticReturn: number
  annualizedVolatility: number
  dailyVolatility: number
  sharpe: number | null
  sortino: number | null
  var95: number
  var99: number
  cvar95: number
  cvar99: number
  maxDrawdown: number
  correlation: Array<Array<number | null>>
  annualizedCovariance: number[][]
  averagePairwiseCorrelation: number | null
  monteCarlo: RiskMonteCarlo
}

const TRADING_DAYS = 252
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)

function sampleMean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function sampleVariance(values: number[]): number {
  if (values.length < 2) return 0
  const mean = sampleMean(values)
  return values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1)
}

function quantile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b)
  const position = (sorted.length - 1) * p
  const lower = Math.floor(position), upper = Math.ceil(position)
  if (lower === upper) return sorted[lower]
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower)
}

function meanTailLoss(values: number[], cutoff: number): number {
  const tail = values.filter(value => value <= cutoff)
  return Math.max(0, -sampleMean(tail.length ? tail : [cutoff]))
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return (state + 1) / 4294967297
  }
}

function monteCarlo(meanDaily: number, sdDaily: number, returns: number[], symbols: string[]): RiskMonteCarlo {
  const paths = 10000, horizonDays = TRADING_DAYS
  let seed = 2166136261
  for (const char of symbols.join('|')) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619) >>> 0
  for (const value of returns.slice(-32)) seed = Math.imul(seed ^ Math.round((value + 1) * 1e8), 16777619) >>> 0
  const random = seededRandom(seed)
  const simulatedReturns: number[] = []
  for (let path = 0; path < paths; path++) {
    let wealth = 1
    for (let day = 0; day < horizonDays; day++) {
      const u1 = Math.max(random(), 1e-12), u2 = random()
      const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2)
      const dailyReturn = Math.max(-0.99, meanDaily + sdDaily * z)
      wealth *= 1 + dailyReturn
    }
    simulatedReturns.push(wealth - 1)
  }
  simulatedReturns.sort((a, b) => a - b)
  const p05 = quantile(simulatedReturns, 0.05)
  const tail = simulatedReturns.filter(value => value <= p05)
  return {
    paths, horizonDays, p05, median: quantile(simulatedReturns, 0.5),
    p95: quantile(simulatedReturns, 0.95),
    probabilityOfLoss: simulatedReturns.filter(value => value < 0).length / paths,
    cvar05: sampleMean(tail), simulatedReturns,
  }
}

export function deriveMarketValueWeights(series: RiskSeries[], shares: number[]): { weights: number[]; marketValue: number; asOf: string; latestPrices: number[] } {
  if (!series.length || series.length !== shares.length) throw Error('Portfolio holdings and market data do not match.')
  const maps = series.map(item => new Map(item.prices.map(point => [point.date, point.close])))
  const commonDates = [...maps[0].keys()].filter(date => maps.every(map => map.has(date))).sort()
  if (commonDates.length < 2) throw Error('The holdings do not have enough overlapping trading dates.')
  const asOf = commonDates[commonDates.length - 1]
  const latestPrices = maps.map(map => map.get(asOf)!)
  const values = latestPrices.map((price, i) => price * shares[i])
  const marketValue = values.reduce((sum, value) => sum + value, 0)
  if (!finite(marketValue) || marketValue <= 0 || values.some(value => !finite(value) || value < 0)) throw Error('Could not calculate positive portfolio market value.')
  return { weights: values.map(value => value / marketValue), marketValue, asOf, latestPrices }
}

export function calculateRisk(series: RiskSeries[], weights: number[], riskFreeRateAnnual: number): RiskResult {
  if (!Array.isArray(series) || series.length < 1 || series.length > 20) throw Error('Use between 1 and 20 stock series.')
  if (series.length !== weights.length) throw Error('Each stock needs exactly one portfolio weight.')
  if (!finite(riskFreeRateAnnual) || riskFreeRateAnnual < 0 || riskFreeRateAnnual > 1) throw Error('Risk-free rate must be between 0% and 100%.')
  const symbols = series.map(item => item.ticker)
  if (new Set(symbols).size !== symbols.length) throw Error('Duplicate stock tickers are not allowed.')
  const weightTotal = weights.reduce((sum, value) => sum + value, 0)
  if (weights.some(value => !finite(value) || value < 0) || Math.abs(weightTotal - 1) > 0.0005) throw Error('Portfolio weights must be non-negative and add up to 100%.')

  const maps = series.map(item => {
    if (!Array.isArray(item.prices) || item.prices.length < 2) throw Error(`Insufficient price history for ${item.ticker}.`)
    return new Map(item.prices.map(point => [point.date, point.close]))
  })
  const dates = [...maps[0].keys()].filter(date => maps.every(map => map.has(date))).sort()
  if (dates.length < 31) throw Error('At least 30 aligned daily returns are required. Try a longer history period or fewer tickers.')
  const assetReturns = maps.map(map => dates.slice(1).map((date, index) => map.get(date)! / map.get(dates[index])! - 1))
  const observations = dates.length - 1
  const portfolioReturns = Array.from({ length: observations }, (_, i) => assetReturns.reduce((sum, values, j) => sum + values[i] * weights[j], 0))
  if (portfolioReturns.some(value => !finite(value) || value <= -1)) throw Error('Invalid portfolio return found in aligned price history.')

  const meanDaily = sampleMean(portfolioReturns)
  const dailyVariance = sampleVariance(portfolioReturns)
  const dailyVolatility = Math.sqrt(dailyVariance)
  const annualizedArithmeticReturn = meanDaily * TRADING_DAYS
  const annualizedVolatility = dailyVolatility * Math.sqrt(TRADING_DAYS)
  const compounded = portfolioReturns.reduce((wealth, value) => wealth * (1 + value), 1)
  const annualizedReturn = compounded > 0 ? Math.pow(compounded, TRADING_DAYS / observations) - 1 : -1
  const riskFreeDaily = riskFreeRateAnnual / TRADING_DAYS
  const sharpe = annualizedVolatility > 0 ? (annualizedArithmeticReturn - riskFreeRateAnnual) / annualizedVolatility : null
  const downsideSquared = portfolioReturns.reduce((sum, value) => sum + Math.min(value - riskFreeDaily, 0) ** 2, 0) / observations
  const downsideDeviationAnnual = Math.sqrt(downsideSquared * TRADING_DAYS)
  const sortino = downsideDeviationAnnual > 0 ? (annualizedArithmeticReturn - riskFreeRateAnnual) / downsideDeviationAnnual : null

  const q05 = quantile(portfolioReturns, 0.05), q01 = quantile(portfolioReturns, 0.01)
  const var95 = Math.max(0, -q05), var99 = Math.max(0, -q01)
  const cvar95 = meanTailLoss(portfolioReturns, q05), cvar99 = meanTailLoss(portfolioReturns, q01)

  let wealth = 1, peak = 1, maxDrawdown = 0
  for (const value of portfolioReturns) {
    wealth *= 1 + value
    peak = Math.max(peak, wealth)
    maxDrawdown = Math.min(maxDrawdown, wealth / peak - 1)
  }

  const means = assetReturns.map(sampleMean)
  const variances = assetReturns.map(sampleVariance)
  const covariance = assetReturns.map((left, i) => assetReturns.map((right, j) => {
    if (observations < 2) return 0
    let sum = 0
    for (let k = 0; k < observations; k++) sum += (left[k] - means[i]) * (right[k] - means[j])
    return sum / (observations - 1)
  }))
  const annualizedCovariance = covariance.map(row => row.map(value => value * TRADING_DAYS))
  const correlation = covariance.map((row, i) => row.map((value, j) => {
    const denominator = Math.sqrt(variances[i] * variances[j])
    return denominator > 0 ? Math.max(-1, Math.min(1, value / denominator)) : (i === j ? 1 : null)
  }))
  const pairwise = correlation.flatMap((row, i) => row.filter((value, j): value is number => j > i && value !== null))
  const averagePairwiseCorrelation = pairwise.length ? sampleMean(pairwise) : null

  return {
    symbols, weights, dates, observations, portfolioReturns,
    annualizedReturn, annualizedArithmeticReturn, annualizedVolatility, dailyVolatility,
    sharpe, sortino, var95, var99, cvar95, cvar99, maxDrawdown,
    correlation, annualizedCovariance, averagePairwiseCorrelation,
    monteCarlo: monteCarlo(meanDaily, dailyVolatility, portfolioReturns, symbols),
  }
}

export function latestAlignedPrices(series: RiskSeries[]): { asOf: string; latestPrices: number[] } {
  if (!series.length) throw Error('Add at least one stock.')
  const maps = series.map(item => new Map(item.prices.map(point => [point.date, point.close])))
  const commonDates = [...maps[0].keys()].filter(date => maps.every(map => map.has(date))).sort()
  if (!commonDates.length) throw Error('The selected stocks have no common trading date.')
  const asOf = commonDates[commonDates.length - 1]
  return { asOf, latestPrices: maps.map(map => map.get(asOf)!) }
}
