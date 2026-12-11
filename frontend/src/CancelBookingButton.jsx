import { useId, useRef, useState } from 'react'

export default function CancelBookingButton({ booking, onCancelled }) {
  const dialogRef = useRef(null)
  const titleId = useId()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const canCancel = ['PENDING', 'CONFIRMED'].includes(booking.status)

  async function cancelBooking(event) {
    event.preventDefault()
    if (!canCancel || submitting) return

    setSubmitting(true)
    setError('')

    try {
      const response = await fetch(`/api/bookings/${booking.id}/cancel`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      })
      const result = await response.json().catch(() => null)

      if (!response.ok || result?.status !== 'CANCELLED') {
        throw new Error(result?.message ?? 'Could not cancel this booking.')
      }

      dialogRef.current?.close()
      onCancelled({ id: booking.id, status: result.status })
      setNotice('Booking cancelled. The date lock was released.')
    } catch (error) {
      setError(
        error instanceof TypeError
          ? 'Could not reach the booking service. Please try again.'
          : error.message,
      )
    } finally {
      setSubmitting(false)
    }
  }

  if (!canCancel && !notice) return null

  return (
    <div className="booking-cancel">
      {notice && <p role="status">{notice}</p>}

      {canCancel && (
        <button
          type="button"
          className="button outline"
          onClick={() => {
            setError('')
            dialogRef.current?.showModal()
          }}
        >
          Cancel Booking
        </button>
      )}

      <dialog
        ref={dialogRef}
        className="info-dialog"
        aria-labelledby={titleId}
        onCancel={(event) => {
          if (submitting) event.preventDefault()
        }}
      >
        <form onSubmit={cancelBooking} aria-busy={submitting}>
          <h2 id={titleId}>Cancel this booking?</h2>
          <p>{booking.bookingCode} · {booking.serviceName}</p>
          <p>
            Cancelling releases the reserved date. Any recorded mock
            downpayment will be forfeited.
          </p>

          {error && <p className="booking-edit-error" role="alert">{error}</p>}

          <div className="package-actions">
            <button
              type="button"
              className="button outline"
              disabled={submitting}
              onClick={() => dialogRef.current?.close()}
            >
              Keep Booking
            </button>
            <button
              type="submit"
              className="button primary"
              disabled={submitting}
            >
              {submitting ? 'Cancelling…' : 'Confirm Cancellation'}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  )
}