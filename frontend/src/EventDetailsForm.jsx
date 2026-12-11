import { useState } from 'react'

export default function EventDetailsForm({
  dialogRef,
  booking,
  onReview,
  rateCatalog,
}) {
  const [municipality, setMunicipality] = useState('')
  const [error, setError] = useState('')

  function handleSubmit(event) {
    event.preventDefault()

    const fields = new FormData(event.currentTarget)
    const read = (name) => String(fields.get(name) ?? '').trim()

    const fullName = read('fullName')
    const email = read('email')
    const phone = read('phone').replace(/[\s-]/g, '')
    const startTime = read('startTime')
    const endTime = read('endTime')
    const venueAddress = read('venueAddress')
    const selectedRate = rateCatalog.data.find(
      (rate) => String(rate.id) === municipality,
    )

    const selectedMunicipality = municipality === 'other'
      ? read('otherMunicipality')
      : selectedRate?.municipality ?? ''

    if (!fullName || !venueAddress || !selectedMunicipality) {
      setError('Please enter your name, municipality, and venue address.')
      return
    }

    if (!/^(?:09|\+639)\d{9}$/.test(phone)) {
      setError('Enter a Philippine mobile number like 09171234567 or +639171234567.')
      return
    }

    if (endTime <= startTime) {
      setError('Choose an end time later than the start time on the same day.')
      return
    }

    setError('')
    onReview({
      fullName,
      email,
      phone,
      startTime,
      endTime,
      municipality: selectedMunicipality,
      municipalityRateId: selectedRate?.id ?? null,
      venueAddress,
      eventDescription: read('eventDescription'),
    })
  }

  return (
    <dialog
      ref={dialogRef}
      className="info-dialog event-dialog"
      aria-labelledby="event-details-title"
    >
      {booking && (
        <form onSubmit={handleSubmit}>
          <header className="package-dialog-header">
            <div>
              <p className="package-kicker">Booking · Step 2</p>
              <h2 id="event-details-title">Tell us about your event</h2>
            </div>

            <button
              type="button"
              className="package-close"
              aria-label="Close event details"
              onClick={() => dialogRef.current?.close()}
            >
              ×
            </button>
          </header>

          <div className="event-selection">
            <strong>{booking.providerName}</strong>
            <span>{booking.packageName || 'Package selection pending'}</span>
            <span>{booking.dateLabel}</span>
          </div>

          <div className="event-fields">
            <label className="event-wide">
              Full name
              <input name="fullName" autoComplete="name" required />
            </label>

            <label>
              Email address
              <input name="email" type="email" autoComplete="email" required />
            </label>

            <label>
              Mobile number
              <input
                name="phone"
                type="tel"
                autoComplete="tel"
                placeholder="09171234567"
                required
              />
            </label>

            <label>
              Start time
              <input name="startTime" type="time" required />
            </label>

            <label>
              End time
              <input name="endTime" type="time" required />
            </label>

            <label className="event-wide">
              Cavite city or municipality
              <select
                name="municipality"
                value={municipality}
                onChange={(event) => setMunicipality(event.target.value)}
                required
              >
                <option value="">
                  {rateCatalog.loading ? 'Loading municipalities…' : 'Select a city or municipality'}
                </option>

                {rateCatalog.data.map((rate) => (
                  <option key={rate.id} value={String(rate.id)}>
                    {rate.municipality}
                  </option>
                ))}

                <option value="other">Other city or municipality in Cavite</option>
              </select>
            </label>

            {rateCatalog.error && (
              <div className="event-wide">
                <p className="event-error" role="alert">{rateCatalog.error}</p>
                <button type="button" className="button outline" onClick={rateCatalog.retry}>
                  Try Again
                </button>
              </div>
            )}

                            {rateCatalog.error && (
                <div className="event-wide">
                    <p className="event-error" role="alert">{rateCatalog.error}</p>
                    <button type="button" className="button outline" onClick={rateCatalog.retry}>
                    Retry Delivery Rates
                    </button>
                </div>
                )}

            {municipality === 'other' && (
              <label className="event-wide">
                City or municipality name
                <input name="otherMunicipality" required />
              </label>
            )}

            <label className="event-wide">
              Venue address
              <input
                name="venueAddress"
                placeholder="Venue name, street, and barangay"
                required
              />
            </label>

            <label className="event-wide">
              Event description (optional)
              <textarea
                name="eventDescription"
                rows="3"
                placeholder="For example, a wedding reception for 80 guests"
              />
            </label>
          </div>

          {error && <p className="event-error" role="alert">{error}</p>}

          <div className="package-actions">
            <button
              type="button"
              className="button outline"
              onClick={() => dialogRef.current?.close()}
            >
              Close
            </button>
            <button type="submit" className="button primary">
              Review Event Details
            </button>
          </div>
        </form>
      )}
    </dialog>
  )
}