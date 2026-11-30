export type StressInput={cash:number;income:number;living:number;fixed:number;investment:number;months:number;reserveMonths:number}
export type Shock={incomeDrop:number;expenseRise:number;marketDrop:number;emergency:number}
export type StressRow={month:number;cash:number;gap:number;position:number}
export type StressResult={income:number;living:number;cost:number;net:number;investment:number;loss:number;runway:number|null;firstGap:number|null;reserveTarget:number;reserveGap:number;monthlyToAvoidGap:number;initialGap:number;rows:StressRow[]}
export const normalShock:Shock={incomeDrop:0,expenseRise:0,marketDrop:0,emergency:0}
function bounded(n:number,min:number,max:number,label:string,integer=false){if(!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isInteger(n)))throw Error(`${label}: masukkan nilai ${min}–${max}${integer?' (bilangan bulat)':''}.`)}
export function financialStress(i:StressInput,s:Shock):StressResult{
 for(const k of ['cash','income','living','fixed','investment'] as const)bounded(i[k],0,1e12,k,true)
 bounded(i.months,1,36,'Periode',true);bounded(i.reserveMonths,1,12,'Target cadangan',true)
 bounded(s.incomeDrop,0,100,'Penurunan pemasukan');bounded(s.expenseRise,0,300,'Kenaikan biaya');bounded(s.marketDrop,0,100,'Penurunan investasi');bounded(s.emergency,0,1e12,'Kebutuhan mendadak',true)
 const income=Math.round(i.income*(1-s.incomeDrop/100)),living=Math.round(i.living*(1+s.expenseRise/100)),cost=living+i.fixed,net=income-cost
 const loss=Math.round(i.investment*s.marketDrop/100),investment=i.investment-loss
 const initial=i.cash-s.emergency,rows:StressRow[]=Array.from({length:i.months+1},(_,month)=>{const position=initial+month*net;return {month,position,cash:Math.max(0,position),gap:Math.max(0,-position)}})
 const firstGap=rows.find(r=>r.gap>0)?.month??null
 const runway=initial<0?0:net<0?initial/(-net):null
 const reserveTarget=cost*i.reserveMonths,reserveGap=Math.max(0,reserveTarget-rows[rows.length-1].position)
 // Only monthly flows can cover end-of-month deficits; an immediate gap needs separate funding at time zero.
 const monthlyToAvoidGap=Math.max(0,...rows.slice(1).map(r=>Math.ceil(r.gap/r.month)))
 return {income,living,cost,net,investment,loss,runway,firstGap,reserveTarget,reserveGap,monthlyToAvoidGap,initialGap:Math.max(0,-initial),rows}
}
