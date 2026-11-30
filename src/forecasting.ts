import type {Finance} from './financeMapping'
export const methods = ['SMA (3 months)', 'WMA (1:2:3)', 'SES (alpha 0.3)', 'Linear trend'] as const
export type Method = typeof methods[number]
export type Observation = {month:number;actual:number;count:number}
export function completedMonth(year:number, now=new Date()):number {
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',year:'numeric',month:'numeric'}).formatToParts(now)
 const y=Number(parts.find(p=>p.type==='year')?.value), m=Number(parts.find(p=>p.type==='month')?.value)
 return year<y?12:year>y?0:m-1
}
export function monthlyHistory(data:Finance,selectedMonth:number,now=new Date()):Observation[]{
 const cutoff=Math.min(12,Math.max(0,selectedMonth),completedMonth(data.year,now))
 const rows=data.spending.filter(t=>t.date.startsWith(`${data.year}-`))
 return Array.from({length:cutoff},(_,i)=>{const items=rows.filter(t=>Number(t.date.slice(5,7))===i+1);return {month:i+1,actual:items.reduce((s,t)=>s+t.amount,0),count:items.length}})
}
export function predict(method:Method,values:number[]):number{
 if(values.length<3||values.some(v=>!Number.isFinite(v)))throw new Error('At least three finite monthly observations required.')
 const last=values.slice(-3);let estimate:number
 switch(method){
 case 'SMA (3 months)': estimate=last.reduce((a,b)=>a+b,0)/3;break
 case 'WMA (1:2:3)': estimate=last.reduce((a,b,i)=>a+(i+1)*b,0)/6;break
 case 'SES (alpha 0.3)': estimate=values.slice(1).reduce((level,v)=>.3*v+.7*level,values[0]);break
 case 'Linear trend': {const n=values.length,xbar=(n+1)/2,ybar=values.reduce((a,b)=>a+b,0)/n;const slope=values.reduce((s,y,i)=>s+(i+1-xbar)*(y-ybar),0)/values.reduce((s,_,i)=>s+(i+1-xbar)**2,0);estimate=ybar+slope*(n+1-xbar);break}
 }
 return Math.max(0,estimate)
}
export function evaluate(values:number[]){
 if(values.length<5)return []
 return methods.map(method=>{
  const points=values.slice(4).map((actual,i)=>({month:i+5,actual,forecast:predict(method,values.slice(0,i+4))}))
  const n=points.length,errors=points.map(p=>p.forecast-p.actual), valid=points.filter(p=>p.actual!==0)
  return {method,points,n,mae:errors.reduce((s,e)=>s+Math.abs(e),0)/n,rmse:Math.sqrt(errors.reduce((s,e)=>s+e*e,0)/n),mape:valid.length?100*valid.reduce((s,p)=>s+Math.abs((p.forecast-p.actual)/p.actual),0)/valid.length:null,mapeN:valid.length,next:predict(method,values)}
 }).sort((a,b)=>a.mae-b.mae||a.rmse-b.rmse)
}
