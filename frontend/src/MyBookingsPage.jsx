import { useEffect, useState } from 'react'
import BookingEditForm from './BookingEditForm.jsx'
import './MyBookingsPage.css'
import CancelBookingButton from './CancelBookingButton.jsx'
import RateUsButton from './RateUsButton.jsx'

const pesos = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
})

const eventDateFormat = new Intl.DateTimeFormat('en-PH', {
  dateStyle: 'full',
  timeZone: 'UTC',
})

const statusLabels = {
  PENDING: 'Pending',
  CONFIRMED: 'Confirmed',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
}

function money(cents) {
  return pesos.format(cents / 100)
}

async function fetchBookings(cursor, signal) {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''
  const response = await fetch(`/api/bookings${query}`, {
    credentials: 'same-origin',
    signal,
  })
  const data = await response.json().catch(() => null)

  if (!response.ok || !Array.isArray(data?.bookings)) {
    throw new Error(data?.message ?? 'Could not load your bookings.')
  }

  return data
}

function BookingCard({ booking, onSaved }) {
  const receipt = booking.receipt
  const date = eventDateFormat.format(
    new Date(`${booking.eventDate}T00:00:00Z`),
  )

  return (
    <article className="my-booking-card">
      <header className="my-bookings-row">
        <div>
          <p className="my-booking-code">{booking.bookingCode}</p>
          <h2>{booking.serviceName} · {booking.packageName}</h2>
        </div>

        <span className={`booking-status booking-status-${booking.status.toLowerCase()}`}>
          {statusLabels[booking.status] ?? booking.status}
        </span>
      </header>

      <p>{date} · {booking.startTime}–{booking.endTime} (Philippine time)</p>
      <p>{booking.venueAddress}, {booking.municipality}, Cavite</p>
      <p><strong>Total: {money(booking.totalCents)}</strong></p>

      <BookingEditForm booking={booking} onSaved={onSaved} />
      <CancelBookingButton booking={booking} onCancelled={onSaved} />
      <RateUsButton booking={booking} onSaved={onSaved} />

      {receipt ? (
        <details className="my-booking-receipt">
          <summary>View Mock GCash Receipt</summary>
          <p>Receipt reference: <strong>{receipt.reference}</strong></p>

          <dl className="quote-list">
            {[
              ['Rental fee', booking.rentalCents],
              ['Delivery fee', booking.deliveryCents],
              ['Tax', booking.taxCents],
              ['Booking total', receipt.totalCents],
              ['Simulated downpayment', receipt.downpaymentCents],
              ...(booking.status === 'CANCELLED'
                ? []
                : [['Remaining balance', receipt.balanceCents]]),
            ].map(([label, amount]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{money(amount)}</dd>
              </div>
            ))}
          </dl>
            {receipt.paymentStatus === 'FORFEITED' && (
                <p>The simulated downpayment was forfeited when this booking was cancelled.</p>
                )}
          <p>Simulated payment. No money was transferred.</p>
        </details>
      ) : (
        <p>No receipt has been recorded yet.</p>
      )}
    </article>
  )
}

function mergeBookingUpdate(previous, updated) {
  if (!previous) return previous

  return {
    ...previous,
    bookings: previous.bookings.map((item) => {
      if (item.id !== updated.id) return item

      if (item.status === 'CANCELLED' && updated.status !== 'CANCELLED') {
        return item
      }

      const merged = { ...item, ...updated }

      if (updated.status === 'CANCELLED' && merged.receipt) {
        merged.receipt = {
          ...merged.receipt,
          bookingStatus: 'CANCELLED',
          paymentStatus:
            merged.receipt.paymentStatus === 'DOWNPAYMENT_PAID'
              ? 'FORFEITED'
              : merged.receipt.paymentStatus,
        }
      }

      return merged
    }),
  }
}

function BookingList() {
  const [page, setPage] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)

  useEffect(() => {
    const controller = new AbortController()

    fetchBookings(null, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setPage(data)
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(error.message)
      })

    return () => controller.abort()
  }, [attempt])

  async function loadMore() {
    if (!page?.nextCursor || loadingMore) return

    setLoadingMore(true)
    setError('')

    try {
      const next = await fetchBookings(page.nextCursor)

      setPage((previous) => ({
        bookings: [...previous.bookings, ...next.bookings],
        nextCursor: next.nextCursor,
      }))
    } catch (error) {
      setError(error.message)
    } finally {
      setLoadingMore(false)
    }
  }

  return (
    <div className="my-bookings-list">
      {!page && !error && <p role="status">Loading your bookings…</p>}

      {error && (
        <div>
          <p className="my-bookings-error" role="alert">{error}</p>
          {!page && (
            <button
              type="button"
              className="button outline"
              onClick={() => {
                setError('')
                setAttempt((current) => current + 1)
              }}
            >
              Try Again
            </button>
          )}
        </div>
      )}

      {page?.bookings.length === 0 && <p>You have no reservations yet.</p>}

      {page?.bookings.map((booking) => (
        <BookingCard
          key={booking.id}
          booking={booking}
          onSaved={(updated) => {
            setPage((previous) => mergeBookingUpdate(previous, updated))
          }}
        />
      ))}

      {page?.nextCursor && (
        <button
          type="button"
          className="button outline"
          disabled={loadingMore}
          onClick={loadMore}
        >
          {loadingMore ? 'Loading…' : 'Load More'}
        </button>
      )}
    </div>
  )
}

export default function MyBookingsPage({ user, authLoading }) {
  return (
    <main className="my-bookings-page">
      <header className="my-bookings-row">
        <div>
          <p className="package-kicker">E-Vent Flow Cavite</p>
          <h1>My Bookings</h1>
        </div>
        <a className="button outline" href="/">Back to Website</a>
      </header>

      {authLoading ? (
        <p role="status">Checking your session…</p>
      ) : user?.role === 'USER' ? (
        <BookingList key={user.id} />
      ) : (
        <p>Sign in with your customer account to view your reservations.</p>
      )}
    </main>
  )
}