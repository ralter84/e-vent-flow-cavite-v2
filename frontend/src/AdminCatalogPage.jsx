import { useEffect, useState } from 'react'
import './AdminCatalogPage.css'
import CarouselManager from './CarouselManager.jsx'
import CalendarBlockManager from './CalendarBlockManager.jsx'
import AdminBookingsManager from './AdminBookingsManager.jsx'
import ProfitReportPage from './ProfitReportPage.jsx'
import { AdminChatInbox } from './LiveChat.jsx'

const sectionTitles = {
  services: 'Service catalog',
  rates: 'Municipality rates',
  carousel: 'Homepage carousel',
  calendar: 'Booking calendar',
  bookings: 'Booking management',
}

const pesos = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
})

async function catalogRequest(path, { method = 'GET', data, signal } = {}) {
  const response = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    signal,
    ...(data === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  })

  if (response.status === 204) return null

  const result = await response.json().catch(() => null)

  if (!response.ok || !result) {
    throw new Error(result?.message ?? 'Could not reach the catalog API.')
  }

  return result
}

function editTarget({ kind, record, serviceId }) {
  if (kind === 'service') return `/services/${record.id}`

  if (kind === 'package') {
    return record
      ? `/packages/${record.id}`
      : `/services/${serviceId}/packages`
  }

  return record ? `/municipalities/${record.id}` : '/municipalities'
}

function editData(kind, fields) {
  const read = (name) => String(fields.get(name) ?? '').trim()

  if (kind === 'service') {
    return {
      name: read('name'),
      description: read('description'),
      isActive: fields.has('isActive'),
    }
  }

  if (kind === 'package') {
    return {
      name: read('name'),
      price: read('price'),
      details: read('details'),
      imageUrl: read('imageUrl') || null,
    }
  }

  return {
    municipality: read('municipality'),
    deliveryFee: read('deliveryFee'),
    isSupported: fields.has('isSupported'),
  }
}

function CatalogEditor({ editor, busy, error, onSave, onCancel }) {
  const { kind, record } = editor

  function handleSubmit(event) {
    event.preventDefault()
    onSave(editData(kind, new FormData(event.currentTarget)))
  }

  return (
    <form className="admin-editor" onSubmit={handleSubmit}>
      <div className="admin-row">
        <h3>
          {record ? 'Edit' : 'Add'} {kind === 'rate' ? 'delivery rate' : kind}
        </h3>
        <button className="button outline" type="button" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
      </div>

      {kind === 'rate' ? (
        <>
          <label>
            Municipality
            <input name="municipality" autoFocus defaultValue={record?.municipality} maxLength={120} required />
          </label>

          <label>
            Delivery fee (₱)
            <input
              name="deliveryFee"
              type="number"
              min="0"
              max="99999999.99"
              step="0.01"
              defaultValue={record?.deliveryFee}
              required
            />
          </label>

          <label className="admin-checkbox">
            <input
              name="isSupported"
              type="checkbox"
              defaultChecked={record?.isSupported ?? true}
            />
            Available for bookings
          </label>
        </>
      ) : (
        <>
          <label>
            Name
            <input name="name" autoFocus defaultValue={record?.name} maxLength={120} required />
          </label>

          {kind === 'package' && (
            <label>
              Rental price (₱)
              <input
                name="price"
                type="number"
                min="0"
                max="99999999.99"
                step="0.01"
                defaultValue={record?.price}
                required
              />
            </label>
          )}

          <label>
            {kind === 'service' ? 'Description' : 'Package details'}
            <textarea
              name={kind === 'service' ? 'description' : 'details'}
              defaultValue={kind === 'service' ? record?.description : record?.details}
              maxLength={2000}
              rows={3}
              required
            />
          </label>

          {kind === 'package' ? (
            <label>
              Image URL (optional)
              <input
                name="imageUrl"
                type="url"
                defaultValue={record?.imageUrl ?? ''}
                maxLength={2048}
              />
            </label>
          ) : (
            <label className="admin-checkbox">
              <input
                name="isActive"
                type="checkbox"
                defaultChecked={record?.isActive ?? true}
              />
              Visible in the customer catalog
            </label>
          )}
        </>
      )}

      {error && <p className="admin-error" role="alert">{error}</p>}

      <button className="button primary" type="submit" disabled={busy}>
        {busy ? 'Saving…' : 'Save Changes'}
      </button>
    </form>
  )
}

function CatalogWorkspace({ user }) {
  const [section, setSection] = useState('services')
  const [serviceId, setServiceId] = useState(null)
  const [catalog, setCatalog] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reload, setReload] = useState(0)
  const [editor, setEditor] = useState(null)
  const [editorError, setEditorError] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)

  useEffect(() => {
    const controller = new AbortController()

    async function loadCatalog() {
      try {
        const result = await catalogRequest('/admin/catalog', {
          signal: controller.signal,
        })

        if (!controller.signal.aborted) setCatalog(result)
      } catch (error) {
        if (!controller.signal.aborted) setLoadError(error.message)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    loadCatalog()
    return () => controller.abort()
  }, [reload])

  const service = catalog?.services.find((item) => item.id === serviceId)
    ?? catalog?.services[0]

  const controlsDisabled = busy || loading || Boolean(loadError)
  const pageTitle = sectionTitles[section]
  const isProfitSection = section === 'profit'
  const isChatSection = section === 'chat'
  const showCatalogStatus = section !== 'carousel' && !isProfitSection && !isChatSection

  function refreshCatalog() {
    setLoading(true)
    setLoadError('')
    setReload((value) => value + 1)
  }

  function openEditor(nextEditor) {
    setEditorError('')
    setEditor(nextEditor)
  }

  function changeSection(nextSection) {
    setSection(nextSection)
    setEditor(null)
    setFeedback(null)
  }

  async function saveEditor(data) {
    if (!editor || controlsDisabled) return

    setBusy(true)
    setEditorError('')
    setFeedback(null)

    try {
      await catalogRequest(editTarget(editor), {
        method: editor.record ? 'PATCH' : 'POST',
        data,
      })

      setEditor(null)
      setFeedback({ message: 'Changes saved.' })
      refreshCatalog()
    } catch (error) {
      setEditorError(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function deletePackage(item) {
    if (controlsDisabled || !window.confirm(`Delete "${item.name}"?`)) return

    setBusy(true)
    setFeedback(null)

    try {
      await catalogRequest(`/packages/${item.id}`, { method: 'DELETE' })
      setEditor(null)
      setFeedback({ message: 'Package deleted.' })
      refreshCatalog()
    } catch (error) {
      setFeedback({ message: error.message, error: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="admin-catalog">
      <aside className="admin-rail">
        <strong>E-Vent Flow Cavite</strong>
        <p>Admin console</p>

        <nav aria-label="Admin catalog sections">
          <button
            type="button"
            aria-pressed={section === 'services'}
            disabled={busy}
            onClick={() => changeSection('services')}
          >
            Services & Packages
          </button>
          <button
            type="button"
            aria-pressed={section === 'rates'}
            disabled={busy}
            onClick={() => changeSection('rates')}
          >
            Municipality Rates
          </button>
          <button
            type="button"
            aria-pressed={section === 'carousel'}
            disabled={busy}
            onClick={() => changeSection('carousel')}
          >
            Carousel
          </button>
          <button
            type="button"
            aria-pressed={section === 'calendar'}
            disabled={busy}
            onClick={() => changeSection('calendar')}
          >
            Calendar
          </button>
          <button
            type="button"
            aria-pressed={section === 'bookings'}
            disabled={busy}
            onClick={() => changeSection('bookings')}
          >
            Bookings
          </button>
          <button
            type="button"
            aria-pressed={isProfitSection}
            disabled={busy}
            onClick={() => changeSection('profit')}
          >
            Profit Report
          </button>
          <button
            type="button"
            aria-pressed={isChatSection}
            disabled={busy}
            onClick={() => changeSection('chat')}
          >
            Live Chat
          </button>
        </nav>

        <a href="/">View customer website</a>
      </aside>

      <main className="admin-main">
        <header className="admin-row">
          {!isProfitSection && !isChatSection && <h1>{pageTitle}</h1>}
          <span className="sample-label">{user.fullName} · Admin</span>
        </header>

        {showCatalogStatus && loading && <p role="status">Loading catalog…</p>}

        {showCatalogStatus && loadError && (
          <div className="admin-feedback">
            <p className="admin-error" role="alert">{loadError}</p>
            <button type="button" className="button outline" onClick={refreshCatalog}>
              Try Again
            </button>
          </div>
        )}

        {showCatalogStatus && feedback && (
          <p
            className={feedback.error ? 'admin-error' : 'admin-feedback'}
            role={feedback.error ? 'alert' : 'status'}
          >
            {feedback.message}
          </p>
        )}

        {catalog && section === 'services' && (
          <section className="admin-panel" aria-label="Services and packages">
            <div className="package-filters" role="group" aria-label="Select a service">
              {catalog.services.map((item) => (
                <button
                  className="package-filter"
                  type="button"
                  key={item.id}
                  aria-pressed={item.id === service?.id}
                  disabled={controlsDisabled}
                  onClick={() => {
                    setServiceId(item.id)
                    setEditor(null)
                  }}
                >
                  {item.name}
                </button>
              ))}
            </div>

            {service ? (
              <>
                <div className="admin-row">
                  <div>
                    <h2>{service.name}</h2>
                    <p>{service.isActive ? 'Active' : 'Inactive'} · {service.description}</p>
                  </div>
                  <button
                    type="button"
                    className="button outline"
                    disabled={controlsDisabled}
                    onClick={() => openEditor({ kind: 'service', record: service })}
                  >
                    Edit Service
                  </button>
                </div>

                <div className="admin-row admin-subheading">
                  <h3>Packages</h3>
                  <button
                    type="button"
                    className="button primary"
                    disabled={controlsDisabled}
                    onClick={() => openEditor({ kind: 'package', serviceId: service.id })}
                  >
                    Add Package
                  </button>
                </div>

                {service.packages.length === 0 && <p>No packages listed yet.</p>}

                {service.packages.map((item) => (
                  <article className="admin-record" key={item.id}>
                    <div>
                      <h3>{item.name} · {pesos.format(Number(item.price))}</h3>
                      <p>{item.details}</p>
                    </div>

                    <div className="admin-actions">
                      <button
                        type="button"
                        className="button outline"
                        disabled={controlsDisabled}
                        onClick={() => openEditor({ kind: 'package', record: item })}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="button outline"
                        disabled={controlsDisabled}
                        onClick={() => deletePackage(item)}
                      >
                        Delete
                      </button>
                    </div>
                  </article>
                ))}
              </>
            ) : (
              <p>No services found. Run the catalog seed first.</p>
            )}
          </section>
        )}

        {catalog && section === 'rates' && (
          <section className="admin-panel" aria-label="Delivery rates">
            <div className="admin-row">
              <h2>Cavite delivery rates</h2>
              <button
                type="button"
                className="button primary"
                disabled={controlsDisabled}
                onClick={() => openEditor({ kind: 'rate' })}
              >
                Add Municipality Rate
              </button>
            </div>

            {catalog.municipalities.length === 0 && <p>No delivery rates yet.</p>}

            {catalog.municipalities.map((rate) => (
              <article className="admin-record" key={rate.id}>
                <div>
                  <h3>{rate.municipality} · {pesos.format(Number(rate.deliveryFee))}</h3>
                  <p>{rate.isSupported ? 'Supported' : 'Unavailable for bookings'}</p>
                </div>
                <button
                  type="button"
                  className="button outline"
                  disabled={controlsDisabled}
                  onClick={() => openEditor({ kind: 'rate', record: rate })}
                >
                  Edit Rate
                </button>
              </article>
            ))}
          </section>
        )}

        {section === 'carousel' && <CarouselManager request={catalogRequest} />}

        {catalog && section === 'calendar' && (
          <CalendarBlockManager services={catalog.services} request={catalogRequest} />
        )}

        {catalog && section === 'bookings' && (
          <AdminBookingsManager services={catalog.services} request={catalogRequest} />
        )}

        {isProfitSection && <ProfitReportPage />}

        {isChatSection && <AdminChatInbox key={user.id} user={user} />}

        {editor && (
          <CatalogEditor
            key={`${editor.kind}-${editor.record?.id ?? 'new'}`}
            editor={editor}
            busy={controlsDisabled}
            error={editorError}
            onSave={saveEditor}
            onCancel={() => setEditor(null)}
          />
        )}
      </main>
    </div>
  )
}

export default function AdminCatalogPage({ user, authLoading }) {
  if (authLoading) {
    return <main className="admin-access">Checking your session…</main>
  }

  if (user?.role !== 'ADMIN') {
    return (
      <main className="admin-access">
        <h1>Admin access required</h1>
        <p>Sign in with your admin account to manage the catalog.</p>
        <a className="button primary" href="/">Return to the website</a>
      </main>
    )
  }
  return <CatalogWorkspace user={user} />
}