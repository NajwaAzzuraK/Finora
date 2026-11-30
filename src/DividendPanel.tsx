import { MARKET_API } from './marketApi'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { normalizeTicker } from './portfolio'
import { DIVIDEND_KEY, validateReceipts, validateSnapshot, dividendSummary } from './dividendTracker'
import type { DividendReceipt, DividendSnapshot } from './dividendTracker'
const money=(n:number)=>'Rp '+n.toLocaleString('id-ID',{maximumFractionDigits:4})
const today=()=>{const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const v=(t:string)=>parts.find(p=>p.type===t)?.value??'';return `${v('year')}-${v('month')}-${v('day')}`} 
function initialReceipts(){try{return {rows:validateReceipts(JSON.parse(localStorage.getItem(DIVIDEND_KEY)??'[]')),error:''}}catch{return {rows:[] as DividendReceipt[],error:'Saved receipts cannot be read. Editing disabled to protect your data.'}}}
export default function DividendPanel(){
 const [initial]=useState(initialReceipts)
 const [rows,setRows]=useState(initial.rows)
 const [symbol,setSymbol]=useState('BBCA')
 const [period,setPeriod]=useState('5y')
 const [data,setData]=useState<DividendSnapshot|null>(null)
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const [receiptError,setReceiptError]=useState(initial.error)
 const [notice,setNotice]=useState('')
 const [edit,setEdit]=useState<string|null>(null)
 const [receiptTicker,setReceiptTicker]=useState('BBCA')
 const [date,setDate]=useState(today)
 const [net,setNet]=useState('')
 const [note,setNote]=useState('')
 const [year,setYear]=useState('All')
 const pending=useRef<AbortController|null>(null)
 useEffect(()=>()=>{const c=pending.current;pending.current=null;c?.abort()},[])
 async function load(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(busy)return
  let ticker:string;try{ticker=normalizeTicker(symbol)}catch(err){setError((err as Error).message);return}
  const controller=new AbortController();pending.current=controller;setBusy(true);setError('');setData(null)
  const timer=window.setTimeout(()=>controller.abort(),45000)
  try{
   const res=await fetch(MARKET_API + '/api/dividends?'+new URLSearchParams({symbol:ticker,period}),{signal:controller.signal})
   const body=await res.json().catch(()=>null)
   if(!res.ok)throw Error(res.status===404?'Dividend endpoint missing. Restart the updated Python backend.':typeof body?.detail==='string'?body.detail:`HTTP ${res.status}`)
   const result=validateSnapshot(body,ticker,period)
   if(pending.current===controller&&!controller.signal.aborted)setData(result)
  }catch(err){if(pending.current===controller)setError(controller.signal.aborted?'Request timed out. Retry.':`${err instanceof Error?err.message:'Request failed'} Check backend on port 8000.`)}
  finally{window.clearTimeout(timer);if(pending.current===controller){pending.current=null;setBusy(false)}}
 }
 function commit(next:DividendReceipt[]){
  if(initial.error)return false
  try{const validated=validateReceipts(next);localStorage.setItem(DIVIDEND_KEY,JSON.stringify(validated));setRows(validated);setReceiptError('');return true}catch(err){setReceiptError(`Could not save: ${err instanceof Error?err.message:'storage error'}`);return false}
 }
 function reset(){setEdit(null);setNet('');setNote('');setDate(today())}
 function save(e:FormEvent<HTMLFormElement>){e.preventDefault();setNotice('');try{
  const row={id:edit??(globalThis.crypto?.randomUUID?.()??`${Date.now()}-${Math.random()}`),ticker:normalizeTicker(receiptTicker),date,net:Number(net),note:note.trim()}
  if(date>today())throw Error('Receipt date cannot be in the future.')
  if(commit(edit?rows.map(r=>r.id===edit?row:r):[...rows,row])){setNotice(edit?'Receipt updated locally.':'Receipt saved locally.');reset()}
 }catch(err){setReceiptError((err as Error).message)}}
 function remove(row:DividendReceipt){if(window.confirm(`Delete receipt ${row.ticker} ${money(row.net)} on ${row.date}?`)&&commit(rows.filter(r=>r.id!==row.id))){if(edit===row.id)reset();setNotice('Receipt removed locally.')}}
 function exportBackup(){const url=URL.createObjectURL(new Blob([JSON.stringify(rows,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='finora-dividend-receipts.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
 async function restore(file:File){if(initial.error)return;try{if(file.size>5e6)throw Error('Backup too large.');const next=validateReceipts(JSON.parse(await file.text()));if(window.confirm(`Replace all ${rows.length} local dividend receipts with ${next.length} backup receipts?`)&&commit(next)){reset();setNotice('Backup restored.')}}catch(err){setReceiptError((err as Error).message)}}
 const summary=data?dividendSummary(data):null
 const years=[...new Set(rows.map(r=>r.date.slice(0,4)))].sort().reverse()
 const shown=rows.filter(r=>year==='All'||r.date.startsWith(year+'-')).sort((a,b)=>b.date.localeCompare(a.date))
 return <div className="mapped-dashboard"><section className="card sheets-card"><div className="eyebrow">MARKET DATA LAB · DIVIDENDS</div><h1>Dividend Tracker</h1><p className="muted">Historical distributions per share, and a separate local ledger of cash actually received.</p><form onSubmit={load}><div className="form-grid"><label>IDX ticker<input required maxLength={7} value={symbol} onChange={e=>setSymbol(e.target.value.toUpperCase())}/></label><label>History period<select value={period} onChange={e=>setPeriod(e.target.value)}><option value="1y">1 year</option><option value="5y">5 years</option></select></label></div><button className="primary" disabled={busy}>{busy?'Loading…':'Fetch Dividend History'}</button></form>{error&&<p role="alert" className="warning">{error}</p>}<p className="muted">Yahoo Finance / yfinance · on demand · cache up to 5 minutes. Dates are provider event dates (typically ex-dividend), not payment dates. Values may be adjusted for splits. Verify with official disclosures.</p></section>
 {data&&summary&&<><section className="card"><h3>{data.symbol} · IDR</h3><p className="muted">Price coverage: {data.firstDate} to {data.lastDate}. Fetched {new Date(data.fetchedAt).toLocaleString('id-ID')}.</p><div className="kpi-grid">{[{label:'Latest daily close',value:money(data.lastClose)},{label:'Reported DPS · trailing 365 days',value:summary.trailing===null?'—':money(summary.trailing)},{label:'Historical yield estimate',value:summary.yieldPct===null?'—':summary.yieldPct.toFixed(2)+'%'},{label:'Reported events',value:String(data.events.length)}].map(k=><div className="card kpi-card" key={k.label}><p>{k.label}</p><h2>{k.value}</h2></div>)}</div><p className="muted">Yield = reported distributions in prior 365 days / latest available daily close. Requires approximately one year of price coverage. Not a future payout forecast. Missing corporate actions can understate totals.</p></section><section className="card"><h3>Reported dividends by calendar year</h3><p className="muted">First and last years may be partial. Only years with reported distributions are shown.</p>{summary.annual.length?summary.annual.map(([y,v])=><div className="expense-item" key={y}><div className="expense-label"><span>{y}</span><span>{money(v)} / share</span></div><div className="progress-track"><div className="progress-fill" style={{width:`${100*v/Math.max(...summary.annual.map(a=>a[1]))}%`}}/></div></div>):<p className="empty">No distributions reported for this interval. This is not proof of no dividend.</p>}</section><section className="card"><h3>Dividend event history</h3><div className="table-wrapper"><table><thead><tr><th>Provider event date</th><th>Dividend per share</th></tr></thead><tbody>{[...data.events].reverse().map(e=><tr key={e.date}><td>{e.date}</td><td>{money(e.amount)}</td></tr>)}</tbody></table></div></section></>}
 <section className="card sheets-card"><div className="eyebrow">PRIVATE CASH RECEIPTS</div><h3>{edit?'Edit dividend receipt':'Record dividend received'}</h3><p className="muted">Enter the net amount actually credited by your broker, after any deductions. Historical distributions never create receipts automatically. Not synchronized to Google Sheets or portfolio valuations.</p><form onSubmit={save}><div className="form-grid"><label>Ticker<input required value={receiptTicker} maxLength={7} onChange={e=>setReceiptTicker(e.target.value.toUpperCase())}/></label><label>Actual payment date<input type="date" required value={date} max={today()} onChange={e=>setDate(e.target.value)}/></label><label>Net cash received (IDR)<input type="number" min="1" step="1" required value={net} onChange={e=>setNet(e.target.value)}/></label><label>Note<input maxLength={200} value={note} onChange={e=>setNote(e.target.value)}/></label></div><div className="row-actions"><button className="primary" disabled={!!initial.error}>{edit?'Save changes':'Save receipt'}</button>{edit&&<button type="button" className="secondary" onClick={reset}>Cancel</button>}</div></form>{receiptError&&<p className="warning" role="alert">{receiptError}</p>}{notice&&<p className="notice" role="status">{notice}</p>}</section>
 <section className="card"><div className="section-head"><div><h3>Actual dividend receipts</h3><p className="muted">Browser-local, not encrypted. Keep a backup.</p></div><button className="secondary" onClick={exportBackup}>Export JSON backup</button></div><div className="form-grid"><label>Year<select value={year} onChange={e=>setYear(e.target.value)}><option>All</option>{years.map(y=><option key={y}>{y}</option>)}</select></label><label>Restore backup (replaces current receipts)<input disabled={!!initial.error} type="file" accept=".json,application/json" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void restore(file)}}/></label></div><div className="card kpi-card"><p>Total net dividends received · {year}</p><h2 className="positive">{money(shown.reduce((s,r)=>s+r.net,0))}</h2><small>{shown.length} receipt(s)</small></div><div className="table-wrapper"><table><thead><tr>{['Payment date','Ticker','Net received','Note','Actions'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{shown.map(r=><tr key={r.id}><td>{r.date}</td><td>{r.ticker}</td><td>{money(r.net)}</td><td>{r.note}</td><td><div className="row-actions"><button className="secondary" disabled={!!initial.error} onClick={()=>{setEdit(r.id);setReceiptTicker(r.ticker);setDate(r.date);setNet(String(r.net));setNote(r.note);setNotice('Editing receipt in form above.')}}>Edit</button><button className="danger" disabled={!!initial.error} onClick={()=>remove(r)}>Delete</button></div></td></tr>)}</tbody></table>{!shown.length&&<p className="empty">No actual receipts recorded for this period.</p>}</div></section></div>
}
