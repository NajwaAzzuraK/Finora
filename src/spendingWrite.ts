import {dateISO} from './financeMapping'
import type {Spending} from './financeMapping'
export type ExpenseInput={date:string;description:string;category:string;amount:number}
type Get=<T>(path:string,token:string)=>Promise<T>
type Cell={userEnteredValue?:Record<string,unknown>;effectiveValue?:Record<string,unknown>;effectiveFormat?:{numberFormat?:{type?:string}};dataValidation?:{condition?:{type?:string}}}
type Merge={startRowIndex?:number;endRowIndex?:number;startColumnIndex?:number;endColumnIndex?:number}
type Grid={properties:{sheetId:number;title:string};merges?:Merge[];data?:{startRow?:number;startColumn?:number;rowData?:{values?:Cell[]}[]}[]}
const blank=(v:unknown)=>v===null||v===undefined||v===''
export function nextSpendingRow(rows:unknown[][]){let last=7;rows.forEach((r,i)=>{if(r.slice(1,6).some(v=>!blank(v))||(r[0]!==false&&!blank(r[0])))last=i+8});if(last>=810)throw new Error('No verified category-validation row remains (template limit 810). Extend and inspect the template before adding more.');return last+1}
export function validateExpense(input:ExpenseInput,year:number,categories:string[]){if(dateISO(input.date)!==input.date||!input.date.startsWith(`${year}-`))throw new Error(`Choose a valid date in ${year}.`);if(!input.description.trim()||input.description.trim().length>200)throw new Error('Description must contain 1–200 characters.');if(!categories.includes(input.category))throw new Error('Select a category defined in Budgeting.');if(!Number.isSafeInteger(input.amount)||input.amount<=0)throw new Error('Amount must be a positive whole rupiah value.');}
export function checkTarget(sheet:Grid,row:number){const grid=sheet.data?.find(d=>(d.startRow??0)===row-1&&(d.startColumn??0)===1);if(!grid)throw new Error('Could not verify the target row. No write made.');const cells=grid.rowData?.[0]?.values??[];const occupied=(c:Cell|undefined)=>!!c&&(Object.keys(c.userEnteredValue??{}).length>0||Object.keys(c.effectiveValue??{}).length>0);if(cells.slice(1,6).some(occupied))throw new Error('Target row is no longer empty. Sync and try again.');const check=cells[0];if(check?.userEnteredValue&&check.userEnteredValue.boolValue!==false)throw new Error('Target checkbox is not empty/unchecked. No write made.');if(!['DATE','DATE_TIME'].includes(cells[1]?.effectiveFormat?.numberFormat?.type??''))throw new Error('Target date cell is not date-formatted. No write made.');if(!['ONE_OF_RANGE','ONE_OF_LIST'].includes(cells[4]?.dataValidation?.condition?.type??''))throw new Error('Category validation missing in target row. No write made.');const overlapping=(sheet.merges??[]).filter(m=>(m.startRowIndex??0)<=row-1&&(m.endRowIndex??0)>row-1&&(m.startColumnIndex??0)<7&&(m.endColumnIndex??0)>2);// The template mixes plain D/E cells and row-local D:E merges. Both are safe: D is the description anchor, and E is never written. Reject any other merge intersecting C:G.
if(overlapping.length>1||(overlapping.length===1&&!(overlapping[0].startRowIndex===row-1&&overlapping[0].endRowIndex===row&&overlapping[0].startColumnIndex===3&&overlapping[0].endColumnIndex===5)))throw new Error('Unexpected merged cells intersect the target input row. No write made.');}
export function buildRequests(sheetId:number,row:number,input:ExpenseInput){const serial=(Date.parse(input.date+'T00:00:00Z')-Date.UTC(1899,11,30))/86400000;const values=[{col:2,value:{numberValue:serial}},{col:3,value:{stringValue:input.description.trim()}},{col:5,value:{stringValue:input.category}},{col:6,value:{numberValue:input.amount}}];return values.map(({col,value})=>({updateCells:{start:{sheetId,rowIndex:row-1,columnIndex:col},rows:[{values:[{userEnteredValue:value}]}],fields:'userEnteredValue'}}))}
export async function addExpense(id:string,token:string,input:ExpenseInput,year:number,get:Get,stillActive:()=>boolean){const base=encodeURIComponent(id);const q=new URLSearchParams({valueRenderOption:'FORMULA',majorDimension:'ROWS'});for(const r of ["'Spending'!B6:G","'Budgeting'!B23:B42","'Report'!K2"]){q.append('ranges',r)}const result=await get<{valueRanges?:{values?:unknown[][]}[]}>(`${base}/values:batchGet?${q}`,token);const ranges=result.valueRanges??[];if(ranges.length!==3)throw new Error('Incomplete response. No write made.');const rows=ranges[0].values??[];const h=rows[0]??[];if([h[1],h[2],h[4],h[5]].map(v=>String(v).trim().toLowerCase()).join('|')!=='date|description|category|total')throw new Error('Spending headers changed. No write made.');if(Number(ranges[2].values?.[0]?.[0])!==year){ // Report K2 may be formula: verify evaluated value separately
 const report=await get<{values?:unknown[][]}>(`${base}/values/${encodeURIComponent("'Report'!K2")}?valueRenderOption=UNFORMATTED_VALUE`,token);if(report.values?.[0]?.[0]!==year)throw new Error('Report year changed. Sync first.');}
// Categories may be references, so use evaluated values, not formula text.
const cat=await get<{values?:unknown[][]}>(`${base}/values/${encodeURIComponent("'Budgeting'!B23:B42")}?valueRenderOption=UNFORMATTED_VALUE`,token);const categories=(cat.values??[]).map(r=>String(r[0]??'').trim()).filter(Boolean);validateExpense(input,year,categories);const row=nextSpendingRow(rows.slice(2));const gridQuery=new URLSearchParams({ranges:`'Spending'!B${row}:G${row}`,fields:'sheets(properties(sheetId,title),merges,data(startRow,startColumn,rowData(values(userEnteredValue,effectiveValue,effectiveFormat(numberFormat),dataValidation(condition(type))))))'});const grid=await get<{sheets?:Grid[]}>(`${base}?${gridQuery}`,token);const sheet=grid.sheets?.find(s=>s.properties.title==='Spending');if(!sheet)throw new Error('Spending tab not found. No write made.');checkTarget(sheet,row);if(!stillActive())throw new Error('Connection changed. No write made.');
// One atomic batch, no retries. Only userEnteredValue fields are changed.
let response:Response;try{response=await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${base}:batchUpdate`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({requests:buildRequests(sheet.properties.sheetId,row,input)})})}catch{throw new Error('Save result unknown. Check Spending in Google Sheets before trying again; do not submit twice.')}if(!response.ok)throw new Error(`Save returned HTTP ${response.status}. Check the sheet before retrying; no automatic retry.`);return row}

// A row number is NOT a permanent ID. Compare the entire original input row and
// reject indistinguishable duplicates; never search and silently move a target.
const normalized=(v:unknown)=>blank(v)?null:v
const sameRow=(a:unknown[],b:unknown[])=>Array.from({length:6},(_,i)=>normalized(a[i])===normalized(b[i])).every(Boolean)
const signature=(r:unknown[])=>JSON.stringify([dateISO(r[1]),String(r[2]??'').trim(),String(r[4]??'').trim(),r[5]])
function cellValue(v:Record<string,unknown>|undefined):unknown {if(!v)return null;for(const k of ['numberValue','stringValue','boolValue'])if(k in v)return v[k];throw new Error('Unsupported cell value. No write made.')}
export function verifyExisting(sheet:Grid,target:Spending,editing:boolean){
 const row=target.row;const g=sheet.data?.find(d=>(d.startRow??0)===row-1&&(d.startColumn??0)===1);if(!g||!g.rowData?.[0])throw new Error('Cannot verify the selected row. No write made.')
 const cells=g.rowData[0].values??[]
 if(cells.slice(0,6).some(c=>c.userEnteredValue&&'formulaValue' in c.userEnteredValue))throw new Error('This row contains a formula. Edit or delete it manually in Google Sheets.')
 const actual=Array.from({length:6},(_,i)=>cellValue(cells[i]?.effectiveValue))
 const entered=Array.from({length:6},(_,i)=>cellValue(cells[i]?.userEnteredValue))
 if(!sameRow(actual,target.source)||!sameRow(entered,target.source))throw new Error('Selected transaction changed or contains derived values. Sync Now and select again.')
 if(!blank(actual[3]))throw new Error('Column E is occupied. Edit this row in Sheets instead.')
 if(!blank(actual[0])&&typeof actual[0]!=='boolean')throw new Error('Unexpected checkbox value. No write made.')
 const merges=(sheet.merges??[]).filter(m=>(m.startRowIndex??0)<=row-1&&(m.endRowIndex??0)>row-1&&(m.startColumnIndex??0)<7&&(m.endColumnIndex??0)>1)
 if(merges.some(m=>!(m.startRowIndex===row-1&&m.endRowIndex===row&&m.startColumnIndex===3&&m.endColumnIndex===5))||merges.length>1)throw new Error('Unexpected merged cells. No write made.')
 if(editing&&(!['DATE','DATE_TIME'].includes(cells[1]?.effectiveFormat?.numberFormat?.type??'')||!['ONE_OF_LIST','ONE_OF_RANGE'].includes(cells[4]?.dataValidation?.condition?.type??'')))throw new Error('Date format or category validation missing. Edit this row in Sheets instead.')
 if(!editing&&actual[0]===true&&cells[0]?.dataValidation?.condition?.type!=='BOOLEAN')throw new Error('Cannot safely reset this checkbox. Delete manually in Sheets.')
 return actual[0]===true
}
export function deleteRequests(sheetId:number,row:number,resetCheck:boolean){
 const cols=[2,3,5,6];return [...cols.map(columnIndex=>({updateCells:{start:{sheetId,rowIndex:row-1,columnIndex},rows:[{values:[{}]}],fields:'userEnteredValue'}})),...(resetCheck?[{updateCells:{start:{sheetId,rowIndex:row-1,columnIndex:1},rows:[{values:[{userEnteredValue:{boolValue:false}}]}],fields:'userEnteredValue'}}]:[])]
}
export async function changeExpense(id:string,token:string,target:Spending,input:ExpenseInput|null,year:number,get:Get,stillActive:()=>boolean){
 if(!Number.isInteger(target.row)||target.row<8||target.source.length!==6||!target.date.startsWith(`${year}-`))throw new Error('Invalid transaction selection. No write made.')
 const base=encodeURIComponent(id);const q=new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE',dateTimeRenderOption:'SERIAL_NUMBER',majorDimension:'ROWS'});for(const r of ["'Spending'!B6:G","'Budgeting'!B23:B42","'Report'!K2"])q.append('ranges',r)
 const ranges=(await get<{valueRanges?:{values?:unknown[][]}[]}>(`${base}/values:batchGet?${q}`,token)).valueRanges??[]
 if(ranges.length!==3||ranges[2].values?.[0]?.[0]!==year)throw new Error('Spreadsheet structure or year changed. Sync first.')
 const rows=ranges[0].values??[],h=rows[0]??[]
 if([h[1],h[2],h[4],h[5]].map(v=>String(v).trim().toLowerCase()).join('|')!=='date|description|category|total')throw new Error('Spending headers changed. No write made.')
 if(!sameRow(rows[target.row-6]??[],target.source))throw new Error('Selected row has changed or moved. Sync Now and select again.')
 if(rows.slice(2).filter(r=>signature(r)===signature(target.source)).length!==1)throw new Error('Identical transactions found. To avoid changing the wrong row, manage these manually in Sheets.')
 if(input)validateExpense(input,year,(ranges[1].values??[]).map(r=>String(r[0]??'').trim()).filter(Boolean))
 const q2=new URLSearchParams({ranges:`'Spending'!B${target.row}:G${target.row}`,fields:'sheets(properties(sheetId,title),merges,data(startRow,startColumn,rowData(values(userEnteredValue,effectiveValue,effectiveFormat(numberFormat),dataValidation(condition(type))))))'})
 const sheet=(await get<{sheets?:Grid[]}>(`${base}?${q2}`,token)).sheets?.find(s=>s.properties.title==='Spending');if(!sheet)throw new Error('Spending tab not found. No write made.')
 const resetCheck=verifyExisting(sheet,target,!!input)
 if(!stillActive())throw new Error('Connection changed. No write made.')
 const requests=input?buildRequests(sheet.properties.sheetId,target.row,input):deleteRequests(sheet.properties.sheetId,target.row,resetCheck)
 let res:Response;try{res=await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${base}:batchUpdate`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({requests})})}catch{throw new Error('Write result unknown. Check the original row in Sheets before retrying.')}
 if(!res.ok)throw new Error(`Write returned HTTP ${res.status}. Check the sheet before retrying.`)
 return target.row
}
