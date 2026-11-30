export type Profile='Conservative'|'Moderate'|'Growth'
export type Horizon='Under 1 year'|'1–3 years'|'3–5 years'|'Over 5 years'
export type Inputs={cash:number; essential:number; reserve:number; commitments:number; expensiveDebt:number; goal:number; months:number; monthlySurplus:number|null; profile:Profile; horizon:Horizon}
export type Allocation={label:string;amount:number;detail:string}
export function plan(i:Inputs){
  for(const k of ['cash','essential','reserve','commitments','expensiveDebt','goal'] as const){if(!Number.isSafeInteger(i[k])||i[k]<0||i[k]>1e12)throw Error('Enter valid non-negative whole rupiah amounts (maximum Rp1 trillion).')}
  if(i.essential<=0||![3,6,9,12].includes(i.months))throw Error('Enter positive monthly essential expenses and a valid emergency target.')
  if(i.monthlySurplus!==null&&(!Number.isSafeInteger(i.monthlySurplus)||Math.abs(i.monthlySurplus)>1e12))throw Error('Enter a valid monthly surplus.')
  if(!['Conservative','Moderate','Growth'].includes(i.profile)||!['Under 1 year','1–3 years','3–5 years','Over 5 years'].includes(i.horizon))throw Error('Choose a valid horizon and risk tolerance.')
  let left=i.cash;const take=(n:number)=>{const a=Math.min(left,Math.max(0,n));left-=a;return a}
  const committed=take(i.commitments)
  const target=i.essential*i.months
  const gap=Math.max(0,target-i.reserve)
  const starter=take(Math.min(gap,Math.max(0,i.essential-i.reserve)))
  const debt=take(i.expensiveDebt)
  const emergency=starter+take(gap-starter)
  const goal=take(i.goal)
  const cashBuffer=i.monthlySurplus!==null&&i.monthlySurplus<0?take(left):0
  const investable=left
  // Illustrative splits, capped by horizon. Liquidity includes bank savings/deposits, or suitable money market funds with risk.
  const splits:Record<Profile,number[]>={Conservative:[50,40,10],Moderate:[25,45,30],Growth:[15,25,60]}
  const ratios=i.horizon==='Under 1 year'?[100,0,0]:i.horizon==='1–3 years'?[70,30,0]:i.horizon==='3–5 years'?(i.profile==='Conservative'?[50,40,10]:[40,40,20]):splits[i.profile]
  const liquidity=Math.floor(investable*ratios[0]/100), bonds=Math.floor(investable*ratios[1]/100), equity=investable-liquidity-bonds
  // Residual rupiah go into a nonzero sleeve, never create equity if equity target is zero.
  const eq=ratios[2]===0?0:equity;const liq=ratios[2]===0?investable-bonds:liquidity
  const allocations:Allocation[]=[{label:'Kebutuhan / tagihan dekat',amount:committed,detail:'Pisahkan untuk kewajiban yang belum dibiayai.'},{label:'Tambahan dana darurat',amount:emergency,detail:'Cadangan likuid; utamakan rekening yang mudah diakses.'},{label:'Pelunasan utang mahal',amount:debt,detail:'Cek biaya pelunasan dan ketentuan kredit terlebih dahulu.'},{label:'Tujuan jangka pendek',amount:goal,detail:'Pisahkan dari investasi berfluktuasi.'},{label:'Cadangan tambahan untuk defisit bulanan',amount:cashBuffer,detail:'Tahan dana dalam bentuk likuid dan tinjau penyebab defisit sebelum mengambil risiko investasi.'},{label:'Likuiditas / pasar uang',amount:liq,detail:'Tabungan, deposito sesuai jatuh tempo, atau reksa dana pasar uang; cek risiko dan pencairan.'},{label:'Pendapatan tetap',amount:bonds,detail:'Pertimbangkan SBN atau reksa dana pendapatan tetap sesuai jatuh tempo dan risiko harga.'},{label:'Saham terdiversifikasi',amount:eq,detail:'Pertimbangkan reksa dana indeks atau portofolio terdiversifikasi; nilai dapat turun signifikan.'}]
  const emergencyGap=Math.max(0,gap-emergency), debtGap=i.expensiveDebt-debt, commitmentGap=i.commitments-committed, goalGap=i.goal-goal
  const outstanding=emergencyGap+debtGap+commitmentGap+goalGap
  const eta=i.monthlySurplus!==null&&i.monthlySurplus>0?Math.ceil(outstanding/i.monthlySurplus):null
  const next=commitmentGap>0?'Penuhi kebutuhan dan tagihan yang belum tertutup.':i.reserve+emergency<i.essential?'Bangun cadangan awal satu bulan kebutuhan pokok.':debtGap>0?'Prioritaskan penyelesaian utang berbunga tinggi.':emergencyGap>0?'Lengkapi dana darurat sebelum investasi berisiko.':goalGap>0?'Lengkapi dana tujuan jangka pendek.':cashBuffer>0?'Pertahankan likuiditas dan perbaiki defisit bulanan sebelum investasi berisiko.':'Tinjau alokasi investasi sesuai horizon, biaya, dan toleransi risiko; jangan terburu-buru membeli.'
  return {allocations,target,gap,emergencyGap,debtGap,commitmentGap,goalGap,investable,ratios,coverage:(i.reserve+emergency)/i.essential,eta,next,outstanding}
}
