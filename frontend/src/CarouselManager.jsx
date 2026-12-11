import { useEffect, useState } from 'react'

const emptySlide = {
  id: null,
  title: '',
  description: '',
  imageUrl: '',
  sortOrder: 0,
}

export default function CarouselManager({ request }) {
  const [slides, setSlides] = useState([])
  const [editor, setEditor] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function loadSlides() {
      try {
        const result = await request('/carousel', {
          signal: controller.signal,
        })

        if (!Array.isArray(result.slides)) {
          throw new Error('Unexpected carousel response.')
        }

        if (!controller.signal.aborted) setSlides(result.slides)
      } catch (error) {
        if (!controller.signal.aborted) setLoadError(error.message)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    loadSlides()
    return () => controller.abort()
  }, [request, reload])

  const disabled = loading || saving || Boolean(loadError)

  function refresh() {
    setLoading(true)
    setLoadError('')
    setReload((value) => value + 1)
  }

  function openEditor(slide) {
    setEditor(slide)
    setFeedback(null)
  }

  async function updateSlides(path, options, message) {
    if (disabled) return

    setSaving(true)
    setFeedback(null)

    try {
      await request(path, options)
      setEditor(null)
      setFeedback({ message })
      refresh()
    } catch (error) {
      setFeedback({ message: error.message, error: true })
    } finally {
      setSaving(false)
    }
  }

  function saveSlide(event) {
    event.preventDefault()
    if (!editor) return

    const fields = new FormData(event.currentTarget)
    const data = {
      title: String(fields.get('title')).trim(),
      description: String(fields.get('description')).trim(),
      imageUrl: String(fields.get('imageUrl')).trim(),
      sortOrder: Number(fields.get('sortOrder')),
    }

    updateSlides(
      editor.id === null ? '/carousel' : `/carousel/${editor.id}`,
      { method: editor.id === null ? 'POST' : 'PATCH', data },
      'Slide saved.',
    )
  }

  function deleteSlide(slide) {
    if (disabled || !window.confirm(`Delete "${slide.title}"?`)) return

    updateSlides(`/carousel/${slide.id}`, { method: 'DELETE' }, 'Slide deleted.')
  }

  return (
    <section className="admin-panel" aria-labelledby="carousel-manager-title">
      <div className="admin-row">
        <div>
          <h2 id="carousel-manager-title">Homepage slides</h2>
          <p>Slides with lower display numbers appear first.</p>
        </div>

        <button
          type="button"
          className="button primary"
          disabled={disabled}
          onClick={() => openEditor({
            ...emptySlide,
            sortOrder: slides.at(-1)?.sortOrder ?? 0,
          })}
        >
          Add Slide
        </button>
      </div>

      {loading && <p role="status">Loading slides…</p>}

      {loadError && (
        <div className="admin-feedback">
          <p className="admin-error" role="alert">{loadError}</p>
          <button type="button" className="button outline" onClick={refresh}>
            Try Again
          </button>
        </div>
      )}

      {feedback && !editor && (
        <p
          className={feedback.error ? 'admin-error' : 'admin-feedback'}
          role={feedback.error ? 'alert' : 'status'}
        >
          {feedback.message}
        </p>
      )}

      {!loading && !loadError && slides.length === 0 && (
        <p>No slides yet. Add a slide to show it on the homepage.</p>
      )}

      {slides.map((slide) => (
        <article className="admin-record admin-slide-record" key={slide.id}>
          <img src={slide.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />

          <div>
            <h3>{slide.title}</h3>
            <p>{slide.description}</p>
            <p>Display order: {slide.sortOrder}</p>
          </div>

          <div className="admin-actions">
            <button
              type="button"
              className="button outline"
              disabled={disabled}
              onClick={() => openEditor(slide)}
            >
              Edit
            </button>
            <button
              type="button"
              className="button outline"
              disabled={disabled}
              onClick={() => deleteSlide(slide)}
            >
              Delete
            </button>
          </div>
        </article>
      ))}

      {editor && (
        <form
          key={editor.id ?? 'new'}
          className="admin-editor"
          onSubmit={saveSlide}
        >
          <div className="admin-row">
            <h3>{editor.id === null ? 'Add slide' : 'Edit slide'}</h3>
            <button
              type="button"
              className="button outline"
              disabled={saving}
              onClick={() => {
                setEditor(null)
                setFeedback(null)
              }}
            >
              Cancel
            </button>
          </div>

          <label>
            Headline
            <textarea
              name="title"
              rows={2}
              maxLength={180}
              defaultValue={editor.title}
              autoFocus
              required
            />
          </label>

          <label>
            Description
            <textarea
              name="description"
              rows={3}
              maxLength={500}
              defaultValue={editor.description}
              required
            />
          </label>

          <label>
            Image URL or public file path
            <input
              name="imageUrl"
              defaultValue={editor.imageUrl}
              placeholder="/reception.webp"
              maxLength={2048}
              required
            />
          </label>

          <label>
            Display order
            <input
              name="sortOrder"
              type="number"
              step="1"
              defaultValue={editor.sortOrder}
              required
            />
          </label>

          {feedback?.error && <p className="admin-error" role="alert">{feedback.message}</p>}

          <button type="submit" className="button primary" disabled={disabled}>
            {saving ? 'Saving…' : 'Save Slide'}
          </button>
        </form>
      )}
    </section>
  )
}