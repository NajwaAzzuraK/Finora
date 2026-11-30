import { analyzePrices, parsePrices } from './stockAnalytics'
export type ScreenRow = { ticker: string; name: string; pe: number|null; pb: number|null; roe: number|null; yieldPct: number|null; rsi: number|null; close: number|null; sma50: number|null; date: string|null; fetched: string|null; priceFetched: string|null; errors: string[] }
export type ScreenFilters = { pe: string; roe: string; rsiMin: string; rsiMax: string; above: boolean }
export const blankFilters: ScreenFilters = {pe:'',roe:'',rsiMin:'',rsiMax:'',above:false}
const numeric = (n:unknown):number|null => typeof n==='number' && Number.isFinite(n) ? n : null
export function tickers(input:string):string[] {
  const list=[...new Set(input.toUpperCase().split(/[\s,;]+/).filter(Boolean).map(s=>s.replace(/\.JK$/,'')))]
  if(!list.length || list.length>8 || list.some(s=>! /^[A-Z]{4}$/.test(s))) throw Error('Enter 1–8 valid four-letter IDX tickers, separated by spaces or commas.')
  return list
}
export function buildRow(ticker:string,f: any,p: any,errors:string[]):ScreenRow {
  const row:ScreenRow={ticker,name:'',pe:null,pb:null,roe:null,yieldPct:null,rsi:null,close:null,sma50:null,date:null,fetched:null,priceFetched:null,errors:[...errors]}
  if(f) {
    if(f.symbol!==ticker+'.JK'||!f.metrics||!Number.isFinite(Date.parse(f.fetchedAt))) row.errors.push('Invalid fundamentals response')
    else {row.name=typeof f.name==='string'?f.name:'';row.pe=numeric(f.metrics.trailingPE);row.pb=numeric(f.metrics.priceToBook);const roe=numeric(f.metrics.returnOnEquity);row.roe=roe===null?null:numeric(roe*100);const dy=numeric(f.trailingDividendYield);row.yieldPct=dy===null?null:numeric(dy*100);row.fetched=f.fetchedAt}
  }
  if(p) {try {if(p.symbol!==ticker+'.JK'||p.currency!=='IDR'||typeof p.csv!=='string'||!Number.isFinite(Date.parse(p.fetchedAt))) throw Error('Invalid price response');const data=parsePrices(p.csv);const a=analyzePrices(data.prices);row.rsi=a.last.rsi14;row.close=a.last.close;row.sma50=a.last.sma50;row.date=a.last.date;row.priceFetched=p.fetchedAt;if(data.skipped) row.errors.push(`${data.skipped} price rows skipped`)}catch(e){row.errors.push(e instanceof Error?e.message:'Invalid prices')}}
  return row
}
export function validateFilters(f:ScreenFilters) {
  for(const [key,raw] of Object.entries(f)) {if(key==='above'||raw==='')continue; const n=Number(raw);if(!Number.isFinite(n)||((key==='pe')&&n<=0)||(key.startsWith('rsi')&&(n<0||n>100)))throw Error('Use a positive P/E maximum, finite ROE, and RSI limits of 0–100.')}
  if(f.rsiMin!==''&&f.rsiMax!==''&&Number(f.rsiMin)>Number(f.rsiMax))throw Error('Minimum RSI cannot exceed maximum RSI.')
}
export function matches(r:ScreenRow,f:ScreenFilters):boolean {
  return (f.pe===''||(r.pe!==null&&r.pe>0&&r.pe<=Number(f.pe))) && (f.roe===''||(r.roe!==null&&r.roe>=Number(f.roe))) && (f.rsiMin===''||(r.rsi!==null&&r.rsi>=Number(f.rsiMin))) && (f.rsiMax===''||(r.rsi!==null&&r.rsi<=Number(f.rsiMax))) && (!f.above||(r.close!==null&&r.sma50!==null&&r.close>r.sma50))
}
