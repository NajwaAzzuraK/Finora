import { useEffect, useRef, useState } from 'react'
import type {FormEvent} from 'react'
import FinanceDashboard from './FinanceDashboard'
import IncomeForm from './IncomeForm'
import BudgetForm from './BudgetForm'
import SavingsForm from './SavingsForm'
import AssetForm from './AssetForm'
import {inspectSavings,saveSavings} from './savingsWrite'
import type {SavingsSelection,SavingsSnapshot,SavingsMode} from './savingsWrite'
import {mapAssets,inspectAsset,saveAsset} from './assetWrite'
import type {AssetItem,AssetSnapshot} from './assetWrite'
import {inspectBudget,saveBudget} from './budgetWrite'
import type {BudgetSelection,BudgetSnapshot,BudgetMode} from './budgetWrite'
import {inspectIncome,saveIncome} from './incomeWrite'
import type {IncomeSelection,IncomeSnapshot,IncomeMode} from './incomeWrite'
import {mapFinance} from './financeMapping'
import type {Finance,Spending} from './financeMapping'
import {addExpense,validateExpense,changeExpense} from './spendingWrite'
import type {ExpenseInput} from './spendingWrite'

type SheetAssetSnapshot = ReturnType<typeof mapAssets>
type GoogleSheetsProps = { onSnapshot?: (finance: Finance | null, assets: SheetAssetSnapshot | null) => void }

const scope = 'https://www.googleapis.com/auth/drive.file'
const mime = 'application/vnd.google-apps.spreadsheet'
const clientId = String(import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim()
const apiKey = String(import.meta.env.VITE_GOOGLE_API_KEY ?? '').trim()
const appId = String(import.meta.env.VITE_GOOGLE_APP_ID ?? '').trim()
const configured = clientId.endsWith('.apps.googleusercontent.com') && /^AIza[\w-]+$/.test(apiKey) && /^\d+$/.test(appId)
type Token = { access_token?: string; expires_in?: number; scope?: string; error?: string; error_description?: string }
type Pick = { action: string; docs?: { id: string; name: string }[] }
type View = { setMimeTypes: (s:string)=>View; setMode:(s:unknown)=>View }
type Picker = { setVisible:(b:boolean)=>void }
type Builder = { addView:(v:View)=>Builder; setOAuthToken:(t:string)=>Builder; setDeveloperKey:(k:string)=>Builder; setAppId:(a:string)=>Builder; setOrigin:(o:string)=>Builder; setCallback:(cb:(d:Pick)=>void)=>Builder; build:()=>Picker }
type OAuth = { initTokenClient:(o:{client_id:string;scope:string;include_granted_scopes:boolean;callback:(t:Token)=>void;error_callback:(e:{type:string})=>void})=>{requestAccessToken:(o:{prompt:string})=>void}; revoke:(t:string,cb:()=>void)=>void }
type Google = { accounts:{oauth2:OAuth};picker:{DocsView:new (v:unknown)=>View;ViewId:{SPREADSHEETS:unknown};DocsViewMode:{LIST:unknown};PickerBuilder:new ()=>Builder;Action:{PICKED:string;CANCEL:string}} }
type Gapi = {load:(name:string,opts:{callback:()=>void;onerror:()=>void;timeout:number;ontimeout:()=>void})=>void}
const globals = () => window as unknown as {google:Google;gapi:Gapi}
const scripts = new Map<string,Promise<void>>()
function loadScript(src:string){
  const existing=scripts.get(src); if(existing)return existing
  const p=new Promise<void>((resolve,reject)=>{
    const s=document.createElement('script');s.src=src;s.async=true
    const fail=()=>{clearTimeout(timer);s.remove();reject(new Error('Google library could not load. Check your internet connection.'))}
    const timer=window.setTimeout(fail,20000)
    s.onload=()=>{clearTimeout(timer);resolve()};s.onerror=fail;document.head.appendChild(s)
  });scripts.set(src,p);p.catch(()=>scripts.delete(src));return p
}
let loading:Promise<void>|undefined
function loadGoogle(){
  if(!loading){loading=Promise.all([loadScript('https://accounts.google.com/gsi/client'),loadScript('https://apis.google.com/js/api.js')]).then(()=>new Promise<void>((resolve,reject)=>globals().gapi.load('picker',{callback:resolve,onerror:()=>reject(new Error('Picker failed to load.')),timeout:15000,ontimeout:()=>reject(new Error('Picker load timed out.'))})));loading.catch(()=>{loading=undefined})}
  return loading
}
type Sheet={sheetId:number;title:string;sheetType?:string;hidden?:boolean;gridProperties?:{rowCount:number;columnCount:number}}
type Metadata={properties?:{title:string};sheets?:{properties:Sheet}[]}
async function getJson<T>(path:string,token:string):Promise<T>{
  const response=await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${path}`,{headers:{Authorization:`Bearer ${token}`},cache:'no-store'})
  if(!response.ok){if(response.status===401)throw new Error('Session expired. Disconnect and connect again.');if(response.status===403)throw new Error('Access denied (403). Check the chosen file, account, API and OAuth permissions.');throw new Error(`Google Sheets request failed (${response.status}).`)}
  return await response.json() as T
}
export default function GoogleSheets({onSnapshot}: GoogleSheetsProps){
  const [ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('')
  const [file,setFile]=useState<{id:string;title:string}|null>(null),[data,setData]=useState<Finance|null>(null),[synced,setSynced]=useState('')
  const [showAdd,setShowAdd]=useState(false),[draft,setDraft]=useState({date:'',description:'',category:'',amount:''}),[confirmed,setConfirmed]=useState(false),[saved,setSaved]=useState(''),[writeError,setWriteError]=useState(''),[writing,setWriting]=useState(false)
  const [target,setTarget]=useState<Spending|null>(null),[deleting,setDeleting]=useState(false)
  const formRef=useRef<HTMLElement|null>(null)
  const writeLock=useRef(false)
  const token=useRef<{value:string;expires:number}|null>(null), picker=useRef<Picker|null>(null), generation=useRef(0)
  useEffect(()=>{if(!configured)return;let active=true;loadGoogle().then(()=>{if(active)setReady(true)}).catch((e:Error)=>{if(active)setError(e.message)});return()=>{active=false;generation.current++;token.current=null;picker.current?.setVisible(false)}},[])
  const [assetDetails,setAssetDetails]=useState<ReturnType<typeof mapAssets>|null>(null)
  const fail=(e:unknown)=>{setError(e instanceof Error?e.message:String(e));setBusy(false)}
  function disconnect(){if(writeLock.current)return;setShowAdd(false);setTarget(null);setDeleting(false);setConfirmed(false);setSaved('');setWriteError('');generation.current++;picker.current?.setVisible(false);picker.current=null;token.current=null;setFile(null);setData(null);setAssetDetails(null);onSnapshot?.(null,null);setSynced('');setError('');setBusy(false)}
  function connect(){
    if(!ready||busy)return;disconnect();setBusy(true);const run=generation.current
    try {
      const {google}=globals()
      const client=google.accounts.oauth2.initTokenClient({client_id:clientId,scope,include_granted_scopes:false,error_callback:e=>{if(run===generation.current)fail(`Google sign-in: ${e.type}. Try again.`)},callback:result=>{
        if(run!==generation.current)return
        if(result.error||!result.access_token){fail(result.error_description||result.error||'No access token received.');return}
        if(!result.scope?.split(/\s+/).includes(scope)){fail('File access permission was not granted.');return}
        token.current={value:result.access_token,expires:Date.now()+Number(result.expires_in||3600)*1000}
        try {
          const view=new google.picker.DocsView(google.picker.ViewId.SPREADSHEETS).setMimeTypes(mime).setMode(google.picker.DocsViewMode.LIST)
          picker.current=new google.picker.PickerBuilder().addView(view).setOAuthToken(result.access_token).setDeveloperKey(apiKey).setAppId(appId).setOrigin(window.location.origin).setCallback(data=>{
            if(run!==generation.current)return
            if(data.action===google.picker.Action.CANCEL){disconnect();return}
            if(data.action!==google.picker.Action.PICKED)return
            const doc=data.docs?.[0];if(!doc?.id){fail('No spreadsheet was selected.');return}
            picker.current=null
            getJson<Metadata>(`${encodeURIComponent(doc.id)}?fields=properties(title),sheets(properties(sheetId,title,sheetType,hidden,gridProperties(rowCount,columnCount)) )`.replace(/ /g,''),result.access_token!).then(meta=>{
              if(run!==generation.current)return
              const list=(meta.sheets??[]).map(s=>s.properties.title)
              const missing=['Spending','Budgeting','Report','Assets'].filter(n=>!list.includes(n));if(missing.length)throw new Error('Required tabs missing: '+missing.join(', ')+'. Please select your finance spreadsheet.')
              const chosen={id:doc.id,title:meta.properties?.title??doc.name};setFile(chosen);void refresh(chosen,run)
            }).catch(e=>{if(run===generation.current)fail(e)})
          }).build();picker.current.setVisible(true)
        }catch(e){fail(e)}
      }});client.requestAccessToken({prompt:'consent'})
    }catch(e){fail(e)}
  }
  async function refresh(chosen=file,run=generation.current){
    const t=token.current
    if(!chosen)return
    if(!t||Date.now()>=t.expires){setError('Google session expired. Disconnect and connect again.');return}
    setBusy(true);setError('')
    try{
      const q=new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE',dateTimeRenderOption:'SERIAL_NUMBER',majorDimension:'ROWS'})
      for(const range of ["'Spending'!B6:G","'Budgeting'!B2:N46","'Report'!K2:K3","'Assets'!D8","'Assets'!B2:L22"]){q.append('ranges',range)}
      const result=await getJson<{valueRanges?:{values?:unknown[][]}[]}>(`${encodeURIComponent(chosen.id)}/values:batchGet?${q.toString()}`,t.value)
      if(run!==generation.current)return
      const ranges=result.valueRanges??[];if(ranges.length!==5)throw new Error('Google returned an incomplete data response.')
      const mapped=mapFinance(ranges[0].values??[],ranges[1].values??[],ranges[2].values??[],ranges[3].values??[])
      const detail=mapAssets(ranges[4].values??[]);setAssetDetails(detail);setData(mapped);onSnapshot?.(mapped,detail);setSynced(new Date().toLocaleString('id-ID'));setBusy(false)
    }catch(e){if(run===generation.current)fail(e)}
  }
  const categories=Array.from(new Set(data?.months.flatMap(m=>m.budgetItems.filter(i=>!i.name.startsWith('Unnamed row ')).map(i=>i.name))??[])).sort()
  function openExisting(t:Spending,remove:boolean){
    if(busy||writeLock.current||error)return
    setTarget(t);setDeleting(remove);setDraft({date:t.date,description:t.description,category:t.category,amount:String(t.amount)});setShowAdd(true);setConfirmed(false);setSaved('');setWriteError('');formRef.current?.scrollIntoView({behavior:'smooth',block:'start'})
  }
  async function saveExpense(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!file||!data||busy||writeLock.current||!confirmed)return
    const t=token.current;if(!t||Date.now()>=t.expires){setWriteError('Session expired. Reconnect before saving.');return}
    const input:ExpenseInput={date:draft.date,description:draft.description.trim(),category:draft.category,amount:Number(draft.amount)}
    try{if(!deleting)validateExpense(input,data.year,categories)}catch(e){setWriteError(e instanceof Error?e.message:String(e));return}
    if(!window.confirm(`${deleting?'Delete':target?'Edit':'Add'} this expense ${target?`(row ${target.row})`: ''} in ${file.title} / Spending?\n${input.date} · ${input.description} · ${input.category} · Rp ${input.amount.toLocaleString('id-ID')}\nDo not edit the spreadsheet in another tab while saving.`))return
    const run=generation.current;writeLock.current=true;setWriting(true);setWriteError('');setSaved('')
    try{const active=()=>generation.current===run&&Date.now()<t.expires;const row=target?await changeExpense(file.id,t.value,target,deleting?null:input,data.year,getJson,active):await addExpense(file.id,t.value,input,data.year,getJson,active);if(run!==generation.current)return;setSaved(`${deleting?'Deleted from':target?'Updated':'Saved to'} Spending row ${row}. Check the sheet to verify.`);setTarget(null);setDeleting(false);setShowAdd(false);setConfirmed(false);setDraft({date:'',description:'',category:'',amount:''});await refresh(file,run)}catch(e){if(run===generation.current)setWriteError(e instanceof Error?e.message:String(e))}finally{writeLock.current=false;if(run===generation.current)setWriting(false)}
  }
  async function inspectIncomeCell(selection:IncomeSelection){
    const t=token.current;if(!file||!t||Date.now()>=t.expires||busy||writeLock.current||error)throw new Error('Reconnect or Sync Now before inspecting income.')
    const run=generation.current;const result=await inspectIncome(file.id,t.value,selection,getJson);if(run!==generation.current)throw new Error('Connection changed.');return result
  }
  async function saveIncomeCell(snapshot:IncomeSnapshot,mode:IncomeMode,amount:number){
    const t=token.current;if(!file||!t||Date.now()>=t.expires||busy||writeLock.current||error)throw new Error('Reconnect or Sync Now before saving income.')
    const run=generation.current;writeLock.current=true;setWriting(true)
    try{await saveIncome(file.id,t.value,snapshot,mode,amount,getJson,()=>run===generation.current&&Date.now()<t.expires);if(run===generation.current)await refresh(file,run)}finally{writeLock.current=false;if(run===generation.current)setWriting(false)}
  }
  async function inspectBudgetCell(selection:BudgetSelection){
    const t=token.current;if(!file||!t||Date.now()>=t.expires||busy||writeLock.current||error)throw new Error('Reconnect or Sync Now before inspecting budget.')
    const run=generation.current;const result=await inspectBudget(file.id,t.value,selection,getJson);if(run!==generation.current)throw new Error('Connection changed.');return result
  }
  async function saveBudgetCell(snapshot:BudgetSnapshot,mode:BudgetMode,amount:number){
    const t=token.current;if(!file||!t||Date.now()>=t.expires||busy||writeLock.current||error)throw new Error('Reconnect or Sync Now before saving budget.')
    const run=generation.current;writeLock.current=true;setWriting(true)
    try{const receipt=await saveBudget(file.id,t.value,snapshot,mode,amount,getJson,()=>run===generation.current&&Date.now()<t.expires);if(run===generation.current)await refresh(file,run);return receipt}finally{writeLock.current=false;if(run===generation.current)setWriting(false)}
  }
  async function inspectSavingsCell(selection:SavingsSelection){
    const t=token.current;if(!file||!t||Date.now()>=t.expires||busy||writeLock.current||error)throw new Error('Reconnect or Sync Now before inspecting savings.')
    const run=generation.current;const result=await inspectSavings(file.id,t.value,selection,getJson);if(run!==generation.current)throw new Error('Connection changed.');return result
  }
  async function saveSavingsCell(snapshot:SavingsSnapshot,mode:SavingsMode,amount:number){
    const t=token.current;if(!file||!t||Date.now()>=t.expires||busy||writeLock.current||error)throw new Error('Reconnect or Sync Now before saving savings.')
    const run=generation.current;writeLock.current=true;setWriting(true)
    try{const receipt=await saveSavings(file.id,t.value,snapshot,mode,amount,getJson,()=>run===generation.current&&Date.now()<t.expires);if(run===generation.current)await refresh(file,run);return receipt}finally{writeLock.current=false;if(run===generation.current)setWriting(false)}
  }
  async function inspectAssetCell(item:AssetItem){
    const t=token.current;if(!file||!t||Date.now()>=t.expires||busy||writeLock.current||error)throw new Error('Reconnect or Sync Now before inspecting assets.')
    const run=generation.current;const result=await inspectAsset(file.id,t.value,item,getJson);if(run!==generation.current)throw new Error('Connection changed.');return result
  }
  async function saveAssetCell(snapshot:AssetSnapshot,amount:number){
    const t=token.current;if(!file||!t||Date.now()>=t.expires||busy||writeLock.current||error)throw new Error('Reconnect or Sync Now before saving assets.')
    const run=generation.current;writeLock.current=true;setWriting(true)
    try{const receipt=await saveAsset(file.id,t.value,snapshot,amount,getJson,()=>run===generation.current&&Date.now()<t.expires);if(run===generation.current)await refresh(file,run);return receipt}finally{writeLock.current=false;if(run===generation.current)setWriting(false)}
  }
  return <><section className="card sheets-card">
    <div className="section-head"><div><div className="eyebrow">GOOGLE SHEETS · FINANCE WORKSPACE</div><h3>{file?file.title:'Connect your finance spreadsheet'}</h3><p className="muted">Reads Spending, Budgeting, Report and Assets using your existing template structure.</p></div><span className={data&&!error?'positive':'muted'}>{busy?'● Loading…':data&&error?'● Last successful snapshot':data?'● Data loaded':file?'● File selected':'○ Not connected'}</span></div>
    {!configured&&<p className="warning">Set the three VITE_GOOGLE variables in .env.local, then restart Finora (rebuild in desktop mode).</p>}
    <div className="actions"><button className="primary" disabled={!ready||busy||!!file} onClick={connect}>{busy&&!file?'Connecting…':'Connect Google Sheets'}</button>{file&&<button className="primary" disabled={busy||writing} onClick={()=>void refresh()}>{busy?'Reading data…':'↻ Sync Now'}</button>}{(file||busy)&&<button className="secondary" disabled={writing} onClick={disconnect}>Disconnect / Cancel</button>}{configured&&!ready&&<button className="secondary" onClick={()=>{setError('');loadGoogle().then(()=>setReady(true)).catch(fail)}}>Retry loading</button>}</div>
    {error&&<p className="warning" role="alert">{error}{data?' Showing last successful snapshot.':''}</p>}
    {data&&<p className="notice" role="status">Imported {data.spending.length} spending rows · {data.year} budget · Last sync {synced}</p>}
    <p className="muted">Private workspace: use Sync Now after editing Sheets. Add Expense writes only to a verified blank Spending row. Edit/Delete verify the selected row and reject formulas or ambiguous duplicates. Income and Budget Management write only to verified monthly input cells in Budgeting. Budget saves verify the exact cell by reading it back. No data is uploaded to GitHub.</p>
  </section>{data&&file&&<section ref={formRef} className="card form-card"><div className="section-head"><div><h3>Spending · {deleting?'Delete Expense':target?'Edit Expense':'Add Expense'}{target?` · row ${target.row}`:''}</h3><p className="muted">Save directly to the connected spreadsheet. Test with a copy first.</p></div><button className="primary" disabled={busy||writing||!!error} onClick={()=>{setShowAdd(v=>!v);setTarget(null);setDeleting(false);setDraft({date:'',description:'',category:'',amount:''});setConfirmed(false);setWriteError('');if(!showAdd){const now=new Date();const date=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;setDraft(d=>({...d,date:date.startsWith(String(data.year))?date:`${data.year}-01-01`}))}}}>{showAdd?'Close form':'+ Add Expense'}</button></div>{saved&&<p className="notice" role="status">{saved}</p>}{writeError&&<p className="warning" role="alert">{writeError}</p>}{showAdd&&<form onSubmit={saveExpense}><fieldset disabled={writing||busy} style={{border:0,padding:0,margin:0,minWidth:0}}>{deleting&&target?<div className="warning">Delete {target.date} · {target.description} · {target.category} · Rp {target.amount.toLocaleString('id-ID')}? This clears the input cells, not the entire row. Use a backup.</div>:<div className="form-grid"><label>Date<input type="date" required min={`${data.year}-01-01`} max={`${data.year}-12-31`} value={draft.date} onChange={e=>setDraft(d=>({...d,date:e.target.value}))}/></label><label>Description<input required maxLength={200} value={draft.description} onChange={e=>setDraft(d=>({...d,description:e.target.value}))}/></label><label>Category<select required value={draft.category} onChange={e=>setDraft(d=>({...d,category:e.target.value}))}><option value="">Select category</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label><label>Amount (IDR)<input required type="number" min="1" step="1" value={draft.amount} onChange={e=>setDraft(d=>({...d,amount:e.target.value}))}/></label></div>}<p className="muted">Destination: {file.title} / Spending. Do not sort or edit this sheet while saving. If the connection fails during saving, check the sheet before retrying.</p><label className="muted" style={{display:'flex',gap:8,alignItems:'center',marginBottom:14}}><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I have checked the destination and have a backup (use a copy for the first test).</label><button className="primary" type="submit" disabled={!confirmed||writing||busy||!!error}>{writing?'Saving…':deleting?'Delete from Google Sheets':target?'Save Changes':'Save to Google Sheets'}</button></fieldset></form>}</section>}{data&&file&&<IncomeForm key={`${file.id}-${data.year}`} data={data} title={file.title} locked={busy||writing||!!error} onInspect={inspectIncomeCell} onSave={saveIncomeCell}/>}{data&&file&&<BudgetForm key={`budget-${file.id}-${data.year}`} data={data} title={file.title} locked={busy||writing||!!error} onInspect={inspectBudgetCell} onSave={saveBudgetCell}/>}{data&&file&&<SavingsForm key={`savings-${file.id}-${data.year}`} data={data} title={file.title} locked={busy||writing||!!error} onInspect={inspectSavingsCell} onSave={saveSavingsCell}/>}{assetDetails&&file&&<AssetForm key={`assets-${file.id}`} assets={assetDetails} title={file.title} locked={busy||writing||!!error} onInspect={inspectAssetCell} onSave={saveAssetCell}/>}{data&&<FinanceDashboard key={`${file?.id}-${data.year}`} data={data} onEdit={t=>openExisting(t,false)} onDelete={t=>openExisting(t,true)} locked={busy||writing||!!error}/>}</>
}
