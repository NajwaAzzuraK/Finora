import { normalizeTicker } from './portfolio'
export type DividendReceipt = { id: string; ticker: string; date: string; net: number; note: string }
export type DividendEvent = { date: string; amount: number }
export type DividendSnapshot = { symbol: string; period: string; currency: 'IDR'; firstDate: string; lastDate: string; lastClose: number; events: DividendEvent[]; fetchedAt: string; source: string }
export const DIVIDEND_KEY = 'finora.private.dividendReceipts.v1'
export function validDay(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s
}
export function validateReceipts(raw: unknown): DividendReceipt[] {
  if (!Array.isArray(raw) || raw.length > 10000) throw Error('Invalid receipt list (maximum 10,000).')
  const rows = raw.map(r => {
    if (!r || typeof r.id !== 'string' || !r.id || typeof r.ticker !== 'string' || !validDay(r.date) || !Number.isSafeInteger(r.net) || r.net<=0 || r.net>1e12 || typeof r.note !== 'string' || r.note.length>200) throw Error('Invalid dividend receipt.')
    return { id:r.id as string, ticker:normalizeTicker(r.ticker), date:r.date, net:r.net as number, note:r.note as string }
  })
  if (new Set(rows.map(r=>r.id)).size!==rows.length) throw Error('Duplicate receipt ID.')
  return rows
}
export function validateSnapshot(raw: unknown, ticker: string, period: string): DividendSnapshot {
  const d = raw as DividendSnapshot
  if (!d || d.symbol!==ticker+'.JK' || d.period!==period || d.currency!=='IDR' || !validDay(d.firstDate) || !validDay(d.lastDate) || d.firstDate>d.lastDate || !Number.isFinite(d.lastClose) || d.lastClose<=0 || !Array.isArray(d.events) || !d.events.every(e=>e && validDay(e.date) && Number.isFinite(e.amount) && e.amount>0) || new Set(d.events.map(e=>e.date)).size!==d.events.length || typeof d.fetchedAt!=='string' || !Number.isFinite(Date.parse(d.fetchedAt))) throw Error('Unexpected dividend data response.')
  return d
}
export function dividendSummary(d: DividendSnapshot) {
  const annual: Record<string,number> = {}
  for (const e of d.events) annual[e.date.slice(0,4)]=(annual[e.date.slice(0,4)]??0)+e.amount
  const cutoff = new Date(Date.parse(d.lastDate)-365*86400000).toISOString().slice(0,10)
  // Require coverage of the first trading week of the 365-day lookback; otherwise unavailable.
  const covered = Date.parse(d.firstDate)<=Date.parse(cutoff)+7*86400000
  const trailing = covered ? d.events.filter(e=>e.date>cutoff && e.date<=d.lastDate).reduce((s,e)=>s+e.amount,0) : null
  return { annual:Object.entries(annual).sort(([a],[b])=>a.localeCompare(b)), trailing, yieldPct:trailing===null?null:100*trailing/d.lastClose }
}
