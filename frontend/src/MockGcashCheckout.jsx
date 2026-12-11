import { useState } from 'react'

const demoNumber = '09170000000'

const pesos = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
})

function formatAmount(cents) {
  return pesos.format(cents / 100)
}

function CheckoutContent({ booking, onChooseAnotherDate }) {
  const [accepted, setAccepted] = useState(false)
  const [mobileNumber, setMobileNumber] = useState('')
  const [receipt, setReceipt] = useState(null)
  const [error, setError] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  const canPay = accepted && mobileNumber.trim() === demoNumber && !submitting

  async function simulatePayment(event) {
    event.preventDefault()
    if (!canPay || receipt) return

    setSubmitting(true)
    setError(null)

    try {
      const response = await fetch('/api/payments/mock-checkout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestId: booking.requestId,
          serviceId: booking.serviceId,
          packageId: booking.packageId,
          municipalityRateId: booking.municipalityRateId,
          eventDate: booking.eventDate,
          startTime: booking.startTime,
          endTime: booking.endTime,
          venueAddress: booking.venueAddress,
          eventDescription: booking.eventDescription,
          latitude: booking.latitude,
          longitude: booking.longitude,
          termsAccepted: accepted,
          mockGcashNumber: mobileNumber.trim(),
          expectedTotalCents: booking.total,
        }),
      })

      const data = await response.json().catch(() => null)

      if (!response.ok || !data?.receipt) {
        setError({
          code: data?.code,
          message: data?.message ?? 'Checkout could not be completed. Please try again.',
        })
        return
      }

      setReceipt(data.receipt)
    } catch {
      setError({
        message: 'Could not reach the API. Try again to check whether your booking was saved.',
      })
    } finally {
      setSubmitting(false)
    }
  }

   if (receipt) {
    return (
      <section aria-live="polite">
        <p className="checkout-status">Simulated downpayment recorded</p>
        <h3 className="checkout-heading">Booking receipt</h3>

        <div className="event-selection">
          <strong>{receipt.bookingCode}</strong>
          <span>Receipt: {receipt.reference}</span>
          <span>Booking status: {receipt.bookingStatus}</span>
          <span>{booking.packageName} · {booking.dateLabel}</span>
          <span>{booking.venueAddress}, {booking.municipality}, Cavite</span>
        </div>

        <dl className="quote-list">
          <div>
            <dt>Booking total</dt>
            <dd>{formatAmount(receipt.totalCents)}</dd>
          </div>
          <div>
            <dt>Simulated downpayment</dt>
            <dd>{formatAmount(receipt.downpaymentCents)}</dd>
          </div>
          <div>
            <dt>Remaining balance</dt>
            <dd>{formatAmount(receipt.balanceCents)}</dd>
          </div>
        </dl>

        <p>Your date is reserved pending admin confirmation. No money was transferred.</p>

        <form method="dialog" className="package-actions">
          <button type="submit" className="button primary">Done</button>
        </form>
      </section>
    )
  }

  return (
    <>
      <div className="event-selection">
        <strong>{booking.packageName}</strong>
        <span>{booking.providerName} · {booking.dateLabel}</span>
        <span>{booking.startTime}–{booking.endTime} (Philippine time)</span>
        <span>{booking.venueAddress}, {booking.municipality}, Cavite</span>
        <span>
          Venue pin: {booking.latitude.toFixed(5)}, {booking.longitude.toFixed(5)}
        </span>
      </div>

      <dl className="quote-list">
        <div>
          <dt>Estimated total</dt>
          <dd>{formatAmount(booking.total)}</dd>
        </div>
        <div>
          <dt>50% mock downpayment</dt>
          <dd>{formatAmount(booking.downpayment)}</dd>
        </div>
      </dl>

      <form onSubmit={simulatePayment} className="checkout-form" aria-busy={submitting}>
        <h3 className="checkout-heading">Demo booking terms</h3>
        <p>
          The booking plan requires a 50% downpayment and specifies that the
          downpayment is forfeited if the customer cancels. Payment is simulated.
          A successful checkout reserves the date.
        </p>

        <label className="checkout-consent">
          <input
            type="checkbox"
            checked={accepted}
            disabled={submitting}
            onChange={(event) => setAccepted(event.target.checked)}
            required
          />
          I accept the demo booking terms.
        </label>

        <label className="checkout-mobile">
          Mock GCash mobile number
          <input
            type="tel"
            inputMode="numeric"
            autoComplete="off"
            maxLength={11}
            pattern={demoNumber}
            placeholder={demoNumber}
            value={mobileNumber}
            disabled={submitting}
            onChange={(event) => setMobileNumber(event.target.value)}
            aria-describedby="demo-number-hint"
            required
          />
        </label>
        <small id="demo-number-hint">Use the test number {demoNumber}.</small>

        {error && <p className="event-error" role="alert">{error.message}</p>}

        {error?.code === 'DATE_UNAVAILABLE' && (
          <button type="button" className="button outline" onClick={onChooseAnotherDate}>
            Choose Another Date
          </button>
        )}

        <div className="package-actions">
          <button type="submit" className="button primary" disabled={!canPay}>
            {submitting ? 'Submitting…' : `Simulate Payment · ${formatAmount(booking.downpayment)}`}
          </button>
        </div>
      </form>
    </>
  )
}

export default function MockGcashCheckout({ dialogRef, booking, onClose, onChooseAnotherDate }) {
  return (
    <dialog
      ref={dialogRef}
      className="info-dialog mock-checkout-dialog"
      aria-labelledby="mock-checkout-title"
      onClose={onClose}
    >
      <header className="package-dialog-header">
        <div>
          <p className="package-kicker">Booking · Step 4</p>
          <h2 id="mock-checkout-title">Mock GCash Checkout</h2>
        </div>

        <form method="dialog">
          <button type="submit" className="package-close" aria-label="Close checkout">
            ×
          </button>
        </form>
      </header>

      {booking && <CheckoutContent booking={booking} onChooseAnotherDate={onChooseAnotherDate} />}
    </dialog>
  )
}