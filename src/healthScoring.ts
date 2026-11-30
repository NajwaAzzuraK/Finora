import {summarize} from './financeMapping'
import type {Finance} from './financeMapping'
export type Dimension={name:string;weight:number;points:number|null;value:string;rule:string;note:string}
const clamp=(x:number)=>Math.max(0,Math.min(1,x))
const pct=(x:number)=>`${(100*x).toFixed(1)}%`
const usable=(x:number|null):x is number=>x!==null&&Number.isFinite(x)
export function healthScore(data:Finance,month:number,now=new Date()){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'numeric'}).formatToParts(now)
 const year=Number(parts.find(p=>p.type==='year')?.value), current=Number(parts.find(p=>p.type==='month')?.value)
 const closed=data.year<year||(data.year===year&&month<current), future=data.year>year||(data.year===year&&month>current)
 const s=summarize(data,month), m=s.month
 const validIncome=usable(m.income)&&m.income>0, hasExpenses=s.spending.length>0, validSpending=hasExpenses&&s.actual>=0
 const room=validIncome&&validSpending?1-s.actual/m.income!:null
 const savings=validIncome&&usable(m.savings)&&m.savings>=0?m.savings/m.income!:null
 const positive=s.breakdown.filter(x=>x.spent>0), positiveTotal=positive.reduce((a,x)=>a+x.spent,0)
 const hasBudget=usable(m.budget)&&m.budget>0&&m.budgetItems.some(x=>usable(x.amount)&&x.amount>0)
 const budgetKnown=hasBudget&&positive.every(x=>x.allocation!==null&&x.allocation>=0&&x.name!=='(Uncategorized)')
 const covered=budgetKnown&&positiveTotal>0?positive.reduce((a,x)=>a+Math.min(x.spent,x.allocation!),0)/positiveTotal:null
 const unbudgeted=positive.filter(x=>x.allocation===0).reduce((a,x)=>a+x.spent,0)
 const history=month>=3?Array.from({length:3},(_,i)=>summarize(data,month-2+i)):[]
 const cashKnown=history.length===3&&history.every(x=>usable(x.month.income)&&x.month.income>0&&x.spending.length>0&&x.actual>=0)
 const consistency=cashKnown?history.filter(x=>x.balance!==null&&x.balance>=0).length/3:null
 const dimensions:Dimension[]=[
 {name:'Recorded cash-flow margin',weight:35,points:room===null?null:35*clamp(room/.2),value:room===null?'—':pct(room),rule:'35 × clamp((income − spending) / income ÷ 20%, 0, 1)',note:room===null?'Requires positive income and recorded, nonnegative net spending.':'Full points at a 20% recorded cash-flow margin; no points when spending meets or exceeds income.'},
 {name:'Planned savings rate',weight:25,points:savings===null?null:25*clamp(savings/.2),value:savings===null?'—':pct(savings),rule:'25 × clamp(planned savings / income ÷ 20%, 0, 1)',note:savings===null?'Requires positive income and a valid savings allocation.':'Measures planned allocations only, not actual bank deposits.'},
 {name:'Budget alignment',weight:25,points:covered===null?null:25*clamp(covered),value:covered===null?'—':pct(covered),rule:'25 × sum(min(positive net category spending, category budget)) / sum(positive net category spending)',note:covered===null?'Requires positive budget and spending, and known category allocations.':'Unallocated and above-budget amounts receive no credit; refunds reduce net category spending.'},
 {name:'Cash-flow consistency',weight:15,points:consistency===null?null:15*consistency,value:consistency===null?'—':`${Math.round(consistency*3)} / 3 months`,rule:'15 × share of last three months with nonnegative recorded cash flow',note:consistency===null?'Requires three consecutive months with positive income and recorded spending.':'Uses selected month and previous two months of this workbook year.'}
 ]
 const available=dimensions.filter(d=>d.points!==null).reduce((a,d)=>a+d.weight,0)
 const points=dimensions.reduce((a,d)=>a+(d.points??0),0)
 const score=!future&&available===100?Math.round(points):null
 const band=score===null?'Not rated':score>=80?'Strong recorded indicators':score>=60?'Mixed recorded indicators':'Needs review'
 const provisional=!closed||data.skipped>0||data.incomplete>0
 return {dimensions,available,points,score,band,closed,future,provisional,room,savings,covered,unbudgeted,consistency,month:m,actual:s.actual,count:s.spending.length}
}
