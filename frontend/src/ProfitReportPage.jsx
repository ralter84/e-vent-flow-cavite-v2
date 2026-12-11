import { useEffect, useState } from 'react'
import './ProfitReportPage.css'

const peso = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
})

const months = Array.from({ length: 12 }, (_, index) =>
  new Intl.DateTimeFormat('en-PH', {
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(2026, index, 1))),
)

function getManilaDate() {
  const parts = new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())

  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

async function requestJson(url, options) {
  const response = await fetch(url, { credentials: 'same-origin', ...options })
  const data = await response.json().catch(() => null)

  if (!response.ok || !data) {
    throw new Error(data?.message ?? `Could not load ${url.split('?')[0]}.`)
  }

  return data
}

function ExpenseForm({ sectors, selectedSector, onSaved }) {
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function saveExpense(event) {
    event.preventDefault()
    if (saving) return

    const form = event.currentTarget
    const fields = new FormData(form)

    setSaving(true)
    setMessage('')
    setError('')

    try {
      await requestJson('/api/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serviceId: Number(fields.get('serviceId')),
          description: String(fields.get('description')).trim(),
          amount: String(fields.get('amount')).trim(),
          expenseDate: fields.get('expenseDate'),
        }),
      })

      form.elements.description.value = ''
      form.elements.amount.value = ''
      setMessage('Expense saved.')
      onSaved()
    } catch (error) {
      setError(error.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <details className="profit-screen-only profit-expense-entry">
      <summary>+ Log Expense</summary>

      <form onSubmit={saveExpense}>
        <fieldset className="profit-fields" disabled={saving}>
          <label>
            Service sector
            <select name="serviceId" defaultValue={selectedSector} required>
              <option value="">Choose a sector</option>
              {sectors.map((sector) => (
                <option key={sector.serviceId} value={sector.serviceId}>
                  {sector.serviceName}
                </option>
              ))}
            </select>
          </label>

          <label>
            Expense date
            <input name="expenseDate" type="date" defaultValue={getManilaDate()} required />
          </label>

          <label>
            Description
            <input name="description" maxLength={500} required />
          </label>

          <label>
            Amount (₱)
            <input
              name="amount"
              inputMode="decimal"
              pattern="(?:0|[1-9][0-9]{0,7})(?:[.][0-9]{1,2})?"
              placeholder="450.00"
              required
            />
          </label>

          <button type="submit" className="button primary">
            {saving ? 'Saving…' : 'Save Expense'}
          </button>
        </fieldset>

        {message && <p role="status">{message}</p>}
        {error && <p role="alert">{error}</p>}
      </form>
    </details>
  )
}

export default function ProfitReportPage() {
  const [today] = useState(getManilaDate)
  const [mode, setMode] = useState('monthly')
  const [year, setYear] = useState(today.slice(0, 4))
  const [month, setMonth] = useState(String(Number(today.slice(5, 7))))
  const [sectorId, setSectorId] = useState('')
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState(null)

  const validYear = /^[1-9]\d{3}$/.test(year)
  const params = new URLSearchParams({ year })
  if (mode === 'monthly') params.set('month', month)

  const query = params.toString()
  const requestKey = `${query}:${revision}`

  useEffect(() => {
    if (!validYear) return

    const controller = new AbortController()
    const options = { signal: controller.signal, cache: 'no-store' }

    async function loadReport() {
      const [reportRequest, expenseRequest] = await Promise.allSettled([
        requestJson(`/api/reports/profit?${query}`, options),
        requestJson(`/api/expenses?${query}`, options),
      ])

      if (controller.signal.aborted) return

      setResult({
        key: requestKey,
        report: reportRequest.status === 'fulfilled' ? reportRequest.value : null,
        expenses: expenseRequest.status === 'fulfilled' ? expenseRequest.value.expenses : [],
        reportError: reportRequest.status === 'rejected' ? reportRequest.reason.message : '',
        expenseError: expenseRequest.status === 'rejected' ? expenseRequest.reason.message : '',
      })
    }

    loadReport()
    return () => controller.abort()
  }, [query, requestKey, validYear])

  const current = result?.key === requestKey ? result : null
  const allSectors = result?.report?.sectors ?? []
  const selectedSector = current?.report?.sectors.find(
    (sector) => String(sector.serviceId) === sectorId,
  )
  const summary = sectorId ? selectedSector : current?.report?.summary
  const sectors = sectorId
    ? current?.report?.sectors.filter((sector) => String(sector.serviceId) === sectorId)
    : current?.report?.sectors
  const expenses = current?.expenses.filter(
    (expense) => !sectorId || String(expense.serviceId) === sectorId,
  ) ?? []

  const periodLabel = mode === 'monthly' ? `${months[Number(month) - 1]} ${year}` : year
  const sectorLabel = sectorId
    ? selectedSector?.serviceName ?? 'Selected sector'
    : 'All sectors'

  return (
    <section className="profit-report" aria-labelledby="profit-report-title">
      <header className="profit-heading">
        <div>
          <h1 id="profit-report-title">Profit &amp; Revenue Report</h1>
          <p>{periodLabel} · {sectorLabel}</p>
        </div>

        <button
          type="button"
          className="button outline profit-screen-only"
          disabled={!summary || Boolean(current?.expenseError)}
          onClick={() => window.print()}
        >
          Print Report
        </button>
      </header>

      <div className="profit-fields profit-screen-only">
        <label>
          Report period
          <select value={mode} onChange={(event) => setMode(event.target.value)}>
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
          </select>
        </label>

        {mode === 'monthly' && (
          <label>
            Month
            <select value={month} onChange={(event) => setMonth(event.target.value)}>
              {months.map((name, index) => (
                <option key={name} value={index + 1}>{name}</option>
              ))}
            </select>
          </label>
        )}

        <label>
          Year
          <input
            type="number"
            min={1000}
            max={9999}
            value={year}
            onChange={(event) => setYear(event.target.value)}
          />
        </label>

        <label>
          Service sector
          <select value={sectorId} onChange={(event) => setSectorId(event.target.value)}>
            <option value="">All sectors</option>
            {allSectors.map((sector) => (
              <option key={sector.serviceId} value={sector.serviceId}>
                {sector.serviceName}
              </option>
            ))}
          </select>
        </label>
      </div>

      {!validYear && <p role="status">Enter a four-digit year.</p>}
      {validYear && !current && <p role="status">Loading report…</p>}
      {current?.reportError && <p role="alert">{current.reportError}</p>}

      {summary && (
        <>
          <dl className="profit-cards">
            <div><dt>Total revenue</dt><dd>{peso.format(summary.revenue)}</dd></div>
            <div><dt>Recorded expenses</dt><dd>{peso.format(summary.expenses)}</dd></div>
            <div><dt>Net profit</dt><dd>{peso.format(summary.profit)}</dd></div>
            <div><dt>Profit margin</dt><dd>{summary.profitMargin}%</dd></div>
          </dl>

          <h2>Sector breakdown</h2>
          <div className="profit-table-wrap">
            <table className="profit-table">
              <thead>
                <tr>
                  <th scope="col">Sector</th>
                  <th scope="col">Completed bookings</th>
                  <th scope="col">Revenue</th>
                  <th scope="col">Expenses</th>
                  <th scope="col">Profit</th>
                  <th scope="col">Margin</th>
                </tr>
              </thead>
              <tbody>
                {sectors.map((sector) => (
                  <tr key={sector.serviceId}>
                    <th scope="row">{sector.serviceName}</th>
                    <td>{sector.completedBookings}</td>
                    <td>{peso.format(sector.revenue)}</td>
                    <td>{peso.format(sector.expenses)}</td>
                    <td>{peso.format(sector.profit)}</td>
                    <td>{sector.profitMargin}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <h2>Operational expenses</h2>

      {allSectors.length > 0 && (
        <ExpenseForm
          key={sectorId}
          sectors={allSectors}
          selectedSector={sectorId}
          onSaved={() => setRevision((value) => value + 1)}
        />
      )}

      {current?.expenseError && <p role="alert">{current.expenseError}</p>}

      {current && !current.expenseError && (
        expenses.length === 0 ? <p>No expenses for these filters.</p> : (
          <div className="profit-table-wrap">
            <table className="profit-table">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Sector</th>
                  <th scope="col">Description</th>
                  <th scope="col">Amount</th>
                </tr>
              </thead>
              <tbody>
                {expenses.map((expense) => (
                  <tr key={expense.id}>
                    <td>{expense.expenseDate.slice(0, 10)}</td>
                    <td>{expense.service?.name}</td>
                    <td>{expense.description}</td>
                    <td>{peso.format(expense.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}
    </section>
  )
}