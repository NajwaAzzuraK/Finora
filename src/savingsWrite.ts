import {monthNames} from './financeMapping'
export type SavingsSelection={year:number;month:number;row:number;name:string;expected:number|null}
export type SavingsSnapshot={selection:SavingsSelection;sheetId:number;col:number;value:number;formula:string|null;blank:boolean}
export type SavingsMode='set'
type Get=<T>(path:string,token:string)=>Promise<T>
type Cell={userEnteredValue?:{numberValue?:number;formulaValue?:string};effectiveValue?:{numberValue?:number}}
const validAmount=(n:number)=>Number.isSafeInteger(n)&&n>=0
export function savingsUpdate(s:SavingsSnapshot,mode:SavingsMode,amount:number){
 if(mode!=='set'||!validAmount(amount))throw new Error('Enter a nonnegative whole rupiah savings allocation.')
 if(s.formula!==null)throw new Error('Formula cells cannot be changed. Manage directly in Sheets.')
 return {total:amount,entered:{numberValue:amount}}
}
export async function inspectSavings(id:string,token:string,s:SavingsSelection,get:Get):Promise<SavingsSnapshot>{
 if(!Number.isInteger(s.row)||s.row<13||s.row>18||!Number.isInteger(s.month)||s.month<1||s.month>12||!s.name||s.name.startsWith('Unnamed row '))throw new Error('Choose a valid savings source and month.')
 const base=encodeURIComponent(id),q=new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE',majorDimension:'ROWS'});for(const r of ["'Budgeting'!B2:N19","'Report'!K2"])q.append('ranges',r)
 const result=await get<{valueRanges?:{values?:unknown[][]}[]}>(`${base}/values:batchGet?${q}`,token)
 const b=result.valueRanges?.[0]?.values??[]; const year=result.valueRanges?.[1]?.values?.[0]?.[0]
 if(year!==s.year||b[10]?.[0]!=='Savings List'||b[17]?.[0]!=='Total'||String(b[s.row-2]?.[0]??'').trim()!==s.name||b.slice(11,17).filter(r=>String(r?.[0]??'').trim()===s.name).length!==1)throw new Error('Budgeting source or year changed. Sync Now first.')
 const matches=(b[0]??[]).map((v,i)=>String(v).trim().toLowerCase()===monthNames[s.month-1].toLowerCase()?i:-1).filter(i=>i>=1&&i<=12)
 if(matches.length!==1)throw new Error('Month header is missing or ambiguous.')
 const index=matches[0],col=index+1,letter=String.fromCharCode(65+col),raw=b[s.row-2]?.[index],value=raw===undefined||raw===null||raw===''?0:raw
 if(typeof value!=='number'||!validAmount(value)||value!==s.expected)throw new Error('Savings value changed or is not a valid numeric total. Sync Now first.')
 const gq=new URLSearchParams({ranges:`'Budgeting'!${letter}${s.row}`,fields:'sheets(properties(sheetId,title),merges,data(startRow,startColumn,rowData(values(userEnteredValue,effectiveValue))) )'.replace(/ /g,'')})
 const meta=await get<{sheets?:{properties:{sheetId:number;title:string};merges?:{startRowIndex?:number;endRowIndex?:number;startColumnIndex?:number;endColumnIndex?:number}[];data?:{startRow?:number;startColumn?:number;rowData?:{values?:Cell[]}[]}[]}[]}>(`${base}?${gq}`,token)
 const sheet=meta.sheets?.find(x=>x.properties.title==='Budgeting');const grid=sheet?.data?.find(d=>(d.startRow??0)===s.row-1&&(d.startColumn??0)===col)
 if(!sheet||!grid)throw new Error('Cannot verify target savings cell.')
 if(sheet.merges?.some(m=>(m.startRowIndex??0)<=s.row-1&&(m.endRowIndex??0)>s.row-1&&(m.startColumnIndex??0)<=col&&(m.endColumnIndex??0)>col))throw new Error('Savings cell is merged. No write allowed.')
 const cell=grid.rowData?.[0]?.values?.[0],entered=cell?.userEnteredValue,eff=cell?.effectiveValue
 const blank=!entered||Object.keys(entered).length===0
 const formula=typeof entered?.formulaValue==='string'?entered.formulaValue:null
 if(blank){if(value!==0||Object.keys(eff??{}).length)throw new Error('Derived cell detected. No write allowed.')}
 else if(formula!==null)throw new Error('Savings cell contains a formula. Manage directly in Sheets.')
 else if(entered?.numberValue!==value||eff?.numberValue!==value)throw new Error('Cell changed or is not a direct numeric input.')
 return {selection:s,sheetId:sheet.properties.sheetId,col,value,formula,blank}
}
export async function saveSavings(id:string,token:string,preview:SavingsSnapshot,mode:SavingsMode,amount:number,get:Get,active:()=>boolean){
 const fresh=await inspectSavings(id,token,preview.selection,get)
 if(fresh.sheetId!==preview.sheetId||fresh.col!==preview.col||fresh.value!==preview.value||fresh.formula!==preview.formula||fresh.blank!==preview.blank)throw new Error('Savings cell changed since preview. Review again before saving.')
 const update=savingsUpdate(fresh,mode,amount)
 if(!active())throw new Error('Connection changed. No write made.')
 const address=`${String.fromCharCode(65+fresh.col)}${fresh.selection.row}`
 const range=`'Budgeting'!${address}`
 const path=`${encodeURIComponent(id)}/values/${encodeURIComponent(range)}`
 const q=new URLSearchParams({valueInputOption:'RAW',includeValuesInResponse:'true',responseValueRenderOption:'UNFORMATTED_VALUE'})
 let response:Response
 try{response=await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${path}?${q}`,{method:'PUT',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({range,majorDimension:'ROWS',values:[[update.total]]})})}catch{throw new Error(`Save result unknown for Budgeting!${address}. Check the cell and Sync Now before retrying.`)}
 if(!response.ok){const detail=await response.json().catch(()=>null) as {error?:{message?:string}}|null;throw new Error(`Budgeting!${address}: HTTP ${response.status}. ${detail?.error?.message??'Google rejected the write.'} Check the destination before retrying.`)}
 const receipt=await response.json().catch(()=>null) as {spreadsheetId?:string;updatedRange?:string;updatedCells?:number;updatedData?:{values?:unknown[][]}}|null
 if(!receipt||receipt.spreadsheetId!==id||receipt.updatedCells!==1||receipt.updatedRange?.replace(/'/g,'')!==`Budgeting!${address}`||receipt.updatedData?.values?.[0]?.[0]!==update.total)throw new Error(`Unexpected write confirmation for Budgeting!${address}. Check Sheets and Sync Now before retrying.`)
 let verified:{values?:unknown[][]}
 try{verified=await get(`${path}?valueRenderOption=UNFORMATTED_VALUE`,token)}catch{throw new Error(`Google accepted the write to Budgeting!${address}, but read-back failed. Check the cell and Sync Now before retrying.`)}
 if(verified.values?.[0]?.[0]!==update.total)throw new Error(`Read-back mismatch at Budgeting!${address}. Check Sheets and Sync Now before retrying.`)
 return {address,total:update.total,url:`https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}/edit#gid=${fresh.sheetId}&range=${address}`}
}
