import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

const pesos = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
})

function formatAmount(cents) {
  return cents === null ? 'To be confirmed' : pesos.format(cents / 100)
}

function calculateQuote(draft, municipalities) {
  const deliveryFee = municipalities.find(
    (rate) => rate.id === draft.municipalityRateId,
  )?.deliveryFee

  const rental = draft.rentalFee == null
    ? null
    : Math.round(draft.rentalFee * 100)

  const delivery = deliveryFee == null
    ? null
    : Math.round(Number(deliveryFee) * 100)

  const tax = rental === null ? null : Math.round(rental * 12 / 100)
  const total = rental === null || delivery === null
    ? null
    : rental + delivery + tax

  return {
    rental,
    delivery,
    tax,
    total,
    downpayment: total === null ? null : Math.round(total / 2),
  }
}

function VenueMap({ pin, setPin }) {
  const mapElement = useRef(null)
  const mapRef = useRef(null)
  const markerRef = useRef(null)

  useEffect(() => {
    const map = L.map(mapElement.current).setView([14.28, 120.91], 11)
    mapRef.current = map

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map)

    map.on('click', ({ latlng }) => setPin(latlng))

    const frame = requestAnimationFrame(() => map.invalidateSize())

    return () => {
      cancelAnimationFrame(frame)
      map.remove()
      mapRef.current = null
      markerRef.current = null
    }
  }, [setPin])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !pin) return

    if (markerRef.current) {
      markerRef.current.setLatLng(pin)
      return
    }

    const icon = L.divIcon({
      className: 'venue-pin-icon',
      html: '<span class="venue-pin-dot"></span>',
      iconSize: [24, 24],
      iconAnchor: [12, 18],
    })

    markerRef.current = L.marker(pin, {
      icon,
      title: 'Selected event venue',
    }).addTo(map)
  }, [pin])

  function pinMapCenter() {
    const map = mapRef.current
    if (map) setPin(map.getCenter())
  }

  return (
    <>
      <div
        ref={mapElement}
        className="venue-map"
        role="region"
        aria-label="Cavite venue map"
      />

      <div className="venue-map-actions">
        <button
          type="button"
          className="button outline"
          onClick={pinMapCenter}
        >
          Pin map center
        </button>

        <output aria-live="polite">
          {pin
            ? `Pinned: ${pin.lat.toFixed(5)}, ${pin.lng.toFixed(5)}`
            : 'Click the map or pin its center.'}
        </output>
      </div>
    </>
  )
}

export default function VenueQuote({
  dialogRef,
  draft,
  municipalities,
  onClose,
  onEdit,
  onCheckout,
}) {
  const [pin, setPin] = useState(null)

  const quote = draft ? calculateQuote(draft, municipalities) : null
  const hasCompleteQuote = quote !== null && quote.total !== null

  const rows = quote
    ? [
        ['Rental fee', quote.rental],
        ['Delivery fee', quote.delivery],
        ['Tax (12% of rental fee)', quote.tax],
        ['Estimated total', quote.total],
        ['50% downpayment', quote.downpayment],
      ]
    : []

  function handleClose() {
    setPin(null)
    onClose()
  }

  function handleCheckout() {
    if (!draft || !pin || !hasCompleteQuote) return

    onCheckout({
      ...draft,
      total: quote.total,
      downpayment: quote.downpayment,
      latitude: pin.lat,
      longitude: pin.lng,
    })
  }

  return (
    <dialog
      ref={dialogRef}
      className="info-dialog venue-dialog"
      aria-labelledby="venue-quote-title"
      onClose={handleClose}
    >
      <header className="package-dialog-header">
        <div>
          <p className="package-kicker">Booking · Step 3</p>
          <h2 id="venue-quote-title">Pin your venue and review the quote</h2>
        </div>

        <form method="dialog">
          <button
            type="submit"
            className="package-close"
            aria-label="Close quote"
          >
            ×
          </button>
        </form>
      </header>

      {draft && (
        <>
          <div className="event-selection">
            <strong>{draft.providerName}</strong>
            <span>{draft.packageName || 'Package selection pending'}</span>
            <span>{draft.dateLabel} · {draft.startTime}–{draft.endTime}</span>
            <span>{draft.venueAddress}, {draft.municipality}, Cavite</span>
          </div>

          <VenueMap pin={pin} setPin={setPin} />

          <h3 className="quote-heading">Sample quote</h3>
          <p>
            Delivery is based on the municipality you selected. Check that it
            matches the venue shown on the map.
          </p>

          <dl className="quote-list">
            {rows.map(([label, amount]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{formatAmount(amount)}</dd>
              </div>
            ))}
          </dl>

          {!hasCompleteQuote && (
            <p>Checkout requires a confirmed rental rate and delivery fee.</p>
          )}

          {hasCompleteQuote && !pin && (
            <p>Pin your event venue to continue to checkout.</p>
          )}

          <div className="package-actions">
            <button type="button" className="button outline" onClick={onEdit}>
              Edit Event Details
            </button>

            <button
              type="button"
              className="button primary"
              disabled={!pin || !hasCompleteQuote}
              onClick={handleCheckout}
            >
              Continue to Mock Checkout
            </button>
          </div>
        </>
      )}
    </dialog>
  )
}