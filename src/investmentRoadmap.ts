export type RoadmapInput={initial:number;monthly:number;years:number;inflation:number;rates:[number,number,number];goal:number}
export type RoadmapRow={year:number;contributed:number;nominal:number;real:number;growth:number}
export type RoadmapScenario={rate:number;rows:RoadmapRow[];requiredMonthly:number;goalMonth:number|null}
export function investmentRoadmap(i:RoadmapInput):RoadmapScenario[]{
  if(![i.initial,i.monthly,i.goal].every(x=>Number.isFinite(x)&&x>=0&&x<=1e12))throw Error('Nominal harus antara 0 dan Rp1 triliun.')
  if(!Number.isInteger(i.years)||i.years<1||i.years>30)throw Error('Jangka waktu harus 1–30 tahun.')
  if(!Number.isFinite(i.inflation)||i.inflation<0||i.inflation>30)throw Error('Inflasi harus 0–30%.')
  if(i.rates.length!==3||!i.rates.every(r=>Number.isFinite(r)&&r>=-50&&r<=50)||i.rates[0]>i.rates[1]||i.rates[1]>i.rates[2])throw Error('Imbal hasil harus -50% hingga 50%, urut dari rendah ke tinggi.')
  const months=i.years*12, inflationFactor=1+i.inflation/100
  return i.rates.map(rate=>{
    const factor=Math.pow(1+rate/100,1/12)
    let balance=i.initial, initialFactor=1, annuity=0, goalMonth:number|null=i.goal>0&&i.initial>=i.goal?0:null
    const rows:RoadmapRow[]=[{year:0,contributed:i.initial,nominal:i.initial,real:i.initial,growth:0}]
    for(let m=1;m<=months;m++){
      balance=balance*factor+i.monthly
      initialFactor*=factor;annuity=annuity*factor+1
      const real=balance/Math.pow(inflationFactor,m/12)
      if(i.goal>0&&goalMonth===null&&real>=i.goal)goalMonth=m
      if(m%12===0){const contributed=i.initial+i.monthly*m;rows.push({year:m/12,contributed,nominal:balance,real,growth:balance-contributed})}
    }
    const requiredMonthly=i.goal>0?Math.ceil(Math.max(0,(i.goal*Math.pow(inflationFactor,i.years)-i.initial*initialFactor)/annuity)):0
    return {rate,rows,requiredMonthly,goalMonth}
  })
}
