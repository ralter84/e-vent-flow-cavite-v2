import { useEffect, useState } from 'react'

export default function CustomerReviews() {
  const [reviews, setReviews] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let activeRequest

    async function loadReviews() {
      activeRequest?.abort()

      const request = new AbortController()
      activeRequest = request
      setError('')

      try {
        const response = await fetch('/api/reviews', {
          signal: request.signal,
          cache: 'no-store',
        })

        if (!response.ok) throw new Error('Could not load reviews.')

        const data = await response.json()
        if (!Array.isArray(data.reviews)) {
          throw new Error('Unexpected review response.')
        }

        if (!request.signal.aborted) setReviews(data.reviews)
      } catch {
        if (!request.signal.aborted) {
          setError('Customer reviews are temporarily unavailable.')
        }
      }
    }

    loadReviews()
    window.addEventListener('eventflow:reviews-updated', loadReviews)

    return () => {
      activeRequest?.abort()
      window.removeEventListener('eventflow:reviews-updated', loadReviews)
    }
  }, [])

  if (error) return <p role="status">{error}</p>
  if (!reviews) return <p role="status">Loading customer reviews…</p>
  if (reviews.length === 0) return <p>No customer reviews yet.</p>

  return (
    <div className="review-grid customer-review-grid">
      {reviews.map((review) => (
        <article key={review.id} className="review customer-review-card">
          <header>
            <span
              className="stars customer-review-stars"
              role="img"
              aria-label={`${review.rating} out of 5 stars`}
            >
              {Array.from({ length: 5 }, (_, index) =>
                index < review.rating ? '★' : '☆',
              ).join('')}
            </span>{' '}
            <strong>{review.displayName}</strong>
          </header>
          <p>{review.comment}</p>
          {review.imageUrls?.map((src, index) => (
            <img
              key={index}
              src={src}
              alt={`Photo ${index + 1} from ${review.displayName}'s review`}
              loading="lazy"
              width={112}
              height={84}
              style={{ objectFit: 'cover', borderRadius: 8, marginRight: 8 }}
            />
          ))}
        </article>
      ))}
    </div>
  )
}