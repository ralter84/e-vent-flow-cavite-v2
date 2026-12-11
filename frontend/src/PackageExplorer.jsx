const sectorForTheme = {
  studio: 'SUNDAY_COLOR_STUDIO',
  cart: 'SNOOPDOUGH_RENTAL_CART',
  projector: 'PROJECTOR_RENTAL_CAVITE',
}

const pesos = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
})

export default function PackageExplorer({
  dialogRef,
  services,
  catalog,
  activeProvider,
  onProviderChange,
  onSelectPackage,
}) {
  const service = catalog.data.find(
    (item) => item.sector === sectorForTheme[activeProvider],
  )

  return (
    <dialog
      ref={dialogRef}
      className="info-dialog package-dialog"
      aria-labelledby="package-explorer-title"
    >
      <header className="package-dialog-header">
        <div>
          <p className="package-kicker">E-Vent Flow Cavite</p>
          <h2 id="package-explorer-title">Explore event packages</h2>
        </div>

        <form method="dialog">
          <button type="submit" className="package-close" aria-label="Close packages">
            ×
          </button>
        </form>
      </header>

      <div className="package-filters" role="group" aria-label="Choose a provider">
        {services.map((item) => (
          <button
            key={item.theme}
            type="button"
            className="package-filter"
            aria-pressed={item.theme === activeProvider}
            onClick={() => onProviderChange(item.theme)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="catalog-package-list" aria-live="polite">
        {catalog.loading && <p>Loading packages…</p>}

        {catalog.error && (
          <div>
            <p role="alert">{catalog.error}</p>
            <button type="button" className="button outline" onClick={catalog.retry}>
              Try Again
            </button>
          </div>
        )}

        {!catalog.loading && !catalog.error && !service && (
          <p>This provider is currently unavailable.</p>
        )}

        {service && service.packages.length === 0 && (
          <p>{service.name} has no packages listed yet.</p>
        )}

        {service?.packages.map((item) => (
          <article className="package-detail" key={item.id}>
            <h3>{item.name}</h3>
            <p>{item.details}</p>

            <div className="package-price">
              <strong>{pesos.format(Number(item.price))}</strong>
              <span>Rental rate</span>
            </div>

            <button
              type="button"
              className="button primary"
              onClick={() =>
                onSelectPackage({
                  id: item.id,
                  serviceId: service.id,
                  provider: activeProvider,
                  name: item.name,
                  rentalFee: Number(item.price),
                })
              }
            >
              Select Package
            </button>
          </article>
        ))}
      </div>
    </dialog>
  )
}