import { useEffect, useState } from 'react'

const statusLabels = {
  PENDING: 'Pending',
  CONFIRMED: 'Confirmed',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
}

const money = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
})

const dateLabel = new Intl.DateTimeFormat('en-PH', {
  dateStyle: 'full',
  timeZone: 'UTC',
})

function bookingPath(filters, cursor) {
  const query = new URLSearchParams()

  for (const [key, value] of Object.entries(filters)) {
    if (value) query.set(key, value)
  }

  if (cursor) query.set('cursor', String(cursor))

  const suffix = query.toString()
  return suffix ? `/bookings?${suffix}` : '/bookings'
}

export default function AdminBookingsManager({ services, request }) {
  const [filters, setFilters] = useState({})
  const [page, setPage] = useState(null)
  const [reload, setReload] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    request(bookingPath(filters), { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setPage(result)
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(error.message)
      })

    return () => controller.abort()
  }, [filters, reload, request])

  function applyFilters(event) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)

    setError('')
    setNotice('')
    setPage(null)
    setFilters({
      status: String(data.get('status')),
      serviceId: String(data.get('serviceId')),
      search: String(data.get('search')).trim(),
    })
  }

  async function loadMore() {
    if (!page?.nextCursor || busy) return

    setBusy(true)
    setError('')

    try {
      const next = await request(bookingPath(filters, page.nextCursor))

      setPage((previous) => ({
        bookings: [...previous.bookings, ...next.bookings],
        nextCursor: next.nextCursor,
      }))
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function changeStatus(booking, action) {
    if (busy) return

    if (action === 'cancel' && !window.confirm(
      `Cancel ${booking.bookingCode}? Its date will reopen and any simulated downpayment will be forfeited.`,
    )) return

    setBusy(true)
    setError('')
    setNotice('')

    try {
      const updated = await request(`/bookings/${booking.id}/${action}`, {
        method: 'PATCH',
        data: {},
      })

      setNotice(`${booking.bookingCode} · ${statusLabels[updated.status]}`)
      setPage(null)
      setReload((value) => value + 1)
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="admin-panel" aria-labelledby="admin-bookings-title">
      <h2 id="admin-bookings-title">Reservations</h2>

      <form className="admin-editor" onSubmit={applyFilters}>
        <label>
          Search bookings
          <input
            name="search"
            maxLength={120}
            placeholder="Booking code, customer, or venue"
          />
        </label>

        <label>
          Status
          <select name="status">
            <option value="">All statuses</option>
            {Object.entries(statusLabels).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>

        <label>
          Provider
          <select name="serviceId">
            <option value="">All providers</option>
            {services.map((service) => (
              <option key={service.id} value={service.id}>{service.name}</option>
            ))}
          </select>
        </label>

        <button type="submit" className="button outline" disabled={busy}>
          Apply Filters
        </button>
      </form>

      {notice && <p className="admin-feedback" role="status">{notice}</p>}
      {error && <p className="admin-error" role="alert">{error}</p>}
      {!page && !error && <p role="status">Loading reservations…</p>}
      {page?.bookings.length === 0 && <p>No bookings match these filters.</p>}

      {page?.bookings.map((booking) => (
        <article className="admin-record admin-booking-record" key={booking.id}>
          <div>
            <h3>{booking.bookingCode} · {booking.customerName}</h3>
            <p>{booking.serviceName} · {booking.packageName}</p>
            <p>
              {dateLabel.format(new Date(`${booking.eventDate}T00:00:00Z`))}
              {' · '}{booking.startTime}–{booking.endTime} (Philippine time)
            </p>
          </div>

          <div className="admin-actions">
            <strong>{statusLabels[booking.status]}</strong>

            {booking.status === 'PENDING' && (
              <button
                type="button"
                className="button primary"
                disabled={busy}
                onClick={() => changeStatus(booking, 'confirm')}
              >
                Confirm
              </button>
            )}

            {booking.status === 'CONFIRMED' && (
              <button
                type="button"
                className="button primary"
                disabled={busy}
                onClick={() => changeStatus(booking, 'complete')}
              >
                Complete
              </button>
            )}

            {['PENDING', 'CONFIRMED'].includes(booking.status) && (
              <button
                type="button"
                className="button outline"
                disabled={busy}
                onClick={() => changeStatus(booking, 'cancel')}
              >
                Cancel Booking
              </button>
            )}
          </div>

          <details className="admin-booking-details">
            <summary>Booking details</summary>
            <p>{booking.venueAddress}, {booking.municipality}, Cavite</p>
            <p>Total: {money.format(booking.totalCents / 100)}</p>

            {booking.receipt && (
              <>
                <p>Mock receipt: {booking.receipt.reference}</p>
                <p>Mock downpayment: {money.format(booking.receipt.downpaymentCents / 100)}</p>
                <p>Payment status: {booking.receipt.paymentStatus.replaceAll('_', ' ')}</p>
              </>
            )}
          </details>
        </article>
      ))}

      {page?.nextCursor && (
        <button
          type="button"
          className="button outline"
          disabled={busy}
          onClick={loadMore}
        >
          Load More
        </button>
      )}
    </section>
  )
}