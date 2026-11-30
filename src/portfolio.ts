export type Holding = { ticker: string; lots: number; averageCost: number }
export type Quote = { ticker: string; price: number; date: string; fetchedAt: string }
export const PORTFOLIO_KEY = 'finora.private.portfolio.v1'
export function normalizeTicker(raw: string): string {
  const ticker = raw.trim().toUpperCase().replace(/\.JK$/, '')
  if (!/^[A-Z]{4}$/.test(ticker)) throw Error('Enter a four-letter IDX stock code, e.g. BBCA.')
  return ticker
}
export function validateHolding(raw: unknown): Holding {
  if (!raw || typeof raw !== 'object') throw Error('Invalid holding.')
  const h = raw as Holding
  if (typeof h.ticker !== 'string') throw Error('Invalid ticker.')
  const ticker = normalizeTicker(h.ticker)
  if (!Number.isSafeInteger(h.lots) || h.lots < 1 || h.lots > 10000000) throw Error('Lots must be a positive whole number (max 10,000,000).')
  if (!Number.isFinite(h.averageCost) || h.averageCost <= 0 || h.averageCost > 1e9) throw Error('Average cost per share must be positive (max IDR 1 billion).')
  if (!Number.isFinite(h.lots * 100 * h.averageCost) || h.lots * 100 * h.averageCost > Number.MAX_SAFE_INTEGER) throw Error('Position cost is too large.')
  return { ticker, lots: h.lots, averageCost: h.averageCost }
}
export function validatePortfolio(raw: unknown): Holding[] {
  if (!Array.isArray(raw) || raw.length > 30) throw Error('Portfolio must contain at most 30 holdings.')
  const holdings = raw.map(validateHolding)
  if (new Set(holdings.map(h => h.ticker)).size !== holdings.length) throw Error('Duplicate ticker. Keep one aggregate position per stock.')
  return holdings
}
export function calculatePortfolio(holdings: Holding[], quotes: Record<string, Quote>) {
  const rows = holdings.map(h => {
    const shares = h.lots * 100, cost = shares * h.averageCost
    const candidate = quotes[h.ticker]
    const quote = candidate && candidate.ticker === h.ticker && Number.isFinite(candidate.price) && candidate.price > 0 ? candidate : null
    const value = quote ? shares * quote.price : null
    const pnl = value === null ? null : value - cost
    return { ...h, shares, cost, quote, value, pnl, returnPct: pnl === null ? null : pnl / cost * 100 }
  })
  const cost = rows.reduce((s, r) => s + r.cost, 0)
  const priced = rows.filter(r => r.value !== null)
  const pricedCost = priced.reduce((s, r) => s + r.cost, 0)
  const partialValue = priced.reduce((s, r) => s + r.value!, 0)
  const complete = rows.length > 0 && priced.length === rows.length
  const value = complete ? partialValue : null
  const pnl = value === null ? null : value - cost
  return { rows, cost, pricedCount: priced.length, pricedCost, partialValue, complete, value, pnl, returnPct: pnl === null || cost === 0 ? null : pnl / cost * 100 }
}
