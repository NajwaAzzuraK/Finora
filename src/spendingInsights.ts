export type ExpenseRecord = {date:string;category:string;amount:number}
export type MonthSummary = {month:string;total:number|null;count:number;categories:Map<string,number>;refunds:number}
export function shiftMonth(month:string,offset:number):string {
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw Error('Invalid month')
  const [y,m]=month.split('-').map(Number)
  const i=y*12+m-1+offset
  return `${String(Math.floor(i/12)).padStart(4,'0')}-${String((i%12+12)%12+1).padStart(2,'0')}`
}
export function lastCompletedMonth(now=new Date()):string {
  return shiftMonth(`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`,-1)
}
export function summarizeSpending(records:ExpenseRecord[],month:string):MonthSummary {
  const categories=new Map<string,number>();let count=0,total=0,refunds=0
  for(const row of records){
    if(row.date.slice(0,7)!==month||!Number.isFinite(row.amount))continue
    const key=row.category.trim()||'(Uncategorized)'
    categories.set(key,(categories.get(key)??0)+row.amount)
    total+=row.amount;count++;if(row.amount<0)refunds++
  }
  return {month,total:count?total:null,count,categories,refunds}
}
export const percentChange=(current:number|null,previous:number|null):number|null=>current===null||previous===null||previous<=0?null:100*(current-previous)/previous
export function spendingReport(records:ExpenseRecord[],month:string){
  const history=Array.from({length:6},(_,i)=>summarizeSpending(records,shiftMonth(month,i-5)))
  const current=history[5],previous=history[4],recent=history.slice(-3)
  const average=recent.every(x=>x.total!==null)?recent.reduce((s,x)=>s+(x.total as number),0)/3:null
  const categories=Array.from(new Set([...current.categories.keys(),...previous.categories.keys()])).map(name=>{
    const amount=current.total===null?null:current.categories.get(name)??0
    const prior=previous.total===null?null:previous.categories.get(name)??0
    return {name,amount,prior,delta:amount===null||prior===null?null:amount-prior,percent:percentChange(amount,prior)}
  }).sort((a,b)=>(b.amount??0)-(a.amount??0)||a.name.localeCompare(b.name))
  return {history,current,previous,average,categories,change:percentChange(current.total,previous.total)}
}
export function savingsScenario(categories:ReturnType<typeof spendingReport>['categories'],cuts:Record<string,number>){
  const rows=categories.filter(c=>c.amount!==null&&c.amount>0).map(c=>{
    const rate=Object.prototype.hasOwnProperty.call(cuts,c.name)?cuts[c.name]:0
    if(!Number.isFinite(rate)||rate<0||rate>100)throw Error('Reduction must be between 0 and 100 percent')
    return {name:c.name,base:c.amount as number,rate,saving:Math.floor((c.amount as number)*rate/100)}
  }).filter(c=>c.rate>0)
  const monthly=rows.reduce((s,c)=>s+c.saving,0)
  return {rows,monthly,annual:monthly*12}
}
