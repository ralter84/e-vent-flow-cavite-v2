import { useEffect, useState } from 'react'

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const manilaDate = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
})

const monthLabel = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
})

const fullDate = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'UTC',
  dateStyle: 'full',
})

function todayInCavite() {
  const parts = Object.fromEntries(
    manilaDate.formatToParts(new Date()).map(({ type, value }) => [type, value]),
  )

  return new Date(Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
  ))
}

export default function AvailabilityCalendar({
  dialogRef,
  services,
  catalog,
  visit,
  provider,
  packageName,
  onProviderChange,
  onContinue,
}) {
  const [monthOffset, setMonthOffset] = useState(0)
  const [selectedDay, setSelectedDay] = useState(null)
  const [result, setResult] = useState(null)
  const [retry, setRetry] = useState(0)

  const today = todayInCavite()
  const firstDay = new Date(Date.UTC(
    today.getUTCFullYear(),
    today.getUTCMonth() + monthOffset,
    1,
  ))

  const year = firstDay.getUTCFullYear()
  const month = firstDay.getUTCMonth() + 1
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const sector = services.find((service) => service.theme === provider)?.sector
  const serviceId = catalog.data.find((service) => service.sector === sector)?.id

  const requestKey = visit && serviceId
    ? `${visit}:${serviceId}:${year}:${month}:${retry}`
    : null

  const availability = result?.key === requestKey ? result : null
  const loading = Boolean(requestKey && !availability)
  const error = availability?.error

  useEffect(() => {
    if (!requestKey) return

    const controller = new AbortController()
    const query = new URLSearchParams({ serviceId, year, month })

    async function loadAvailability() {
      try {
        const response = await fetch(`/api/calendar/availability?${query}`, {
          signal: controller.signal,
        })
        const data = await response.json().catch(() => null)

        if (!response.ok || !Array.isArray(data?.dates)) {
          throw new Error(data?.message ?? 'Could not load availability.')
        }

        if (!controller.signal.aborted) {
          setResult({
            key: requestKey,
            dates: new Map(data.dates.map(({ date, status }) => [date, status])),
          })
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setResult({ key: requestKey, error: error.message })
        }
      }
    }

    loadAvailability()
    return () => controller.abort()
  }, [requestKey, serviceId, year, month])

  function changeMonth(offset) {
    setSelectedDay(null)
    setMonthOffset((current) => current + offset)
  }

  function changeProvider(nextProvider) {
    if (nextProvider === provider) return

    setSelectedDay(null)
    onProviderChange(nextProvider)
  }

  function statusFor(date, key) {
    if (date < today) return 'Past'
    if (!availability?.dates) return 'Unavailable'

    const status = availability.dates.get(key)
    if (status === 'BOOKED') return 'Booked'
    if (status) return 'Blocked'
    return 'Available'
  }

  const selectedDate = selectedDay
    ? new Date(`${selectedDay}T00:00:00.000Z`)
    : null

  const canContinue =
    selectedDate && statusFor(selectedDate, selectedDay) === 'Available'

  return (
    <dialog
      ref={dialogRef}
      className="info-dialog availability-dialog"
      aria-labelledby="availability-title"
      onClose={() => {
        setMonthOffset(0)
        setSelectedDay(null)
      }}
    >
      <header className="package-dialog-header">
        <div>
          <p className="package-kicker">Booking · Step 1</p>
          <h2 id="availability-title">Choose your event date</h2>
        </div>
        <form method="dialog">
          <button type="submit" className="package-close" aria-label="Close calendar">
            ×
          </button>
        </form>
      </header>

      <p>Availability is shown per provider in Philippine time.</p>

      <div className="package-filters" role="group" aria-label="Choose a provider">
        {services.map((service) => (
          <button
            key={service.theme}
            type="button"
            className="package-filter"
            aria-pressed={service.theme === provider}
            onClick={() => changeProvider(service.theme)}
          >
            {service.label}
          </button>
        ))}
      </div>

      {packageName && <p><strong>Selected package:</strong> {packageName}</p>}

      {(catalog.loading || loading) && <p role="status">Checking available dates…</p>}

      {catalog.error && (
        <div>
          <p role="alert">{catalog.error}</p>
          <button type="button" className="button outline" onClick={catalog.retry}>
            Retry Services
          </button>
        </div>
      )}

      {!catalog.loading && !catalog.error && !serviceId && (
        <p>This provider is currently unavailable.</p>
      )}

      {error && (
        <div>
          <p role="alert">{error}</p>
          <button
            type="button"
            className="button outline"
            onClick={() => {
              setSelectedDay(null)
              setRetry((value) => value + 1)
            }}
          >
            Retry Availability
          </button>
        </div>
      )}

      <div className="calendar-toolbar">
        <button
          type="button"
          className="button outline"
          aria-label="Previous month"
          disabled={monthOffset === 0}
          onClick={() => changeMonth(-1)}
        >
          ‹
        </button>
        <strong aria-live="polite">{monthLabel.format(firstDay)}</strong>
        <button
          type="button"
          className="button outline"
          aria-label="Next month"
          onClick={() => changeMonth(1)}
        >
          ›
        </button>
      </div>

      <div className="availability-grid" role="group" aria-label="Calendar dates">
        {weekdays.map((day) => (
          <span className="calendar-weekday" key={day}>{day}</span>
        ))}

        {Array.from({ length: firstDay.getUTCDay() }, (_, index) => (
          <span key={`empty-${index}`} aria-hidden="true" />
        ))}

        {Array.from({ length: daysInMonth }, (_, index) => {
          const day = index + 1
          const date = new Date(Date.UTC(year, month - 1, day))
          const key = date.toISOString().slice(0, 10)
          const status = statusFor(date, key)

          return (
            <button
              key={key}
              type="button"
              className={`availability-day status-${status.toLowerCase()}`}
              aria-label={`${fullDate.format(date)}, ${status}`}
              aria-pressed={selectedDay === key}
              disabled={status !== 'Available'}
              onClick={() => setSelectedDay(key)}
            >
              {day}
            </button>
          )
        })}
      </div>

      <div className="availability-legend" aria-label="Date status legend">
        <span className="status-available">Available</span>
        <span className="status-booked">Booked</span>
        <span className="status-blocked">Blocked</span>
      </div>

      <p aria-live="polite">
        {selectedDate ? fullDate.format(selectedDate) : 'Select an available date.'}
      </p>

      <div className="package-actions">
        <button
          type="button"
          className="button primary"
          disabled={!canContinue}
          onClick={() => {
            if (canContinue) onContinue(fullDate.format(selectedDate), selectedDay)
          }}
        >
          Continue
        </button>
      </div>
    </dialog>
  )
}