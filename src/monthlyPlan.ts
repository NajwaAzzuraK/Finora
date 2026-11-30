import { plan } from './allocationPlanner'
import type { Inputs } from './allocationPlanner'
export type GoalInput={name:string;target:number;saved:number;share:number;deadline:number}
export function monthlyPlan(i:Inputs,g:GoalInput){
 const p=plan(i)
 if(!g.name.trim()||g.name.length>80||![g.target,g.saved].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1e12)||g.target<=0||!Number.isInteger(g.share)||g.share<0||g.share>100||!Number.isInteger(g.deadline)||g.deadline<1||g.deadline>120)throw Error('Isi nama, target positif, saldo terpisah, persentase 0–100, dan tenggat 1–120 bulan.')
 const surplus=i.monthlySurplus??0
 const available=Math.max(0,surplus)
 const starter=Math.min(p.emergencyGap,Math.max(0,i.essential-(i.reserve+p.allocations[1].amount)))
 const original=[p.commitmentGap,starter,p.debtGap,p.emergencyGap-starter,p.goalGap]
 const outstanding=original.reduce((a,b)=>a+b,0)
 const priorityMonths=outstanding===0?0:available>0?Math.ceil(outstanding/available):null
 const goalGap=Math.max(0,g.target-g.saved)
 const contribution=Math.floor(available*g.share/100)
 const eta=goalGap===0?0:priorityMonths===null||contribution===0?null:priorityMonths+Math.ceil(goalGap/contribution)
 const monthsForGoal=priorityMonths===null?0:Math.max(0,g.deadline-priorityMonths)
 const atDeadline=Math.min(g.target,g.saved+monthsForGoal*contribution)
 const required=goalGap===0?0:monthsForGoal>0?Math.ceil(goalGap/monthsForGoal):null
 let gaps=[...original], saved=Math.min(g.saved,g.target)
 const rows=Array.from({length:12},(_,idx)=>{
   let left=available;const hadPriority=gaps.some(n=>n>0)
   const allocations=gaps.map((n,j)=>{const a=Math.min(n,left);left-=a;gaps[j]-=a;return a})
   const goal=hadPriority?0:Math.min(contribution,left,Math.max(0,g.target-saved));saved+=goal;left-=goal
   return {month:idx+1,allocations,goal,saved,unallocated:left,remainingPriority:gaps.reduce((a,b)=>a+b,0)}
 })
 return {rows,priorityMonths,eta,goalGap,contribution,atDeadline,required,shortfall:Math.max(0,g.target-atDeadline),outstanding,surplus,knownSurplus:i.monthlySurplus!==null}
}
