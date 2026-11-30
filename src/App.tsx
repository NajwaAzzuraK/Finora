import { useEffect, useState } from 'react'
import AuthGate from './AuthGate'
import { WorkspaceNavigation, WorkspaceHeader } from './WorkspaceNavigation'
import type { WorkspaceMode } from './WorkspaceNavigation'
import type { FormEvent } from 'react'
import GoogleSheets from './GoogleSheets'
import StockPanel from './StockPanel'
import PortfolioPanel from './PortfolioPanel'
import FundamentalPanel from './FundamentalPanel'
import DividendPanel from './DividendPanel'
import RiskAnalyticsPanel from './RiskAnalyticsPanel'
import ScreenerPanel from './ScreenerPanel'
import WealthPanel from './WealthPanel'
import CommandCenterPanel from './CommandCenterPanel'
import FinancialPlanner from './FinancialPlanner'
import SpendingInsightsPanel from './SpendingInsightsPanel'
import InvestmentRoadmapPanel from './InvestmentRoadmapPanel'
import RebalancingPanel from './RebalancingPanel'
import FinancialStressPanel from './FinancialStressPanel'
import SecurityBackupPanel from './SecurityBackupPanel'
import type { Finance } from './financeMapping'
import type { AssetItem } from './assetWrite'

type Kind = 'Income' | 'Expense'
type Transaction = { id: string; date: string; name: string; category: string; amount: number; kind: Kind }
type Form = { date: string; name: string; category: string; amount: string; kind: Kind }
type SheetAssetSnapshot = { items: AssetItem[]; goal: AssetItem; total: number | null; lastUpdate: unknown }
const STORAGE = 'finora.personal.transactions.v1'
const categories: Record<Kind, string[]> = { Income: ['Salary', 'Freelance', 'Allowance', 'Other income'], Expense: ['Food', 'Housing', 'Transport', 'Education', 'Lifestyle', 'Health', 'Bills', 'Other expense'] }
const money = (n:number) => new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n)
const localDate = () => {const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
const validDate = (s:string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s
const labelMonth = (m:string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-GB',{month:'long',year:'numeric'})
const sums = (data:Transaction[]) => {const income=data.filter(t=>t.kind==='Income').reduce((s,t)=>s+t.amount,0); const expenses=data.filter(t=>t.kind==='Expense').reduce((s,t)=>s+t.amount,0); return {income,expenses,balance:income-expenses}}
function readPersonal(): { data: Transaction[]; error: string } {
  try {
    const raw=localStorage.getItem(STORAGE)
    if(!raw) return {data:[],error:''}
    const parsed:unknown=JSON.parse(raw)
    if(!Array.isArray(parsed) || !parsed.every(t=>t && typeof t.id==='string' && typeof t.name==='string' && typeof t.date==='string' && validDate(t.date) && (t.kind==='Income'||t.kind==='Expense') && typeof t.category==='string' && categories[t.kind as Kind].includes(t.category) && Number.isSafeInteger(t.amount) && t.amount>0) || new Set(parsed.map(t=>t.id)).size!==parsed.length) throw new Error('Invalid stored data')
    return {data:parsed as Transaction[],error:''}
  } catch {return {data:[],error:'Saved data could not be read. Personal editing is disabled to avoid overwriting it.'}}
}
const emptyForm = (date:string):Form => ({date,name:'',kind:'Expense',category:'Food',amount:''})
const csvField = (v:string|number) => {const s=String(v); return '"'+(/^[\s]*[=+\-@\t\r\n]/.test(s)?"'"+s:s).replace(/"/g,'""')+'"'}

function WorkspaceApp(){
  const [initial] = useState(readPersonal)
  const [personal,setPersonal]=useState(initial.data)
  const [storageError,setStorageError]=useState(initial.error)
  const [mode,setMode]=useState<WorkspaceMode>('Command')
  const [sheetsSnapshot,setSheetsSnapshot]=useState<{finance:Finance|null;assets:SheetAssetSnapshot|null}>({finance:null,assets:null})
  const [lastSheetsSync,setLastSheetsSync]=useState('')
  const [page,setPage]=useState<'Overview'|'Transactions'>('Overview')
  const [month,setMonth]=useState(()=>localDate().slice(0,7))
  const [search,setSearch]=useState('')
  const [kindFilter,setKindFilter]=useState<'All'|Kind>('All')
  const [form,setForm]=useState<Form|null>(null)
  const [editing,setEditing]=useState<string|null>(null)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  useEffect(()=>{
    if(storageError) return
    try {localStorage.setItem(STORAGE,JSON.stringify(personal))}
    catch {setStorageError('Browser storage failed. Export your data before closing or refreshing this page.')}
  },[personal,storageError])
  useEffect(()=>{
    const refreshAfterRestore=()=>{
      const restored=readPersonal()
      setPersonal(restored.data)
      setStorageError(restored.error)
    }
    window.addEventListener('finora:backup-restored',refreshAfterRestore)
    return ()=>window.removeEventListener('finora:backup-restored',refreshAfterRestore)
  },[])
  const all=personal
  const monthly=all.filter(t=>t.date.slice(0,7)===month).sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id))
  const {income,expenses,balance}=sums(monthly)
  const saving=income>0?`${(100*balance/income).toFixed(1)}%`:'—'
  const shown=monthly.filter(t=>(kindFilter==='All'||t.kind===kindFilter)&&`${t.name} ${t.category}`.toLowerCase().includes(search.toLowerCase().trim()))
  const breakdown=categories.Expense.map(category=>({category,total:monthly.filter(t=>t.kind==='Expense'&&t.category===category).reduce((s,t)=>s+t.amount,0)})).filter(t=>t.total>0).sort((a,b)=>b.total-a.total)
  const series=Array.from({length:6},(_,i)=>{const d=new Date(`${month}-01T00:00:00`);d.setMonth(d.getMonth()-5+i);const key=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;return {key,label:d.toLocaleDateString('en-GB',{month:'short'}),...sums(all.filter(t=>t.date.slice(0,7)===key))}})
  const max=Math.max(1,...series.flatMap(t=>[t.income,t.expenses]))
  const blocked=Boolean(storageError)
  function changeMode(next:WorkspaceMode){
    window.scrollTo(0,0);setMode(next);setMonth(localDate().slice(0,7));setForm(null);setEditing(null);setSearch('');setKindFilter('All');setNotice('');setError('')
  }
  function update(next:Transaction[]){if(!blocked)setPersonal(next)}
  function start(t?:Transaction){if(blocked)return;setEditing(t?.id??null);setForm(t?{date:t.date,name:t.name,kind:t.kind,category:t.category,amount:String(t.amount)}:emptyForm(month===localDate().slice(0,7)?localDate():`${month}-01`));setError('');setNotice('')}
  function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!form||blocked)return
    const amount=Number(form.amount)
    if(!form.name.trim()||!validDate(form.date)||!Number.isSafeInteger(amount)||amount<=0||!categories[form.kind].includes(form.category)){setError('Enter a valid date, description, category and positive whole-rupiah amount.');return}
    const t:Transaction={id:editing??(globalThis.crypto?.randomUUID?.()??`${Date.now()}-${Math.random()}`),date:form.date,name:form.name.trim(),kind:form.kind,category:form.category,amount}
    update(editing?all.map(x=>x.id===editing?t:x):[...all,t]);setMonth(t.date.slice(0,7));setSearch('');setKindFilter('All');setNotice(editing?'Transaction updated.':'Transaction added.');setForm(null);setEditing(null);setError('')
  }
  function remove(t:Transaction){if(blocked)return;if(window.confirm(`Delete “${t.name}” (${money(t.amount)})?`)){update(all.filter(x=>x.id!==t.id));if(editing===t.id){setForm(null);setEditing(null)}setNotice('Transaction deleted.')}}
  function exportCsv(){
    const rows=[['Date','Description','Category','Type','Amount_IDR'],...all.slice().sort((a,b)=>a.date.localeCompare(b.date)).map(t=>[t.date,t.name,t.category,t.kind,t.amount])];const csv='\uFEFF'+rows.map(r=>r.map(csvField).join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));const a=document.createElement('a');a.href=url;a.download=`finora-${mode.toLowerCase()}-transactions.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  if(mode==='Command'||mode==='Sheets'||mode==='Stocks'||mode==='Portfolio'||mode==='Fundamentals'||mode==='Dividends'||mode==='Risk'||mode==='Screener'||mode==='Wealth'||mode==='Planner'||mode==='SpendingInsights'||mode==='InvestmentRoadmap'||mode==='Rebalancing'||mode==='Stress'||mode==='Security')return <div className="app"><WorkspaceNavigation mode={mode} page={page} onMode={changeMode} onPage={item=>{window.scrollTo(0,0);setPage(item);setForm(null);setNotice('')}}/><main className="main-content"><WorkspaceHeader mode={mode} page={page} onMode={changeMode}/><div hidden={mode!=='Sheets'}><GoogleSheets onSnapshot={(finance,assets)=>{setSheetsSnapshot({finance,assets});setLastSheetsSync(finance?new Date().toLocaleString('id-ID'):'')}}/></div><div hidden={mode!=='Stocks'}><StockPanel active={mode==='Stocks'}/></div><div hidden={mode!=='Portfolio'}><PortfolioPanel active={mode==='Portfolio'}/></div>{mode==='Fundamentals'&&<FundamentalPanel/>}{mode==='Dividends'&&<DividendPanel/>}{mode==='Risk'&&<RiskAnalyticsPanel/>}{mode==='Screener'&&<ScreenerPanel/>}{mode==='Wealth'&&<WealthPanel/>}{mode==='Planner'&&<FinancialPlanner finance={sheetsSnapshot.finance}/>} {mode==='SpendingInsights'&&<SpendingInsightsPanel finance={sheetsSnapshot.finance} personal={all.filter(t=>t.kind==='Expense')} personalError={storageError} lastSync={lastSheetsSync} onSheets={()=>changeMode('Sheets')}/>} {mode==='InvestmentRoadmap'&&<InvestmentRoadmapPanel/>} {mode==='Stress'&&<FinancialStressPanel/>} {mode==='Security'&&<SecurityBackupPanel/>} {mode==='Rebalancing'&&<RebalancingPanel onPortfolio={()=>changeMode('Portfolio')}/>} {mode==='Command'&&<CommandCenterPanel finance={sheetsSnapshot.finance} sheetAssets={sheetsSnapshot.assets} onNavigate={changeMode}/>}</main></div>
  return <div className="app">
    <WorkspaceNavigation mode={mode} page={page} onMode={changeMode} onPage={item=>{window.scrollTo(0,0);setPage(item);setForm(null);setNotice('')}}/>
    <main className="main-content">
      <WorkspaceHeader mode={mode} page={page} onMode={changeMode}/>
      <section className="page-heading"><div><div className="eyebrow">YOUR FINANCIAL WORKSPACE</div><h1>{page==='Overview'?'Financial Overview':'Transactions'}</h1><p>Manage your own income and spending.</p></div><div className="actions"><label className="month-label">Period<input type="month" value={month} onChange={e=>{if(e.target.value)setMonth(e.target.value)}}/></label><button className="primary" disabled={blocked} onClick={()=>start()}>＋ Add Transaction</button></div></section>
      <div className="info-line">Personal data is stored locally, not encrypted or synced. Export a copy regularly.</div>
      
      {storageError&&<p className="warning" role="alert">{storageError}</p>}
      {notice&&<p className="notice" role="status">{notice}</p>}
      {form&&<section className="card form-card"><div className="section-head"><h3>{editing?'Edit transaction':'New transaction'}</h3><button className="secondary" onClick={()=>{setForm(null);setError('')}}>Cancel</button></div><form onSubmit={submit}><div className="form-grid">
        <label>Type<select value={form.kind} onChange={e=>{const kind=e.target.value as Kind;setForm({...form,kind,category:categories[kind][0]})}}><option>Income</option><option>Expense</option></select></label>
        <label>Date<input type="date" required value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/></label>
        <label>Description<input required maxLength={120} placeholder="e.g. Lunch" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>
        <label>Category<select value={form.category} onChange={e=>setForm({...form,category:e.target.value})}>{categories[form.kind].map(c=><option key={c}>{c}</option>)}</select></label>
        <label>Amount (IDR)<input required type="number" min="1" step="1" placeholder="25000" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})}/></label>
      </div>{error&&<p className="warning" role="alert">{error}</p>}<button className="primary" type="submit">{editing?'Save Changes':'Save Transaction'}</button></form></section>}
      {page==='Overview'&&<><section className="kpi-grid">{[{label:'Total Income',value:money(income),color:'positive'},{label:'Total Expenses',value:money(expenses),color:'negative'},{label:'Net Cash Flow',value:money(balance),color:balance<0?'negative':'positive'},{label:'Savings Rate',value:saving,color:balance<0?'negative':'positive'}].map(k=><div className="card kpi-card" key={k.label}><p>{k.label}</p><h2 className={k.color}>{k.value}</h2><small>{labelMonth(month)}</small></div>)}</section>
      <section className="chart-grid"><div className="card"><h3>Monthly Cash Flow</h3><p className="muted">Six months ending {labelMonth(month)} · hover for amounts</p><div className="bar-chart">{series.map(t=><div className="bar-group" key={t.key}><div className="bar-pair"><div className="bar income-bar" style={{height:`${100*t.income/max}%`}} title={`${t.label} income: ${money(t.income)}`}/><div className="bar expense-bar" style={{height:`${100*t.expenses/max}%`}} title={`${t.label} expense: ${money(t.expenses)}`}/></div><small>{t.label}</small></div>)}</div><div className="legend"><span><i className="income-bar"/> Income</span><span><i className="expense-bar"/> Expenses</span></div></div><div className="card"><h3>Expense Breakdown</h3><p className="muted">Spending by category</p>{breakdown.length===0?<p className="empty">No expenses for this period.</p>:breakdown.map(t=><div className="expense-item" key={t.category}><div className="expense-label"><span>{t.category}</span><span>{(100*t.total/expenses).toFixed(1)}%</span></div><div className="progress-track"><div className="progress-fill" style={{width:`${100*t.total/expenses}%`}}/></div><small>{money(t.total)}</small></div>)}</div></section></>}
      <section className="card"><div className="section-head"><div><h3>{page==='Overview'?'Recent Transactions':'Transaction History'}</h3><p className="muted">{labelMonth(month)} · {monthly.length} records</p></div><button className="secondary" disabled={!all.length} onClick={exportCsv}>Export CSV</button></div>{page==='Transactions'&&<div className="filters"><input aria-label="Search transactions" placeholder="Search description or category" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="Transaction type" value={kindFilter} onChange={e=>setKindFilter(e.target.value as 'All'|Kind)}><option>All</option><option>Income</option><option>Expense</option></select></div>}
      <div className="table-wrapper"><table><thead><tr>{['Date','Description','Category','Type','Amount','Actions'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{(page==='Overview'?monthly.slice(0,5):shown).map(t=><tr key={t.id}><td>{t.date}</td><td>{t.name}</td><td>{t.category}</td><td>{t.kind}</td><td className={t.kind==='Income'?'positive':'negative'}>{t.kind==='Income'?'+':'−'}{money(t.amount)}</td><td><div className="row-actions"><button className="secondary" disabled={blocked} onClick={()=>start(t)}>Edit</button><button className="danger" disabled={blocked} onClick={()=>remove(t)}>Delete</button></div></td></tr>)}</tbody></table>{(page==='Overview'?monthly:shown).length===0&&<p className="empty">No transactions match this period or filter.</p>}</div></section>
      <footer>Finora V6.0 · Private finance workspace</footer>
    </main></div>
}
export default function App(){ return <AuthGate><WorkspaceApp/></AuthGate> }
