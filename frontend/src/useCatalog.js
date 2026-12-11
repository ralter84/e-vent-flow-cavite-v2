import { useEffect, useState } from 'react'

function useCatalogResource(endpoint, responseKey) {
  const [result, setResult] = useState({
    data: [],
    loading: true,
    error: '',
  })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      try {
        const response = await fetch(endpoint, { signal: controller.signal })

        if (!response.ok) throw new Error('Catalog request failed.')

        const body = await response.json()

        if (!Array.isArray(body[responseKey])) {
          throw new Error('Invalid catalog response.')
        }

        if (!controller.signal.aborted) {
          setResult({
            data: body[responseKey],
            loading: false,
            error: '',
          })
        }
      } catch {
        if (!controller.signal.aborted) {
          setResult({
            data: [],
            loading: false,
            error: 'Could not load this data. Check that the backend is running.',
          })
        }
      }
    }

    load()
    return () => controller.abort()
  }, [endpoint, responseKey, attempt])

  function retry() {
    setResult({ data: [], loading: true, error: '' })
    setAttempt((previous) => previous + 1)
  }

  return { ...result, retry }
}

export default function useCatalog() {
  const services = useCatalogResource('/api/services', 'services')
  const municipalities = useCatalogResource('/api/municipalities', 'municipalities')

  return { services, municipalities }
}