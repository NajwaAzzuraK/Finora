export type Row = unknown[]
export type Spending = {row:number;date:string;description:string;category:string;amount:number;source:Row}
export type Item = {row:number;name:string;amount:number|null}
export type Month = {month:number;income:number|null;savings:number|null;budget:number|null;incomeItems:Item[];savingsItems:Item[];budgetItems:Item[]}
export type Finance = {year:number;spending:Spending[];months:Month[];asset:number|null;skipped:number;incomplete:number;outsideYear:number;warnings:string[];reportMonth:number|null}
export const monthNames=['January','February','March','April','May','June','July','August','September','October','November','December']
export const money=(n:number|null)=>n===null?'—':new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n)
const txt=(x:unknown)=>typeof x==='string'?x.trim():''
const blank=(x:unknown)=>x===undefined||x===null||x===''
export function numeric(x:unknown):number|null {return typeof x==='number'&&Number.isFinite(x)?x:null}
const inputAmount=(x:unknown)=>blank(x)?0:numeric(x)
export function dateISO(x:unknown):string|null {
  if(typeof x==='number'&&Number.isFinite(x)&&x>=2&&x<100000){return new Date(Date.UTC(1899,11,30)+Math.floor(x)*86400000).toISOString().slice(0,10)}
  if(typeof x!=='string')return null
  const s=x.trim();const a=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);const b=s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  const p=a?[a[1],a[2],a[3]]:b?[b[3],b[2],b[1]]:null;if(!p)return null
  const iso=`${p[0]}-${p[1].padStart(2,'0')}-${p[2].padStart(2,'0')}`;const d=new Date(iso+'T00:00:00Z');return !isNaN(d.getTime())&&d.toISOString().slice(0,10)===iso?iso:null
}
export function mapFinance(spending:Row[],budget:Row[],report:Row[],assets:Row[]):Finance {
  // Ranges start at Spending B6, Budgeting B2, Report K2, Assets D8.
  const h=spending[0]??[];if([h[1],h[2],h[4],h[5]].map(txt).map(s=>s.toLowerCase()).join('|')!=='date|description|category|total')throw new Error('Spending!B6:G6 does not match Date / Description / Category / Total. Select the correct spreadsheet or restore its headers.')
  const at=(r:number,c:number)=>budget[r-2]?.[c]
  for(const [r,label] of [[4,'Income Sources'],[12,'Savings List'],[22,'Budgeting List']] as const)if(txt(at(r,0))!==label)throw new Error(`Budgeting!B${r} does not match ${label}. No data imported.`)
  const year=numeric(report[0]?.[0]);if(year===null||!Number.isInteger(year)||year<1900||year>2100)throw new Error('Report!K2 must contain a valid numeric year.')
  const names=monthNames.map(n=>n.toLowerCase());const cols=names.map(n=>(budget[0]??[]).findIndex((v,i)=>i>0&&txt(v).toLowerCase()===n));if(cols.some(c=>c<1)||new Set(cols).size!==12)throw new Error('Budgeting!C2:N2 must contain all 12 month names (January–December).')
  const warnings:string[]=[];let skipped=0,incomplete=0,outsideYear=0
  const transactions:Spending[]=[]
  spending.slice(2).forEach((r,i)=>{if([r[1],r[2],r[4],r[5]].every(blank))return;const date=dateISO(r[1]);const amount=numeric(r[5]);if(!date||amount===null){skipped++;return}const description=txt(r[2]),category=txt(r[4]);if(!description||!category)incomplete++;if(!date.startsWith(String(year)+'-'))outsideYear++;transactions.push({row:i+8,date,description:description||'(No description)',category:category||'(Uncategorized)',amount,source:Array.from({length:6},(_,j)=>r[j]??null)})})
  const months=cols.map((c,m)=>{const items=(start:number,end:number):Item[]=>Array.from({length:end-start+1},(_,i)=>{const r=start+i;return {row:r,name:txt(at(r,0)),amount:inputAmount(at(r,c))}}).filter(i=>i.name||i.amount!==0).map(i=>({...i,name:i.name||`Unnamed row ${i.row}`}));return {month:m+1,income:numeric(at(10,c)),savings:numeric(at(19,c)),budget:numeric(at(43,c)),incomeItems:items(5,9),savingsItems:items(13,18),budgetItems:items(23,42)}})
  if(months.some(m=>[m.income,m.savings,m.budget].includes(null)))warnings.push('Some Budgeting total cells have missing or nonnumeric values; shown as — rather than zero.')
  if(skipped)warnings.push(`${skipped} Spending row(s) excluded: invalid/missing date or numeric total. Check the source cells.`)
  if(incomplete)warnings.push(`${incomplete} imported row(s) lack a description or category; retained in totals.`)
  if(outsideYear)warnings.push(`${outsideYear} transaction(s) outside Report year ${year}; excluded from this annual dashboard.`)
  const reportMonth=names.indexOf(txt(report[1]?.[0]).toLowerCase())+1
  return {year,spending:transactions,months,asset:numeric(assets[0]?.[0]),skipped,incomplete,outsideYear,warnings,reportMonth:reportMonth||null}
}
export function summarize(f:Finance,m:number){const month=f.months[m-1];const spending=f.spending.filter(t=>t.date.slice(0,7)===`${f.year}-${String(m).padStart(2,'0')}`);const actual=spending.reduce((s,t)=>s+t.amount,0);const byCategory=new Map<string,number>();spending.forEach(t=>byCategory.set(t.category,(byCategory.get(t.category)??0)+t.amount));const budgets=new Map<string,number|null>();month.budgetItems.forEach(t=>{const old=budgets.get(t.name);budgets.set(t.name,t.amount===null||old===null?null:(old??0)+t.amount)});const breakdown=Array.from(new Set([...budgets.keys(),...byCategory.keys()])).map(name=>{const allocation=budgets.get(name)??(budgets.has(name)?null:0);const spent=byCategory.get(name)??0;return {name,allocation,spent,remaining:allocation===null?null:allocation-spent}}).sort((a,b)=>b.spent-a.spent);return {month,spending,actual,breakdown,balance:month.income===null?null:month.income-actual,remaining:month.budget===null?null:month.budget-actual}}
