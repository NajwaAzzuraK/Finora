import {monthNames} from './financeMapping'
export type IncomeSelection={year:number;month:number;row:number;name:string;expected:number|null}
export type IncomeSnapshot={selection:IncomeSelection;sheetId:number;col:number;value:number;formula:string|null;blank:boolean}
export type IncomeMode='add'|'set'
type Get=<T>(path:string,token:string)=>Promise<T>
type Cell={userEnteredValue?:{numberValue?:number;formulaValue?:string};effectiveValue?:{numberValue?:number}}
const validAmount=(n:number)=>Number.isSafeInteger(n)&&n>=0
export function incomeUpdate(s:IncomeSnapshot,mode:IncomeMode,amount:number){
 if(!validAmount(amount)||(mode==='add'&&amount===0))throw new Error('Enter a valid whole rupiah amount (positive for Add).')
 if(mode==='set'&&s.formula!==null)throw new Error('Formula cells cannot be replaced. Use Add income or edit in Sheets.')
 const total=mode==='add'?s.value+amount:amount
 if(!validAmount(total))throw new Error('Result must be a nonnegative safe whole rupiah amount.')
 if(s.formula!==null){if(!/^=\s*\d+(?:\s*[+-]\s*\d+)*\s*$/.test(s.formula))throw new Error('Complex income formula. Add income directly in Sheets.');return {total,entered:{formulaValue:`${s.formula.trim()}+${amount}`}}}
 return {total,entered:{numberValue:total}}
}
export async function inspectIncome(id:string,token:string,s:IncomeSelection,get:Get):Promise<IncomeSnapshot>{
 if(!Number.isInteger(s.row)||s.row<5||s.row>9||!Number.isInteger(s.month)||s.month<1||s.month>12||!s.name||s.name.startsWith('Unnamed row '))throw new Error('Choose a valid income source and month.')
 const base=encodeURIComponent(id),q=new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE',majorDimension:'ROWS'});for(const r of ["'Budgeting'!B2:N10","'Report'!K2"])q.append('ranges',r)
 const result=await get<{valueRanges?:{values?:unknown[][]}[]}>(`${base}/values:batchGet?${q}`,token)
 const b=result.valueRanges?.[0]?.values??[]; const year=result.valueRanges?.[1]?.values?.[0]?.[0]
 if(year!==s.year||b[2]?.[0]!=='Income Sources'||b[8]?.[0]!=='Total'||String(b[s.row-2]?.[0]??'').trim()!==s.name)throw new Error('Budgeting source or year changed. Sync Now first.')
 const matches=(b[0]??[]).map((v,i)=>String(v).trim().toLowerCase()===monthNames[s.month-1].toLowerCase()?i:-1).filter(i=>i>=1&&i<=12)
 if(matches.length!==1)throw new Error('Month header is missing or ambiguous.')
 const index=matches[0],col=index+1,letter=String.fromCharCode(65+col),raw=b[s.row-2]?.[index],value=raw===undefined||raw===null||raw===''?0:raw
 if(typeof value!=='number'||!validAmount(value)||value!==s.expected)throw new Error('Income value changed or is not a valid numeric total. Sync Now first.')
 const gq=new URLSearchParams({ranges:`'Budgeting'!${letter}${s.row}`,fields:'sheets(properties(sheetId,title),merges,data(startRow,startColumn,rowData(values(userEnteredValue,effectiveValue))) )'.replace(/ /g,'')})
 const meta=await get<{sheets?:{properties:{sheetId:number;title:string};merges?:{startRowIndex?:number;endRowIndex?:number;startColumnIndex?:number;endColumnIndex?:number}[];data?:{startRow?:number;startColumn?:number;rowData?:{values?:Cell[]}[]}[]}[]}>(`${base}?${gq}`,token)
 const sheet=meta.sheets?.find(x=>x.properties.title==='Budgeting');const grid=sheet?.data?.find(d=>(d.startRow??0)===s.row-1&&(d.startColumn??0)===col)
 if(!sheet||!grid)throw new Error('Cannot verify target income cell.')
 if(sheet.merges?.some(m=>(m.startRowIndex??0)<=s.row-1&&(m.endRowIndex??0)>s.row-1&&(m.startColumnIndex??0)<=col&&(m.endColumnIndex??0)>col))throw new Error('Income cell is merged. No write allowed.')
 const cell=grid.rowData?.[0]?.values?.[0],entered=cell?.userEnteredValue,eff=cell?.effectiveValue
 const blank=!entered||Object.keys(entered).length===0
 const formula=typeof entered?.formulaValue==='string'?entered.formulaValue:null
 if(blank){if(value!==0||Object.keys(eff??{}).length)throw new Error('Derived cell detected. No write allowed.')}
 else if(formula!==null){if(eff?.numberValue!==value||!/^=\s*\d+(?:\s*[+-]\s*\d+)*\s*$/.test(formula))throw new Error('Complex or invalid income formula. Manage directly in Sheets.')}
 else if(entered?.numberValue!==value||eff?.numberValue!==value)throw new Error('Cell changed or is not a direct numeric input.')
 return {selection:s,sheetId:sheet.properties.sheetId,col,value,formula,blank}
}
export async function saveIncome(id:string,token:string,preview:IncomeSnapshot,mode:IncomeMode,amount:number,get:Get,active:()=>boolean){
 const fresh=await inspectIncome(id,token,preview.selection,get)
 if(fresh.sheetId!==preview.sheetId||fresh.col!==preview.col||fresh.value!==preview.value||fresh.formula!==preview.formula||fresh.blank!==preview.blank)throw new Error('Income cell changed since preview. Review again before saving.')
 const update=incomeUpdate(fresh,mode,amount)
 if(!active())throw new Error('Connection changed. No write made.')
 let response:Response
 try{response=await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}:batchUpdate`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({requests:[{updateCells:{start:{sheetId:fresh.sheetId,rowIndex:fresh.selection.row-1,columnIndex:fresh.col},rows:[{values:[{userEnteredValue:update.entered}]}],fields:'userEnteredValue'}}]})})}catch{throw new Error('Save result unknown. Check Budgeting and Sync Now before retrying.')}
 if(!response.ok)throw new Error(`Save returned HTTP ${response.status}. Check Budgeting before retrying.`)
 return update.total
}
