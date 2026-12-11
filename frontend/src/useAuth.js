import { useEffect, useState } from 'react'

async function authRequest(path, { method = 'GET', data, signal } = {}) {
  const response = await fetch(`/api/auth/${path}`, {
    method,
    credentials: 'same-origin',
    signal,
    ...(data === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  })

  if (response.status === 204) return null
  if (path === 'me' && response.status === 401) return null

  const result = await response.json().catch(() => null)

  if (!response.ok) {
    throw new Error(
      result?.message ??
      'Could not reach the account service. Check that the API is running.',
    )
  }

  if (!result?.user) {
    throw new Error('Unexpected account response. Check the Vite proxy and backend.')
  }

  return result.user
}

export default function useAuth() {
  const [user, setUser] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)

  useEffect(() => {
    const controller = new AbortController()

    async function restoreSession() {
      try {
        const currentUser = await authRequest('me', { signal: controller.signal })

        if (!controller.signal.aborted) setUser(currentUser)
      } catch {
        if (!controller.signal.aborted) setUser(null)
      } finally {
        if (!controller.signal.aborted) setAuthLoading(false)
      }
    }

    restoreSession()
    return () => controller.abort()
  }, [])

  async function signIn(email, password) {
    const signedInUser = await authRequest('login', {
      method: 'POST',
      data: { email, password },
    })

    setUser(signedInUser)
    return signedInUser
  }

  async function registerAccount(details) {
  return authRequest('register', {
    method: 'POST',
    data: details,
  })
}

  async function signOut() {
    setAuthLoading(true)

    try {
      await authRequest('logout', { method: 'POST', data: {} })
      setUser(null)
    } finally {
      setAuthLoading(false)
    }
  }

  function clearSession() {
  setUser(null)
}

return { user, authLoading, signIn, signOut, registerAccount, clearSession }
    
 
}