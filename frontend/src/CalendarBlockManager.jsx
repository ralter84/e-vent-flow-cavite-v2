import { useEffect, useState } from 'react'

const dateKeyFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Manila',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const dateLabel = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'UTC',
  dateStyle: 'full',
})

export default function CalendarBlockManager({ services, request }) {
  const [selectedId, setSelectedId] = useState(null)
  const [result, setResult] = useState(null)
  const [revision, setRevision] = useState(0)
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState(null)

  const serviceId = selectedId ?? services[0]?.id
  const key = serviceId ? `${serviceId}:${revision}` : null
  const current = result?.key === key ? result : null
  const loading = Boolean(key && !current)
  const disabled = saving || loading || Boolean(current?.error)

  useEffect(() => {
    if (!key) return

    const controller = new AbortController()

    async function loadBlocks() {
      try {
        const data = await request(`/calendar/blocks?serviceId=${serviceId}`, {
          signal: controller.signal,
        })

        if (!Array.isArray(data.blocks)) {
          throw new Error('Unexpected calendar response.')
        }

        if (!controller.signal.aborted) {
          setResult({ key, blocks: data.blocks })
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setResult({ key, error: error.message })
        }
      }
    }

    loadBlocks()
    return () => controller.abort()
  }, [key, serviceId, request])

  async function saveBlock(path, options, message) {
    if (disabled || !serviceId) return false

    setSaving(true)
    setFeedback(null)

    try {
      await request(path, options)
      setFeedback({ message })
      setRevision((value) => value + 1)
      return true
    } catch (error) {
      setFeedback({ message: error.message, error: true })
      return false
    } finally {
      setSaving(false)
    }
  }

  async function handleBlock(event) {
    event.preventDefault()

    const form = event.currentTarget
    const date = new FormData(form).get('date')

    const saved = await saveBlock(
      '/calendar/block',
      { method: 'POST', data: { serviceId, date } },
      'Date blocked.',
    )

    if (saved) form.reset()
  }

  function handleUnblock(block) {
    if (disabled || !window.confirm(`Unblock ${block.date} for this service?`)) {
      return
    }

    saveBlock(
      `/calendar/block/${block.id}`,
      { method: 'DELETE' },
      'Date unblocked.',
    )
  }

  return (
    <section className="admin-panel" aria-labelledby="date-blocks-title">
      <h2 id="date-blocks-title">Manual date blocks</h2>
      <p>Block a full day for one service. Booking locks are managed with reservations.</p>

      {services.length === 0 ? (
        <p>No services found.</p>
      ) : (
        <form className="admin-editor" onSubmit={handleBlock}>
          <label>
            Service
            <select
              value={serviceId}
              disabled={saving}
              onChange={(event) => {
                setSelectedId(Number(event.target.value))
                setFeedback(null)
              }}
            >
              {services.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name}
                </option>
              ))}
            </select>
          </label>

          <label>
            Date to block
            <input
              name="date"
              type="date"
              min={dateKeyFormat.format(new Date())}
              required
            />
          </label>

          <button type="submit" className="button primary" disabled={disabled}>
            {saving ? 'Saving…' : 'Block Date'}
          </button>
        </form>
      )}

      {feedback && (
        <p
          className={feedback.error ? 'admin-error' : 'admin-feedback'}
          role={feedback.error ? 'alert' : 'status'}
        >
          {feedback.message}
        </p>
      )}

      {loading && <p role="status">Loading manual blocks…</p>}

      {current?.error && (
        <div className="admin-feedback">
          <p className="admin-error" role="alert">{current.error}</p>
          <button
            type="button"
            className="button outline"
            onClick={() => setRevision((value) => value + 1)}
          >
            Try Again
          </button>
        </div>
      )}

      {current?.blocks?.length === 0 && <p>No manual blocks for this service.</p>}

      {current?.blocks?.map((block) => (
        <article className="admin-record" key={block.id}>
          <strong>
            {dateLabel.format(new Date(`${block.date}T00:00:00.000Z`))}
          </strong>

          <button
            type="button"
            className="button outline"
            disabled={disabled}
            onClick={() => handleUnblock(block)}
          >
            Unblock Date
          </button>
        </article>
      ))}
    </section>
  )
}