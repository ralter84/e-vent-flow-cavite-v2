import { useState } from 'react'

export default function BookingEditForm({ booking, onSaved, disabled = false }) {
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  if (!['PENDING', 'CONFIRMED'].includes(booking.status)) return null

  async function handleSubmit(event) {
    event.preventDefault()
    if (disabled || saving) return

    const fields = new FormData(event.currentTarget)
    const startTime = String(fields.get('startTime'))
    const endTime = String(fields.get('endTime'))

    if (endTime <= startTime) {
      setError('End time must be later than start time.')
      return
    }

    setSaving(true)
    setError('')

    try {
      const response = await fetch(`/api/bookings/${booking.id}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expectedUpdatedAt: booking.updatedAt,
          eventDate: fields.get('eventDate'),
          startTime,
          endTime,
          eventDescription: fields.get('eventDescription'),
        }),
      })

      const data = await response.json().catch(() => null)

      if (!response.ok || !data?.booking) {
        throw new Error(data?.message ?? 'Could not save your changes.')
      }

      onSaved(data.booking)
      setEditing(false)
      setNotice('Booking updated.')
    } catch (error) {
      setError(error.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="booking-edit">
      {notice && <p role="status">{notice}</p>}

      {editing ? (
        <form
          key={booking.updatedAt}
          className="event-fields booking-edit-form"
          aria-label={`Edit ${booking.bookingCode}`}
          onSubmit={handleSubmit}
          aria-busy={saving}
        >
          <label className="event-wide">
            Event date
            <input name="eventDate" type="date" defaultValue={booking.eventDate} required />
          </label>

          <label>
            Start time
            <input name="startTime" type="time" defaultValue={booking.startTime} required />
          </label>

          <label>
            End time
            <input name="endTime" type="time" defaultValue={booking.endTime} required />
          </label>

          <label className="event-wide">
            Event description
            <textarea
              name="eventDescription"
              rows={3}
              maxLength={2000}
              defaultValue={booking.eventDescription}
            />
          </label>

          {error && (
            <p className="event-wide booking-edit-error" role="alert">{error}</p>
          )}

          <div className="event-wide package-actions">
            <button
              type="button"
              className="button outline"
              disabled={saving}
              onClick={() => setEditing(false)}
            >
              Discard Changes
            </button>
            <button type="submit" className="button primary" disabled={disabled || saving}>
              {saving ? 'Saving…' : 'Save Booking'}
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          className="button outline"
          disabled={disabled}
          onClick={() => {
            setEditing(true)
            setNotice('')
            setError('')
          }}
        >
          Edit Booking
        </button>
      )}
    </div>
  )
}