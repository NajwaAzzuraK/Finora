import {useState} from 'react'
import {money,monthNames} from './financeMapping'
import type {Finance} from './financeMapping'
import {evaluate,monthlyHistory,methods} from './forecasting'
import type {Method} from './forecasting'

export default function ForecastPanel({data,selectedMonth}:{data:Finance;selectedMonth:number}){
 const [choice,setChoice]=useState<Method|'auto'>('auto')
 const [confirmZero,setConfirmZero]=useState(false)
 const history=monthlyHistory(data,selectedMonth), cutoff=history.length
 const empty=history.filter(h=>h.count===0), last=history[cutoff-1]
 const usable=cutoff>=6&&(!empty.length||confirmZero)
 const results=usable?evaluate(history.map(h=>h.actual)):[]
 const best=results[0], active=choice==='auto'?best:results.find(r=>r.method===choice)
 const nextLabel=cutoff===12?`January ${data.year+1}`:`${monthNames[cutoff]} ${data.year}`
 const compact=(v:number)=>new Intl.NumberFormat('id-ID',{notation:'compact',maximumFractionDigits:1}).format(v)
 const max=Math.max(1,...history.map(h=>h.actual),...(active?[active.next,...active.points.map(p=>p.forecast)]:[])),min=Math.min(0,...history.map(h=>h.actual))
 const x=(i:number)=>65+i* (690/Math.max(1,cutoff)), y=(v:number)=>240-205*(v-min)/(max-min)
 const path=(points:{month:number;actual:number}[])=>points.map((p,i)=>`${i?'L':'M'} ${x(p.month-1)} ${y(p.actual)}`).join(' ')
 return <div className="analytics-page forecast-page">
  <section className="card analytics-intro"><div className="eyebrow">READ-ONLY · STATISTICAL FORECASTING</div><h2>Financial Forecasting</h2><p className="muted">One-month-ahead spending prediction from your recorded expenses. Only completed calendar months (Asia/Jakarta) up to the selected month are used.</p><div className="analytics-tags"><span>Rolling-origin backtest</span><span>4 statistical models</span><span>No spreadsheet writes</span></div></section>
  <section className="card"><div className="section-head"><div><h3>Training data</h3><p className="muted">{cutoff?`January – ${monthNames[cutoff-1]} ${data.year}`:'No completed months in selected period'} · {cutoff} months · {history.reduce((s,h)=>s+h.count,0)} transactions</p></div></div>
  <p className="analytics-footnote">The selected month is an upper bound. The current incomplete month and future months are excluded. Check that all included months have been fully recorded. A completed calendar month is not proof of complete bookkeeping.</p>
  {data.skipped>0&&<p className="warning">{data.skipped} invalid Spending row(s) were excluded during import. Review the original sheet; forecasts may be affected.</p>}
  {empty.length>0&&<div className="warning"><p>No recorded transactions: {empty.map(h=>monthNames[h.month-1]).join(', ')}. Missing data is not automatically zero spending.</p><label><input type="checkbox" checked={confirmZero} onChange={e=>setConfirmZero(e.target.checked)}/> I confirm these months genuinely had zero spending.</label></div>}
  {!usable&&<p className="muted">At least six completed months and confirmation of any empty months are required to compare models (minimum two backtest predictions).</p>}</section>
  {active&&best&&last&&<><section className="card"><div className="section-head"><div><div className="eyebrow">NEXT MONTH ESTIMATE</div><h3>{nextLabel}</h3></div><label className="month-label">Forecast method<select value={choice} onChange={e=>setChoice(e.target.value as Method|'auto')}><option value="auto">Auto · lowest MAE</option>{methods.map(m=><option key={m}>{m}</option>)}</select></label></div><div className="forecast-value">{money(active.next)}</div><p className="muted">{active.method} · {active.n} historical test predictions · MAE {money(active.mae)}</p><p className="analytics-footnote">This is an estimate, not a budget recommendation or a guaranteed future value. Small sample and one-off expenses can materially change the result. No reliable seasonal model or prediction interval is estimated here.</p></section>
  <section className="card"><h3>Actual spending &amp; forecast</h3><p className="muted">Historical actuals, rolling one-step predictions and next-month estimate · IDR</p><div className="forecast-chart-scroll"><svg className="forecast-chart" viewBox="0 0 800 280" role="img" aria-label="Historical spending, backtest and next month prediction">
  {[0,.25,.5,.75,1].map(f=>{const v=min+(max-min)*f;return <g key={f}><line x1="65" x2="755" y1={y(v)} y2={y(v)} stroke="#334155" strokeDasharray="4 4"/><text x="57" y={y(v)+4} textAnchor="end" fill="#94a3b8" fontSize="11">{compact(v)}</text></g>})}
  <path d={path(history)} stroke="#60a5fa" strokeWidth="2.5" fill="none"/>
  <path d={path(active.points.map(p=>({month:p.month,actual:p.forecast})))} stroke="#fbbf24" strokeWidth="2" strokeDasharray="4 4" fill="none"/>
  <line x1={x(cutoff-1)} y1={y(last.actual)} x2={x(cutoff)} y2={y(active.next)} stroke="#34d399" strokeWidth="3" strokeDasharray="6 4"/>
  {history.map(h=><g key={h.month}><circle cx={x(h.month-1)} cy={y(h.actual)} r="4" fill="#60a5fa"><title>{monthNames[h.month-1]}: {money(h.actual)}</title></circle><text x={x(h.month-1)} y="260" fill="#94a3b8" textAnchor="middle" fontSize="11">{monthNames[h.month-1].slice(0,3)}</text></g>)}
  {active.points.map(p=><circle key={p.month} cx={x(p.month-1)} cy={y(p.forecast)} r="3" fill="#fbbf24"><title>{monthNames[p.month-1]} backtest: {money(p.forecast)}</title></circle>)}
  <circle cx={x(cutoff)} cy={y(active.next)} r="5" fill="#34d399"><title>{nextLabel}: {money(active.next)}</title></circle><text x={x(cutoff)} y="260" fill="#34d399" textAnchor="middle" fontSize="11">{nextLabel.slice(0,3)}</text></svg></div><div className="legend"><span><i style={{background:'#60a5fa'}}/>Actual</span><span><i style={{background:'#fbbf24'}}/>Backtest</span><span><i style={{background:'#34d399'}}/>Next month</span></div></section>
  <section className="card"><h3>Model comparison</h3><p className="muted">Ranked by lowest MAE; RMSE breaks ties. All models use the same test months. First four months train each model; later predictions use only earlier observations.</p><div className="table-wrapper"><table><thead><tr><th>Method</th><th>MAE</th><th>RMSE</th><th>MAPE</th><th>Next month</th></tr></thead><tbody>{results.map(r=><tr key={r.method}><td>{r.method}{r===best&&<small className="positive"> · Lowest MAE</small>}</td><td>{money(r.mae)}</td><td>{money(r.rmse)}</td><td>{r.mape===null?'—':`${r.mape.toFixed(1)}% (${r.mapeN}/${r.n})`}</td><td>{money(r.next)}</td></tr>)}</tbody></table></div><p className="analytics-footnote">MAE = mean absolute error; RMSE = root mean squared error; MAPE = mean absolute percentage error (zero actuals omitted, count shown). All predictions are floored at zero. The lowest historical error is not proof of future superiority.</p></section>
  <section className="card"><h3>Backtest details · {active.method}</h3><div className="table-wrapper"><table><thead><tr><th>Month</th><th>Actual</th><th>Predicted</th><th>Absolute error</th></tr></thead><tbody>{active.points.map(p=><tr key={p.month}><td>{monthNames[p.month-1]}</td><td>{money(p.actual)}</td><td>{money(p.forecast)}</td><td>{money(Math.abs(p.actual-p.forecast))}</td></tr>)}</tbody></table></div></section></>}
 </div>
}
