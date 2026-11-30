export type AllocationInput = { ticker: string; value: number; targetPct: number }
const sum = (values: number[]) => values.reduce((a,b)=>a+b,0)
export function rebalance(positions: AllocationInput[], cash: number, tolerance: number) {
  if (!positions.length || positions.length > 30 || new Set(positions.map(p=>p.ticker)).size !== positions.length) throw Error('Gunakan 1–30 saham unik.')
  if (!Number.isSafeInteger(cash) || cash < 0 || cash > 1e12) throw Error('Dana tambahan harus berupa rupiah bulat, 0–1 triliun.')
  if (!Number.isFinite(tolerance) || tolerance < 0 || tolerance > 100) throw Error('Toleransi deviasi harus 0–100 poin persentase.')
  for (const p of positions) if (!/^[A-Z]{4}$/.test(p.ticker) || !Number.isFinite(p.value) || p.value <= 0 || !Number.isFinite(p.targetPct) || p.targetPct < 0 || p.targetPct > 100) throw Error('Nilai pasar dan bobot target tidak valid.')
  const currentTotal = sum(positions.map(p=>p.value)), finalTotal = currentTotal + cash, targetSum = sum(positions.map(p=>p.targetPct))
  if (!Number.isFinite(finalTotal) || finalTotal > Number.MAX_SAFE_INTEGER) throw Error('Nilai portofolio terlalu besar.')
  if (Math.abs(targetSum-100)>0.000001) throw Error('Total bobot target harus 100%.')
  const base = positions.map(p=>{ const target=p.targetPct/targetSum, weight=p.value/currentTotal, desired=target*finalTotal; return {...p,target,weight,desired,delta:desired-p.value} })
  const deficits = sum(base.map(p=>Math.max(0,p.delta)))
  // Proportional funding of deficits at the post-deposit portfolio value. No sales, no orders.
  const rows=base.map(p=>{
    const cashBuy=deficits>0?Math.min(Math.max(0,p.delta),cash*Math.max(0,p.delta)/deficits):0
    const cashWeight=(p.value+cashBuy)/finalTotal
    return {...p,drift:(p.weight-p.target)*100,cashBuy,cashWeight,cashDrift:(cashWeight-p.target)*100, outside:Math.abs((p.weight-p.target)*100)>tolerance+1e-9}
  })
  const buys=sum(rows.map(p=>Math.max(0,p.delta))), sells=sum(rows.map(p=>Math.max(0,-p.delta)))
  const cashUsed=sum(rows.map(p=>p.cashBuy))
  const remainingCash=Math.max(0,cash-cashUsed)
  const driftBefore=sum(rows.map(p=>Math.abs(p.drift)))/2
  const driftAfter=(sum(rows.map(p=>Math.abs(p.cashDrift)))+remainingCash/finalTotal*100)/2
  const hhi=sum(rows.map(p=>p.weight*p.weight)), targetHhi=sum(rows.map(p=>p.target*p.target)), cashHhi=sum(rows.map(p=>p.cashWeight*p.cashWeight))+(remainingCash/finalTotal)**2
  return { rows,currentTotal,finalTotal,buys,sells,cashUsed,remainingCash,driftBefore,driftAfter,hhi,targetHhi,cashHhi,largest:rows.reduce((a,b)=>a.weight>=b.weight?a:b),outsideCount:rows.filter(p=>p.outside).length }
}
export function equalTargets(count:number):string[] {
  if (!Number.isInteger(count)||count<1||count>30) throw Error('Jumlah saham tidak valid.')
  const base=Math.floor(10000/count), remainder=10000%count
  return Array.from({length:count},(_,i)=>((base+(i<remainder?1:0))/100).toFixed(2))
}
