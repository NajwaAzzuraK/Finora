import {numeric} from './financeMapping'
import type {Row} from './financeMapping'
export type AssetItem={address:string;label:string;kind:'Liquid'|'Non-liquid'|'Target';amount:number|null;account:string}
export type AssetSnapshot={item:AssetItem;sheetId:number;blank:boolean;merge:string}
type Get=<T>(path:string,token:string)=>Promise<T>
type Merge={startRowIndex?:number;endRowIndex?:number;startColumnIndex?:number;endColumnIndex?:number}
type Cell={userEnteredValue?:{numberValue?:number;formulaValue?:string};effectiveValue?:{numberValue?:number}}
const txt=(x:unknown)=>typeof x==='string'?x.trim():''
const val=(x:unknown)=>x===undefined||x===null||x===''?0:numeric(x)
const at=(rows:Row[],r:number,c:number)=>rows[r-2]?.[c-2]
const valid=(v:number)=>Number.isSafeInteger(v)&&v>=0
export function mapAssets(rows:Row[]){
 if(txt(at(rows,20,2))!=='Descriptions'||txt(at(rows,20,4))!=='Value'||txt(at(rows,20,7))!=='Descriptions'||txt(at(rows,20,10))!=='Value'||txt(at(rows,5,5))!=='Target')throw new Error('Assets headers changed; cannot verify template.')
 const items:AssetItem[]=[]
 for(const r of [21,22])for(const [nameCol,valueCol,accountCol,kind] of [[2,4,5,'Liquid'],[7,10,12,'Non-liquid']] as const){const label=txt(at(rows,r,nameCol));if(label)items.push({address:`${String.fromCharCode(64+valueCol)}${r}`,label,kind,amount:val(at(rows,r,valueCol)),account:txt(at(rows,r,accountCol))})}
 const goal:AssetItem={address:'E6',label:txt(at(rows,2,2))||'Asset target',kind:'Target',amount:val(at(rows,6,5)),account:''}
 return {items,goal,total:numeric(at(rows,8,4)),lastUpdate:at(rows,6,4)}
}
export async function inspectAsset(id:string,token:string,item:AssetItem,get:Get):Promise<AssetSnapshot>{
 const allowed=['D21','D22','J21','J22','E6'];if(!allowed.includes(item.address))throw new Error('Unsupported asset cell.')
 const base=encodeURIComponent(id),range="'Assets'!B2:L22";const r=await get<{values?:Row[]}>(`${base}/values/${encodeURIComponent(range)}?valueRenderOption=UNFORMATTED_VALUE`,token)
 const a=mapAssets(r.values??[]);const current=[...a.items,a.goal].find(x=>x.address===item.address)
 if(!current||current.label!==item.label||current.kind!==item.kind||current.account!==item.account||current.amount!==item.amount||current.amount===null||!valid(current.amount))throw new Error('Asset or amount changed. Sync Now and inspect again.')
 const row=Number(item.address.slice(1))-1,col=item.address.charCodeAt(0)-65
 const q=new URLSearchParams({ranges:`'Assets'!${item.address}`,fields:'sheets(properties(sheetId,title),merges,data(startRow,startColumn,rowData(values(userEnteredValue,effectiveValue))) )'.replace(/ /g,'')})
 const m=await get<{sheets?:{properties:{sheetId:number;title:string};merges?:Merge[];data?:{startRow?:number;startColumn?:number;rowData?:{values?:Cell[]}[]}[]}[]}>(`${base}?${q}`,token)
 const sheet=m.sheets?.find(s=>s.properties.title==='Assets'),grid=sheet?.data?.find(g=>(g.startRow??0)===row&&(g.startColumn??0)===col);if(!sheet||!grid)throw new Error('Cannot verify asset cell.')
 const merges=(sheet.merges??[]).filter(x=>(x.startRowIndex??0)<=row&&(x.endRowIndex??0)>row&&(x.startColumnIndex??0)<=col&&(x.endColumnIndex??0)>col)
 if(merges.some(x=>(x.startRowIndex??0)!==row||(x.startColumnIndex??0)!==col||(x.endRowIndex??0)!==row+1||(x.endColumnIndex??0)!==col+2||!['J21','J22','E6'].includes(item.address)))throw new Error('Unexpected merged layout. No write allowed.')
 const cell=grid.rowData?.[0]?.values?.[0],entered=cell?.userEnteredValue,eff=cell?.effectiveValue,blank=!entered||!Object.keys(entered).length
 if(blank){if(current.amount!==0||Object.keys(eff??{}).length)throw new Error('Derived cell detected. No write allowed.')}
 else if(entered?.formulaValue!==undefined)throw new Error('This asset is calculated by a formula. Update its source in Sheets or Savings Management instead.')
 else if(entered?.numberValue!==current.amount||eff?.numberValue!==current.amount)throw new Error('Not a direct numeric input.')
 return {item:current,sheetId:sheet.properties.sheetId,blank,merge:JSON.stringify(merges)}
}
export async function saveAsset(id:string,token:string,preview:AssetSnapshot,amount:number,get:Get,active:()=>boolean){
 if(!valid(amount)||(preview.item.kind==='Target'&&amount===0))throw new Error('Enter a valid whole rupiah amount (target must be positive).')
 const fresh=await inspectAsset(id,token,preview.item,get)
 if(fresh.sheetId!==preview.sheetId||fresh.blank!==preview.blank||fresh.merge!==preview.merge||!active())throw new Error('Cell or connection changed. Inspect again.')
 const address=fresh.item.address,range=`'Assets'!${address}`,path=`${encodeURIComponent(id)}/values/${encodeURIComponent(range)}`,q=new URLSearchParams({valueInputOption:'RAW',includeValuesInResponse:'true',responseValueRenderOption:'UNFORMATTED_VALUE'})
 let response:Response;try{response=await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${path}?${q}`,{method:'PUT',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({range,majorDimension:'ROWS',values:[[amount]]})})}catch{throw new Error(`Save outcome unknown. Check Assets!${address} before retrying.`)}
 if(!response.ok)throw new Error(`Assets!${address}: HTTP ${response.status}. Check Sheets before retrying.`)
 const receipt=await response.json().catch(()=>null) as {spreadsheetId?:string;updatedRange?:string;updatedCells?:number;updatedData?:{values?:unknown[][]}}|null
 if(receipt?.spreadsheetId!==id||receipt?.updatedCells!==1||receipt.updatedRange?.replace(/'/g,'')!==`Assets!${address}`||receipt.updatedData?.values?.[0]?.[0]!==amount)throw new Error(`Unexpected receipt. Check Assets!${address} before retrying.`)
 let read:{values?:unknown[][]};try{read=await get(`${path}?valueRenderOption=UNFORMATTED_VALUE`,token)}catch{throw new Error(`Write accepted but verification failed. Check Assets!${address}.`)}
 if(read.values?.[0]?.[0]!==amount)throw new Error(`Read-back mismatch at Assets!${address}. Check Sheets.`)
 return {address,total:amount,url:`https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}/edit#gid=${fresh.sheetId}&range=${address}`}
}
