import { useId, useRef, useState } from 'react'


async function makeReviewPhoto(file) {
  if (
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
    file.size > 5 * 1024 * 1024
  ) {
    throw new Error('Choose a JPG, PNG, or WebP photo up to 5 MB.')
  }

  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error(`Could not open ${file.name}. Try another photo.`)
  })

  try {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')

    if (!context) throw new Error('Photo resizing is unavailable.')

    for (const size of [640, 480, 320]) {
      const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height))

      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))

      context.fillStyle = '#fff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)

      const src = canvas.toDataURL('image/jpeg', 0.65)

      if (src.length <= 34150) return { src, value: src }
    }

    throw new Error('This photo could not be compressed. Try another photo.')
  } finally {
    bitmap.close()
  }
}
export default function RateUsButton({ booking, onSaved }) {
  const dialog = useRef(null)
  const titleId = useId()
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [isAnonymous, setIsAnonymous] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [photos, setPhotos] = useState([])
  const [processingPhotos, setProcessingPhotos] = useState(false)

  if (booking.status !== 'COMPLETED') return null

  const review = booking.review
  const label = review ? 'Edit Rating' : 'Rate Us'

  function openReview() {
    setRating(review?.rating ?? 0)
    setComment(review?.comment ?? '')
    setIsAnonymous(review?.isAnonymous ?? false)
    setError('')
    setNotice('')
    setPhotos(
      (review?.imageUrls ?? []).map((src, index) => ({
        src,
        value: index,
      })),
    )
    dialog.current?.showModal()
  }

  async function addReviewPhotos(event) {
    const files = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ''

    if (!files.length) return
    setError('')

    if (photos.length + files.length > 2) {
      setError('Choose up to two photos. Remove a photo to add another.')
      return
    }

    setProcessingPhotos(true)

    try {
      const additions = await Promise.all(files.map(makeReviewPhoto))
      setPhotos((current) => [...current, ...additions])
    } catch (error) {
      setError(error.message)
    } finally {
      setProcessingPhotos(false)
    }
  }

  async function saveReview(event) {
    event.preventDefault()
    if (saving || processingPhotos) return

    const feedback = {
      rating,
      comment: comment.trim(),
      isAnonymous,
    }

    const payload = {
      ...feedback,
      photos: photos.map((photo) => photo.value),
    }

    if (!feedback.comment) {
      setError('Enter a comment before submitting.')
      return
    }

    setSaving(true)
    setError('')

    try {
      const response = await fetch(
        review ? `/api/reviews/${review.id}` : '/api/reviews',
        {
          method: review ? 'PATCH' : 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            review ? payload : { bookingId: booking.id, ...payload },
          ),
        },
      )

      const result = await response.json().catch(() => null)

      if (!response.ok || !result?.review?.id) {
        setError(result?.message ?? 'Could not save your review. Please try again.')
        return
      }

      onSaved({
        id: booking.id,
        review: {
          imageUrls: review?.imageUrls ?? [],
          ...feedback,
          ...result.review,
        },
      })

      dialog.current?.close()
      window.dispatchEvent(new Event('eventflow:reviews-updated'))
      setNotice(review ? 'Review updated.' : 'Thanks for your review!')
    } catch {
      setError('Could not reach the review service. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <button type="button" className="button outline" onClick={openReview}>
        {label}
      </button>

      {notice && <p role="status">{notice}</p>}

      <dialog
        ref={dialog}
        className="info-dialog"
        aria-labelledby={titleId}
        onCancel={(event) => {
          if (saving || processingPhotos) event.preventDefault()
        }}
      >
        <form onSubmit={saveReview} aria-busy={saving || processingPhotos}>
          <h2 id={titleId}>{label}</h2>
          <p>{booking.bookingCode} · {booking.serviceName}</p>

          <fieldset disabled={saving}>
            <legend>Star rating</legend>

            {[1, 2, 3, 4, 5].map((value) => (
              <label key={value}>
                <input
                  type="radio"
                  name={`${titleId}-rating`}
                  value={value}
                  checked={rating === value}
                  onChange={() => setRating(value)}
                  aria-label={`${value} ${value === 1 ? 'star' : 'stars'}`}
                  required
                />
                {value} ★{' '}
              </label>
            ))}
          </fieldset>

          <p>
            <label htmlFor={`${titleId}-comment`}>Comment</label>
            <br />
            <textarea
              id={`${titleId}-comment`}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              rows={4}
              maxLength={2000}
              required
              disabled={saving}
            />
          </p>

          <fieldset disabled={saving || processingPhotos}>
            <legend>Photos (optional)</legend>

            {photos.map((photo, index) => (
              <div key={index}>
                <img
                  src={photo.src}
                  alt={`Review photo ${index + 1}`}
                  width={96}
                  height={72}
                  style={{ objectFit: 'cover', borderRadius: 8 }}
                />
                <button
                  type="button"
                  className="button outline"
                  onClick={() => {
                    setPhotos((current) => current.filter((_, i) => i !== index))
                    setError('')
                  }}
                >
                  Remove photo {index + 1}
                </button>
              </div>
            ))}

            <label>
              Add photos ({photos.length}/2)
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                disabled={photos.length >= 2}
                onChange={addReviewPhotos}
              />
            </label>

            {processingPhotos && <p role="status">Preparing photos…</p>}
          </fieldset>

          <p>
            <label>
              <input
                type="checkbox"
                checked={isAnonymous}
                onChange={(event) => setIsAnonymous(event.target.checked)}
                disabled={saving}
              />
              {' '}Display my review anonymously
            </label>
          </p>

          {error && <p role="alert">{error}</p>}

          <div className="package-actions">
            <button
              type="button"
              className="button outline"
              onClick={() => dialog.current?.close()}
              disabled={saving || processingPhotos}
            >
              Close
            </button>
            <button type="submit" className="button primary" disabled={saving || processingPhotos}>
              {saving ? 'Saving…' : review ? 'Save Changes' : 'Submit Review'}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  )
}