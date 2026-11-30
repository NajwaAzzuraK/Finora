import { money, monthNames, summarize } from './financeMapping'
import type { Finance, Spending } from './financeMapping'

type MonthPoint = {
  month: number
  income: number
  spending: number
  budget: number
  savings: number
  transactions: number
  movingAverage: number | null
}

const weekdayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const shortWeekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const percent = (n: number | null) => n === null || !Number.isFinite(n) ? '—' : `${n.toFixed(1)}%`
const sum = (items: Spending[]) => items.reduce((total, item) => total + item.amount, 0)
const quantile = (values: number[], q: number) => {
  const sorted = [...values].sort((a, b) => a - b)
  if (!sorted.length) return 0
  const position = (sorted.length - 1) * q
  const base = Math.floor(position)
  const rest = position - base
  return sorted[base + 1] === undefined ? sorted[base] : sorted[base] + rest * (sorted[base + 1] - sorted[base])
}

export default function AnalyticsPanel({ data, selectedMonth }: { data: Finance; selectedMonth: number }) {
  const yearSpending = data.spending.filter(t => t.date.startsWith(`${data.year}-`))
  const latestObservedMonth = Math.max(data.reportMonth ?? 0, ...yearSpending.map(t => Number(t.date.slice(5, 7))))
  const throughMonth = Math.max(1, Math.min(12, selectedMonth, latestObservedMonth || selectedMonth))
  const transactions = yearSpending.filter(t => Number(t.date.slice(5, 7)) <= throughMonth)
  const monthPoints: MonthPoint[] = data.months.slice(0, throughMonth).map(m => {
    const monthTransactions = transactions.filter(t => Number(t.date.slice(5, 7)) === m.month)
    const spending = sum(monthTransactions)
    const start = Math.max(0, m.month - 3)
    const prior = data.months.slice(start, m.month).map(p => sum(transactions.filter(t => Number(t.date.slice(5, 7)) === p.month)))
    const movingAverage = m.month >= 3 && prior.length === 3 ? prior.reduce((a, b) => a + b, 0) / 3 : null
    return {
      month: m.month,
      income: m.income ?? 0,
      spending,
      budget: m.budget ?? 0,
      savings: m.savings ?? 0,
      transactions: monthTransactions.length,
      movingAverage,
    }
  })

  const totalSpending = sum(transactions)
  const totalIncome = monthPoints.reduce((total, m) => total + m.income, 0)
  const totalBudget = monthPoints.reduce((total, m) => total + m.budget, 0)
  const totalSavings = monthPoints.reduce((total, m) => total + m.savings, 0)
  const transactionCount = transactions.length
  const averageTransaction = transactionCount ? totalSpending / transactionCount : null
  const averageMonthlySpending = monthPoints.length ? totalSpending / monthPoints.length : 0
  const cashFlow = totalIncome - totalSpending
  const spendingToIncome = totalIncome > 0 ? 100 * totalSpending / totalIncome : null
  const plannedSavingsRate = totalIncome > 0 ? 100 * totalSavings / totalIncome : null
  const budgetUsage = totalBudget > 0 ? 100 * totalSpending / totalBudget : null
  const maxMonthlyValue = Math.max(1, ...monthPoints.flatMap(m => [m.spending, m.income]))
  const maxDaily = Math.max(1, ...Array.from({ length: 7 }, (_, day) => sum(transactions.filter(t => new Date(`${t.date}T00:00:00Z`).getUTCDay() === day))))

  const categoryTotals = new Map<string, { total: number; count: number }>()
  transactions.forEach(t => {
    const current = categoryTotals.get(t.category) ?? { total: 0, count: 0 }
    categoryTotals.set(t.category, { total: current.total + t.amount, count: current.count + 1 })
  })
  const categoryRows = [...categoryTotals.entries()]
    .map(([category, v]) => ({ category, ...v, share: totalSpending > 0 ? 100 * v.total / totalSpending : 0, average: v.count ? v.total / v.count : 0 }))
    .sort((a, b) => b.total - a.total)

  const selectedSummary = summarize(data, throughMonth)
  const selectedCategoryRows = selectedSummary.breakdown.filter(x => x.spent > 0).sort((a, b) => b.spent - a.spent)

  const weekdayRows = weekdayNames.map((name, day) => {
    const items = transactions.filter(t => new Date(`${t.date}T00:00:00Z`).getUTCDay() === day)
    return { name, short: shortWeekdays[day], total: sum(items), count: items.length }
  })
  const busiestWeekday = [...weekdayRows].sort((a, b) => b.total - a.total)[0]

  const grouped = new Map<string, Spending[]>()
  transactions.forEach(t => grouped.set(t.category, [...(grouped.get(t.category) ?? []), t]))
  const anomalies = [...grouped.entries()].flatMap(([category, items]) => {
    if (items.length < 5) return []
    const values = items.map(t => t.amount)
    const q1 = quantile(values, 0.25)
    const q3 = quantile(values, 0.75)
    const threshold = q3 + 1.5 * (q3 - q1)
    return items.filter(t => t.amount > threshold).map(t => ({ ...t, threshold, category }))
  }).sort((a, b) => b.amount - a.amount).slice(0, 8)

  const lastThree = monthPoints.slice(-3)
  const planningEstimate = lastThree.length === 3 ? lastThree.reduce((total, m) => total + m.spending, 0) / 3 : null
  const forecastMonth = throughMonth === 12 ? `January ${data.year + 1}` : `${monthNames[throughMonth]} ${data.year}`
  const highestMonth = [...monthPoints].sort((a, b) => b.spending - a.spending)[0]
  const topCategory = categoryRows[0]
  const overBudget = selectedCategoryRows.filter(row => row.allocation !== null && row.allocation > 0 && row.spent > row.allocation)
  const nearBudget = selectedCategoryRows.filter(row => row.allocation !== null && row.allocation > 0 && row.spent >= 0.8 * row.allocation && row.spent <= row.allocation)

  const insightLines: string[] = []
  if (topCategory) insightLines.push(`${topCategory.category} is the largest recorded spending category so far, at ${money(topCategory.total)} (${percent(topCategory.share)} of recorded spending).`)
  if (highestMonth) insightLines.push(`${monthNames[highestMonth.month - 1]} has the highest recorded monthly spending: ${money(highestMonth.spending)}.`)
  if (cashFlow < 0) insightLines.push(`Recorded spending is higher than recorded income by ${money(Math.abs(cashFlow))} through ${monthNames[throughMonth - 1]}.`)
  else if (totalIncome > 0) insightLines.push(`Recorded income exceeds recorded spending by ${money(cashFlow)} through ${monthNames[throughMonth - 1]}.`)
  if (overBudget.length) insightLines.push(`${overBudget.length} category/categories are over their allocation in ${monthNames[throughMonth - 1]}.`)
  if (!transactions.length) insightLines.push('No spending transactions are available for the selected period. Add or sync transactions to populate the analysis.')

  return <div className="analytics-page">
    <section className="card analytics-intro">
      <div className="eyebrow">FINORA INTELLIGENCE · READ-ONLY ANALYTICS</div>
      <h2>Financial Analytics</h2>
      <p className="muted">Descriptive analysis of your connected Google Sheets data through {monthNames[throughMonth - 1]} {data.year}. This page does not write to your spreadsheet.</p>
      <div className="analytics-tags"><span>Trend analysis</span><span>Category analysis</span><span>Spending patterns</span><span>Outlier screening</span></div>
    </section>

    <section className="analytics-kpis">
      <div className="card analytics-kpi"><small>Recorded spending · YTD</small><strong>{money(totalSpending)}</strong><span>{transactionCount.toLocaleString('id-ID')} transactions</span></div>
      <div className="card analytics-kpi"><small>Average monthly spending</small><strong>{money(averageMonthlySpending)}</strong><span>Jan–{monthNames[throughMonth - 1]}</span></div>
      <div className="card analytics-kpi"><small>Average transaction</small><strong>{money(averageTransaction)}</strong><span>Across recorded expenses</span></div>
      <div className="card analytics-kpi"><small>Recorded cash flow · YTD</small><strong className={cashFlow < 0 ? 'negative' : 'positive'}>{money(cashFlow)}</strong><span>Income minus spending</span></div>
    </section>

    <section className="analytics-grid">
      <div className="card">
        <div className="section-head"><div><h3>Monthly spending trend</h3><p className="muted">Recorded spending by month · selected year</p></div><span className="analytics-unit">IDR</span></div>
        <div className="analytics-month-chart">
          {monthPoints.map(m => <div className="analytics-month-column" key={m.month}>
            <div className="analytics-month-bars">
              <div className="analytics-month-bar spending" style={{ height: `${100 * m.spending / maxMonthlyValue}%` }} title={`${monthNames[m.month - 1]} spending: ${money(m.spending)}`} />
              <div className="analytics-month-bar income" style={{ height: `${100 * m.income / maxMonthlyValue}%` }} title={`${monthNames[m.month - 1]} income: ${money(m.income)}`} />
            </div>
            <span>{monthNames[m.month - 1].slice(0, 3)}</span>
          </div>)}
        </div>
        <div className="legend"><span><i className="expense-bar" />Spending</span><span><i className="income-bar" />Income</span></div>
        <p className="muted">Months after the selected month are not included. Income bars use monthly totals from Budgeting.</p>
      </div>

      <div className="card">
        <h3>Financial ratios</h3>
        <p className="muted">Calculated from recorded income, spending and planned savings allocation.</p>
        <div className="ratio-row"><div><span>Spending / Income</span><strong>{percent(spendingToIncome)}</strong></div><div className="ratio-track"><div className="ratio-fill red" style={{ width: `${Math.min(100, Math.max(0, spendingToIncome ?? 0))}%` }} /></div></div>
        <div className="ratio-row"><div><span>Planned savings rate</span><strong>{percent(plannedSavingsRate)}</strong></div><div className="ratio-track"><div className="ratio-fill green" style={{ width: `${Math.min(100, Math.max(0, plannedSavingsRate ?? 0))}%` }} /></div></div>
        <div className="ratio-row"><div><span>Spending / total budget</span><strong>{percent(budgetUsage)}</strong></div><div className="ratio-track"><div className="ratio-fill blue" style={{ width: `${Math.min(100, Math.max(0, budgetUsage ?? 0))}%` }} /></div></div>
        <p className="analytics-footnote">Planned savings rate is based on allocated savings, not confirmed bank transfers. Ratios above 100% are capped visually but shown at their actual value.</p>
      </div>
    </section>

    <section className="analytics-grid">
      <div className="card">
        <h3>Spending by category · year to date</h3>
        <p className="muted">Ranked by total recorded amount</p>
        {categoryRows.slice(0, 8).map(row => <div className="analytics-category" key={row.category}>
          <div className="analytics-category-label"><span>{row.category}</span><strong>{money(row.total)}</strong></div>
          <div className="ratio-track"><div className="ratio-fill green" style={{ width: `${Math.min(100, row.share)}%` }} /></div>
          <small>{percent(row.share)} of spending · {row.count} transactions · avg {money(row.average)}</small>
        </div>)}
        {!categoryRows.length && <p className="empty">No category data is available for this period.</p>}
      </div>

      <div className="card">
        <h3>Spending pattern by weekday</h3>
        <p className="muted">Total spending through the selected month</p>
        {weekdayRows.map(row => <div className="weekday-row" key={row.name}>
          <span>{row.short}</span><div className="ratio-track"><div className="ratio-fill blue" style={{ width: `${100 * row.total / maxDaily}%` }} /></div><strong>{money(row.total)}</strong>
        </div>)}
        {busiestWeekday && busiestWeekday.total > 0 && <p className="analytics-footnote">Highest recorded spending by weekday: {busiestWeekday.name} ({money(busiestWeekday.total)}).</p>}
      </div>
    </section>

    <section className="analytics-grid">
      <div className="card">
        <h3>3-month moving average</h3>
        <p className="muted">Monthly spending average using the latest three months up to the selected month.</p>
        <div className="forecast-value">{planningEstimate === null ? 'Not enough history' : money(planningEstimate)}</div>
        {planningEstimate !== null && <p className="muted">Simple planning baseline for {forecastMonth}. This is an average, not a predictive model or a guaranteed outcome.</p>}
        <div className="table-wrapper"><table><thead><tr><th>Month</th><th>Spending</th><th>3-month average</th></tr></thead><tbody>{monthPoints.slice(-6).map(m => <tr key={m.month}><td>{monthNames[m.month - 1]}</td><td>{money(m.spending)}</td><td>{m.movingAverage === null ? '—' : money(m.movingAverage)}</td></tr>)}</tbody></table></div>
        {planningEstimate === null && <p className="analytics-footnote">At least three months of monthly history are required.</p>}
      </div>

      <div className="card">
        <h3>Monthly performance</h3>
        <p className="muted">Latest six months through {monthNames[throughMonth - 1]}</p>
        <div className="table-wrapper"><table><thead><tr><th>Month</th><th>Income</th><th>Spending</th><th>Cash flow</th></tr></thead><tbody>{monthPoints.slice(-6).map(m => <tr key={m.month}><td>{monthNames[m.month - 1].slice(0, 3)}</td><td>{money(m.income)}</td><td>{money(m.spending)}</td><td className={m.income - m.spending < 0 ? 'negative' : 'positive'}>{money(m.income - m.spending)}</td></tr>)}</tbody></table></div>
      </div>
    </section>

    <section className="analytics-grid">
      <div className="card">
        <h3>Budget pressure · selected month</h3>
        <p className="muted">Actual spending compared with each category's allocation for {monthNames[throughMonth - 1]}.</p>
        {selectedCategoryRows.slice(0, 8).map(row => {
          const usage = row.allocation !== null && row.allocation > 0 ? 100 * row.spent / row.allocation : null
          return <div className="analytics-category" key={row.name}>
            <div className="analytics-category-label"><span>{row.name}</span><strong>{usage === null ? 'Unbudgeted' : percent(usage)}</strong></div>
            <div className="ratio-track"><div className={`ratio-fill ${usage !== null && usage > 100 ? 'red' : usage !== null && usage >= 80 ? 'amber' : 'green'}`} style={{ width: `${Math.min(100, Math.max(0, usage ?? 0))}%` }} /></div>
            <small>{money(row.spent)} spent · {money(row.allocation)} allocated</small>
          </div>
        })}
        {!selectedCategoryRows.length && <p className="empty">No spending recorded for this month.</p>}
        <p className="analytics-footnote">Over budget: {overBudget.length} categories · Near limit (80–100%): {nearBudget.length} categories.</p>
      </div>

      <div className="card">
        <h3>Unusual transaction screening</h3>
        <p className="muted">IQR outlier rule within each category. Only categories with at least five transactions are screened.</p>
        {anomalies.length > 0 ? <div className="table-wrapper"><table><thead><tr><th>Date</th><th>Category / Description</th><th>Amount</th></tr></thead><tbody>{anomalies.map(t => <tr key={t.row}><td>{t.date}</td><td>{t.category}<br /><small className="muted">{t.description}</small></td><td className="negative">{money(t.amount)}</td></tr>)}</tbody></table></div> : <p className="empty">No outliers detected with the current rule, or there are not enough transactions per category.</p>}
        <p className="analytics-footnote">An outlier is a statistical flag for review, not proof of an incorrect or fraudulent transaction.</p>
      </div>
    </section>

    <section className="card">
      <h3>Automated observations</h3>
      <p className="muted">Descriptive notes generated from the imported spreadsheet values.</p>
      {insightLines.length ? <ul className="insight-list">{insightLines.map((line, index) => <li key={index}>{line}</li>)}</ul> : <p className="empty">No observations can be generated from the current data.</p>}
      <p className="analytics-footnote">Analytics are read-only. Refresh Google Sheets with Sync Now after changing the source spreadsheet.</p>
    </section>
  </div>
}
