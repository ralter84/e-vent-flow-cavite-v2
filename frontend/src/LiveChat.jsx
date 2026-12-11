import { useEffect, useId, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import './LiveChat.css'

const chatTime = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila',
  hour: 'numeric',
  minute: '2-digit',
})

async function fetchChatJson(url, signal) {
  const response = await fetch(url, {
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
  })

  const data = await response.json().catch(() => null)

  if (!response.ok || !data) {
    throw new Error(data?.message ?? 'Could not load chat data.')
  }

  return data
}

function mergeMessages(current, incoming) {
  const byId = new Map(current.map((message) => [message.id, message]))

  for (const message of incoming) {
    byId.set(message.id, message)
  }

  return [...byId.values()].sort((a, b) => a.id - b.id)
}

function ChatThread({ customerRoomId, viewerId }) {
  const socketRef = useRef(null)
  const historyRequest = useRef(null)
  const logRef = useRef(null)
  const inputId = useId()
  const [messages, setMessages] = useState([])
  const [nextBefore, setNextBefore] = useState(null)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [ready, setReady] = useState(false)
  const [status, setStatus] = useState('Connecting…')
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  const historyUrl = `/api/chat/${customerRoomId}/messages`
  const latestId = messages.at(-1)?.id

  useEffect(() => {
    const socket = io({ autoConnect: false, timeout: 5000 })
    const lifetime = new AbortController()
    let latestHistory

    socketRef.current = socket
    historyRequest.current = lifetime

    socket.on('receive_message', (message) => {
      if (message.customerRoomId === customerRoomId) {
        setMessages((current) => mergeMessages(current, [message]))
      }
    })

    socket.on('connect', async () => {
      latestHistory?.abort()
      const request = new AbortController()
      latestHistory = request
      setStatus('Opening conversation…')
      setError('')

      try {
        const joined = await socket.timeout(5000).emitWithAck('join_room', {
          customerRoomId,
        })

        if (request.signal.aborted) return

        if (!joined?.ok) {
          throw new Error(joined?.message ?? 'Could not open this conversation.')
        }

        setReady(true)
        setStatus('Connected')

        const history = await fetchChatJson(historyUrl, request.signal)

        if (!request.signal.aborted) {
          setMessages((current) => mergeMessages(current, history.messages))
          setNextBefore(history.nextBefore)
        }
      } catch (error) {
        if (!request.signal.aborted) {
          setError(error.message)
          setStatus('Check connection')
        }
      }
    })

    socket.on('disconnect', () => {
      latestHistory?.abort()
      setReady(false)
      setStatus('Disconnected')
    })

    socket.on('connect_error', (error) => {
      setReady(false)
      setStatus('Connection failed')
      setError(error.message)
    })

    socket.connect()

    return () => {
      lifetime.abort()
      latestHistory?.abort()
      socket.removeAllListeners()
      socket.disconnect()
      socketRef.current = null
    }
  }, [customerRoomId, historyUrl])

  useEffect(() => {
    const log = logRef.current
    if (log) log.scrollTop = log.scrollHeight
  }, [latestId])

  async function loadOlder() {
    const signal = historyRequest.current?.signal
    if (!nextBefore || loadingOlder || !signal || signal.aborted) return

    setLoadingOlder(true)
    setError('')

    try {
      const history = await fetchChatJson(`${historyUrl}?before=${nextBefore}`, signal)

      if (!signal.aborted) {
        setMessages((current) => mergeMessages(current, history.messages))
        setNextBefore(history.nextBefore)
      }
    } catch (error) {
      if (!signal.aborted) setError(error.message)
    } finally {
      if (!signal.aborted) setLoadingOlder(false)
    }
  }

  async function sendMessage(event) {
    event.preventDefault()

    const socket = socketRef.current
    const message = draft.trim()

    if (!ready || !socket?.connected || sending || !message) return

    setSending(true)
    setError('')

    try {
      const reply = await socket.volatile.timeout(5000).emitWithAck('send_message', {
        customerRoomId,
        message,
      })

      if (!reply?.ok) {
        setError(reply?.message ?? 'Could not send the message.')
        return
      }

      setMessages((current) => mergeMessages(current, [reply.message]))
      setDraft('')
    } catch {
      setError('Delivery was not confirmed. Check the conversation before sending again.')
    } finally {
      setSending(false)
    }
  }

  function reconnect() {
    const socket = socketRef.current
    if (!socket) return

    socket.disconnect()
    setReady(false)
    setError('')
    setStatus('Connecting…')
    socket.connect()
  }

  return (
    <div className="chat-thread">
      <div className="chat-status">
        <span role="status">{status}</span>
        {error && (
          <button type="button" className="button outline" onClick={reconnect}>
            Reconnect
          </button>
        )}
      </div>

      {nextBefore && (
        <button
          type="button"
          className="button outline"
          onClick={loadOlder}
          disabled={loadingOlder}
        >
          {loadingOlder ? 'Loading…' : 'Load older messages'}
        </button>
      )}

      <div className="chat-log" ref={logRef} role="log" aria-label="Messages">
        {messages.length === 0 && ready && <p>No messages yet.</p>}

        {messages.map((message) => {
          const mine = message.senderId === viewerId

          return (
            <article
              key={message.id}
              className={`chat-message${mine ? ' chat-message-mine' : ''}`}
            >
              <div className="chat-message-meta">
                <strong>{mine ? 'You' : message.role === 'ADMIN' ? 'Admin' : 'Customer'}</strong>
                <time dateTime={message.createdAt}>
                  {chatTime.format(new Date(message.createdAt))}
                </time>
              </div>
              <p>{message.message}</p>
            </article>
          )
        })}
      </div>

      {error && <p role="alert" className="chat-error">{error}</p>}

      <form className="chat-compose" onSubmit={sendMessage}>
        <div>
          <label htmlFor={inputId}>Message</label>
          <textarea
            id={inputId}
            rows={2}
            maxLength={1000}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            disabled={sending}
          />
        </div>

        <button
          type="submit"
          className="button primary"
          disabled={!ready || sending || !draft.trim()}
        >
          {sending ? 'Sending…' : 'Send'}
        </button>
      </form>
    </div>
  )
}

export function CustomerChat({ user }) {
  const [open, setOpen] = useState(false)
  const panelId = useId()

  if (user?.role !== 'USER') return null

  return (
    <aside className="chat-floating" aria-label="Customer support">
      {open && (
        <section id={panelId} className="chat-panel">
          <h2>Chat with Admin</h2>
          <ChatThread key={user.id} customerRoomId={user.id} viewerId={user.id} />
        </section>
      )}

      <button
        type="button"
        className="button primary"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((current) => !current)}
      >
        {open ? 'Close Chat' : 'Chat with Admin'}
      </button>
    </aside>
  )
}

export function AdminChatInbox({ user }) {
  const [customers, setCustomers] = useState(null)
  const [customerId, setCustomerId] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (user?.role !== 'ADMIN') return

    const controller = new AbortController()

    fetchChatJson('/api/chat/customers', controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setCustomers(data.customers)
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(error.message)
      })

    return () => controller.abort()
  }, [user?.id, user?.role])

  if (user?.role !== 'ADMIN') return null

  return (
    <section className="chat-panel chat-inbox">
      <h1>Live Chat</h1>

      {error && <p role="alert">{error}</p>}
      {!customers && !error && <p role="status">Loading customers…</p>}
      {customers?.length === 0 && <p>No customer accounts yet.</p>}

      {customers?.length > 0 && (
        <label>
          Customer
          <select value={customerId} onChange={(event) => setCustomerId(event.target.value)}>
            <option value="">Choose a customer</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.fullName} (#{customer.id})
              </option>
            ))}
          </select>
        </label>
      )}

      {customerId && (
        <ChatThread
          key={customerId}
          customerRoomId={Number(customerId)}
          viewerId={user.id}
        />
      )}
    </section>
  )
}