import { useEffect, useRef, useState } from 'react'
import PackageExplorer from './PackageExplorer.jsx'
import AvailabilityCalendar from './AvailabilityCalendar.jsx'
import EventDetailsForm from './EventDetailsForm.jsx'
import VenueQuote from './VenueQuote.jsx'
import MockGcashCheckout from './MockGcashCheckout.jsx'
import SignInDialog from './SignInDialog.jsx'
import useAuth from './useAuth.js'
import useCatalog from './useCatalog.js'
import PasswordResetDialog from './PasswordResetDialog.jsx'
import AdminCatalogPage from './AdminCatalogPage.jsx'
import MyBookingsPage from './MyBookingsPage.jsx'
import CustomerReviews from './CustomerReviews.jsx'
import { CustomerChat } from './LiveChat.jsx'
import SiteMotion from './SiteMotion.jsx'
import SectorArtwork from './SectorArtwork.jsx'
const services = [
  {
    name: 'Sunday Color Studio',
    label: 'Golden Hour',
    description: 'Photography, cinematography & same-day edits',
    theme: 'studio',
    sector: 'SUNDAY_COLOR_STUDIO',
  },
  {
    name: 'SnoopDough Rental Cart',
    label: 'Snoop Dough',
    description: 'Event pandesal and snack packages',
    theme: 'cart',
    sector: 'SNOOPDOUGH_RENTAL_CART',
  },
  {
    name: 'Projector Rental Cavite',
    label: 'Rental Projector',
    description: '4K projectors and 9 × 12 ft screens',
    theme: 'projector',
    sector: 'PROJECTOR_RENTAL_CAVITE',
  },
]

const HERO_SLIDE_DURATION = 5000
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

const fallbackSlides = [
  {
    eyebrow: 'Unified event booking across Cavite',
    title: ['3-Way Variant Booking', 'for Your Perfect Event!'],
    description:
      'Book photography, food carts, and projector rentals across Cavite on one platform.',
    art: 'reception',
  },
  {
    eyebrow: 'SnoopDough Rental Cart',
    title: ['Fresh Pandesal', 'for Your Celebration'],
    description:
      'Bring an event snack cart to your celebration with Snoop Dough.',
    art: 'cart',
  },
  {
    eyebrow: 'Projector Rental Cavite',
    title: ['Bring Your Event', 'to the Big Screen'],
    description: 'Explore 4K projector rentals and 9 × 12 ft screens.',
    art: 'projector',
  },
]

export default function App() {
  const { user, authLoading, signIn, signOut, registerAccount, clearSession } = useAuth()
  const {
    services: serviceCatalog,
    municipalities: municipalityCatalog,
  } = useCatalog()

  const [activeSlide, setActiveSlide] = useState(0)
  const [carouselPlaying, setCarouselPlaying] = useState(
    () => !window.matchMedia(REDUCED_MOTION_QUERY).matches,
  )
  const [menuOpen, setMenuOpen] = useState(false)
  const [dialogContent, setDialogContent] = useState(null)
  const [activeProvider, setActiveProvider] = useState('studio')
  const [bookingProvider, setBookingProvider] = useState('studio')
  const [bookingPackage, setBookingPackage] = useState(null)
  const [dateBeforePackage, setDateBeforePackage] = useState(null)
  const [availabilityVisit, setAvailabilityVisit] = useState(0)
  const [eventBooking, setEventBooking] = useState(null)
  const [quoteDraft, setQuoteDraft] = useState(null)
  const [checkoutBooking, setCheckoutBooking] = useState(null)

  const infoDialogRef = useRef(null)
  const packageDialogRef = useRef(null)
  const availabilityDialogRef = useRef(null)
  const eventDetailsDialogRef = useRef(null)
  const venueQuoteDialogRef = useRef(null)
  const checkoutDialogRef = useRef(null)
  const signInDialogRef = useRef(null)
  const passwordResetDialogRef = useRef(null)
  const [resetToken, setResetToken] = useState(readResetToken)
  const [liveSlides, setLiveSlides] = useState(null)

  useEffect(() => {
    const handleHashChange = () => setResetToken(readResetToken())
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  useEffect(() => {
    if (!resetToken) return

    const resetDialog = passwordResetDialogRef.current
    if (resetDialog && !resetDialog.open) resetDialog.showModal()

    window.history.replaceState(
      window.history.state,
      '',
      window.location.pathname + window.location.search,
    )
  }, [resetToken])

  useEffect(() => {
    const controller = new AbortController()

    async function loadCarousel() {
      try {
        const response = await fetch('/api/carousel', {
          signal: controller.signal,
        })

        if (!response.ok) return

        const data = await response.json()
        if (!Array.isArray(data.slides) || controller.signal.aborted) return

        const loadedSlides = data.slides.map((item) => {
          const original = fallbackSlides.find(
            (slide) => `/${slide.art}.webp` === item.imageUrl,
          )
          const [firstLine, ...remainingLines] = item.title.split(/\r?\n/)

          return {
            id: item.id,
            art: original?.art ?? 'reception',
            eyebrow: original?.eyebrow ?? 'Unified event booking across Cavite',
            title: [firstLine, remainingLines.join(' ')],
            description: item.description,
            imageUrl: item.imageUrl,
          }
        })

        setActiveSlide(0)
        setLiveSlides(loadedSlides.length > 0 ? loadedSlides : [{
          art: 'reception',
          eyebrow: 'Unified event booking across Cavite',
          title: ['Plan your next event in Cavite'],
          description: 'Browse photography, food carts, and projector rentals.',
          imageUrl: '',
        }])
      } catch {
        // Keep the existing local slides when the catalog API is unavailable.
      }
    }

    loadCarousel()
    return () => controller.abort()
  }, [])

  function openPasswordRecovery() {
    signInDialogRef.current?.close()
    passwordResetDialogRef.current?.showModal()
  }

  function returnToSignIn() {
    passwordResetDialogRef.current?.close()
    signInDialogRef.current?.showModal()
  }

  const pagePath = window.location.pathname.replace(/\/$/, '')
  const isLandingPage = pagePath !== '/admin/catalog' && pagePath !== '/my-bookings'
  const slides = liveSlides ?? fallbackSlides
  const carouselRotating = isLandingPage && carouselPlaying && slides.length > 1
  const slide = slides[activeSlide] ?? slides[0]
  const heroImage = slide.imageUrl
    ?? `${import.meta.env.BASE_URL}${slide.art}.webp`
  const authLabel = authLoading ? 'Please wait…' : user ? 'Sign Out' : 'Sign In'

  useEffect(() => {
    if (!carouselRotating) return

    const motionPreference = window.matchMedia(REDUCED_MOTION_QUERY)

    function pauseForReducedMotion(event) {
      if (event.matches) setCarouselPlaying(false)
    }

    const timer = window.setTimeout(() => {
      setActiveSlide((activeSlide + 1) % slides.length)
    }, HERO_SLIDE_DURATION)

    motionPreference.addEventListener('change', pauseForReducedMotion)
    return () => {
      window.clearTimeout(timer)
      motionPreference.removeEventListener('change', pauseForReducedMotion)
    }
  }, [activeSlide, carouselRotating, slides])

  function pauseCarouselOnKeyboardFocus(event) {
    if (event.target.matches(':focus-visible')) setCarouselPlaying(false)
  }

  function changeSlide(offset) {
    setActiveSlide(
      (current) => (current + offset + slides.length) % slides.length,
    )
  }

  function showDetails(title, description) {
    setMenuOpen(false)
    setDialogContent({ title, description })
    infoDialogRef.current?.showModal()
  }

  async function showSignIn() {
    setMenuOpen(false)

    if (!user) {
      signInDialogRef.current?.showModal()
      return
    }

    try {
      await signOut()
    } catch (error) {
      showDetails('Could not sign out', error.message)
    }
  }

  function handleSignInSuccess(signedInUser) {
    if (checkoutBooking && venueQuoteDialogRef.current?.open) {
      if (signedInUser.role === 'USER') {
        checkoutDialogRef.current?.showModal()
      } else {
        setCheckoutBooking(null)
        showDetails('Customer account required', 'Sign in as a customer to submit a booking.')
      }

      return
    }

    const role = signedInUser.role === 'ADMIN' ? 'Admin' : 'Customer'

    showDetails(
      'Signed in',
      `Welcome, ${signedInUser.fullName}. Account role: ${role}.`,
    )
  }

  function openAvailability(provider = 'studio', selectedPackage = null) {
    setMenuOpen(false)
    setBookingProvider(provider)
    setBookingPackage(selectedPackage)
    setDateBeforePackage(null)
    setAvailabilityVisit((current) => current + 1)
    availabilityDialogRef.current?.showModal()
  }

  function openPackages(provider) {
    setDateBeforePackage(null)
    setActiveProvider(provider)
    packageDialogRef.current?.showModal()
  }

  function selectPackage(selectedPackage) {
    const provider = selectedPackage.provider ?? activeProvider
    const pendingDate = dateBeforePackage

    setDateBeforePackage(null)
    packageDialogRef.current?.close()

    if (pendingDate?.provider === provider) {
      showEventDetails(provider, selectedPackage, pendingDate.dateLabel, pendingDate.eventDate)
      return
    }

    openAvailability(provider, selectedPackage)
  }

  function changeBookingProvider(provider) {
    setBookingProvider(provider)
    setBookingPackage(null)
  }

  function continueBooking(dateLabel, eventDate) {
    availabilityDialogRef.current?.close()

    if (!bookingPackage) {
      openPackages(bookingProvider)
      setDateBeforePackage({ provider: bookingProvider, dateLabel, eventDate })
      return
    }

    showEventDetails(bookingProvider, bookingPackage, dateLabel, eventDate)
  }

  function showEventDetails(provider, selectedPackage, dateLabel, eventDate) {
    const service = services.find((item) => item.theme === provider)
    if (!service) return

    setBookingProvider(provider)
    setBookingPackage(selectedPackage)

    setEventBooking({
      providerName: service.name,
      serviceId: selectedPackage.serviceId,
      packageId: selectedPackage.id,
      packageName: selectedPackage.name,
      rentalFee: selectedPackage.rentalFee,
      dateLabel,
      eventDate,
    })

    eventDetailsDialogRef.current?.showModal()
  }

  function reviewEventDetails(details) {
    eventDetailsDialogRef.current?.close()

    setQuoteDraft({
      ...eventBooking,
      ...details,
      requestId: crypto.randomUUID(),
    })

    venueQuoteDialogRef.current?.showModal()
  }

  function editEventDetails() {
    venueQuoteDialogRef.current?.close()
    eventDetailsDialogRef.current?.showModal()
  }

  function openMockCheckout(booking) {
    if (user && user.role !== 'USER') {
      showDetails('Customer account required', 'Sign in as a customer to submit a booking.')
      return
    }

    setCheckoutBooking(booking)

    if (!user) {
      signInDialogRef.current?.showModal()
      return
    }

    checkoutDialogRef.current?.showModal()
  }

  function chooseAnotherDate() {
    checkoutDialogRef.current?.close()
    venueQuoteDialogRef.current?.close()
    openAvailability(bookingProvider, bookingPackage)
  }

  if (pagePath === '/admin/catalog') {
    return <AdminCatalogPage user={user} authLoading={authLoading} />
  }

  if (pagePath === '/my-bookings') {
    return <MyBookingsPage user={user} authLoading={authLoading} />
  }

  return (
    <div className="site" id="home">
      <SiteMotion />
      <header className="navbar">
        <a className="brand" href="#home" onClick={() => setMenuOpen(false)}>
          <span className="eventflow-brand-mark" aria-hidden="true">
            <img src="/eventflow-logo.png" alt="" />
          </span>
          E-Vent Flow Cavite
        </a>

        <nav
          id="main-navigation"
          className={`navigation${menuOpen ? ' open' : ''}`}
          aria-label="Main navigation"
        >
          <a href="#home" onClick={() => setMenuOpen(false)}>Home</a>
          <button type="button" onClick={() => openAvailability()}>Schedule</button>
          <a href="#reviews" onClick={() => setMenuOpen(false)}>Reviews</a>
          <a href="#about" onClick={() => setMenuOpen(false)}>About Us</a>
          {user?.role === 'ADMIN' && (
            <a href="/admin/catalog">Admin Catalog</a>
          )}
          {user?.role === 'USER' && (
            <a href="/my-bookings">My Bookings</a>
          )}

          <button
            type="button"
            className="mobile-sign-in"
            onClick={showSignIn}
            disabled={authLoading}
          >
            {authLabel}
          </button>
        </nav>

        <div className="nav-actions">
          <button
            type="button"
            className="button outline desktop-sign-in"
            onClick={showSignIn}
            disabled={authLoading}
          >
            {authLabel}
          </button>

          <button
            type="button"
            className="button primary"
            onClick={() => openAvailability()}
          >
            Book Now
          </button>

          <button
            type="button"
            className="menu-toggle"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            aria-controls="main-navigation"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span aria-hidden="true">{menuOpen ? '×' : '☰'}</span>
          </button>
        </div>
      </header>

      <main>
        <section
          className={`hero hero-${slide.art} hero-ken-burns`}
          aria-label="Featured services"
          aria-roledescription="carousel"
          onFocus={pauseCarouselOnKeyboardFocus}
          style={{ '--hero-slide-duration': `${HERO_SLIDE_DURATION}ms` }}
        >
          {heroImage && (
            <div className="hero-ken-burns__backdrop" aria-hidden="true">
              <img
                key={`${slide.id ?? slide.art}:${heroImage}`}
                className="hero-ken-burns__photo"
                data-motion-paused={slides.length > 1 && !carouselPlaying ? '' : undefined}
                src={heroImage}
                alt=""
              />
            </div>
          )}

          <div className="hero-copy" aria-live={carouselRotating ? 'off' : 'polite'}>
            <p className="eyebrow">{slide.eyebrow}</p>

            <h1>
              {slide.title[0]}
              {slide.title[1] && (
                <>
                  <br className="hero-break" />{' '}
                  {slide.title[1]}
                </>
              )}
            </h1>

            <p className="hero-description">{slide.description}</p>

            <div className="hero-actions">
              <button
                type="button"
                className="button primary"
                onClick={() => openAvailability()}
              >
                Book Now
              </button>

              <button
                type="button"
                className="button light"
                onClick={() => openAvailability()}
              >
                Check Available Dates
              </button>
            </div>
          </div>

          {slides.length > 1 && (
            <div className="carousel-controls" role="group" aria-label="Carousel controls">
              <button
                type="button"
                className="arrow"
                aria-label={carouselPlaying ? 'Pause slideshow' : 'Play slideshow'}
                onClick={() => setCarouselPlaying((playing) => !playing)}
              >
                <span aria-hidden="true">{carouselPlaying ? 'Ⅱ' : '▶︎'}</span>
              </button>
              <button
                type="button"
                className="arrow"
                aria-label="Previous slide"
                onClick={() => changeSlide(-1)}
              >
                ‹
              </button>

              {slides.map((item, index) => (
                <button
                  key={item.id ?? item.art}
                  type="button"
                  className="dot-button"
                  aria-label={`Slide ${index + 1}: ${item.eyebrow}`}
                  aria-pressed={index === activeSlide}
                  onClick={() => setActiveSlide(index)}
                >
                  <span />
                </button>
              ))}

              <button
                type="button"
                className="arrow"
                aria-label="Next slide"
                onClick={() => changeSlide(1)}
              >
                ›
              </button>
            </div>
          )}
        </section>

        <section id="services" className="content-section" aria-labelledby="service-heading" data-motion-reveal>
          <div className="section-heading">
            <h2 id="service-heading">Our three event service sectors</h2>
            <p>Find the right package for your event.</p>
          </div>

          <div className="service-grid">
            {services.map((service) => (
              <article className="service-card" key={service.theme} data-motion-card data-themed-card>
                <SectorArtwork sector={service.sector} />

                <div className="service-copy">
                  <div className="service-top">
                    <span className={`service-label ${service.theme}`}>
                      {service.label}
                    </span>

                    <button
                      className="button outline package-button"
                      type="button"
                      onClick={() => openPackages(service.theme)}
                    >
                      View Packages
                    </button>
                  </div>

                  <h3>{service.name}</h3>
                  <p>{service.description}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section
          id="reviews"
          className="content-section reviews"
          aria-labelledby="reviews-heading"
          data-motion-reveal
        >
          <div className="section-heading">
            <h2 id="reviews-heading">Customer reviews</h2>
          </div>

          <CustomerReviews />
        </section>
      </main>

      <footer id="about" className="footer">
        <strong>E-Vent Flow Cavite</strong>
        <span>Tanza, Cavite</span>
        <a href="#services">Service Sectors</a>
        <button
          type="button"
          onClick={() =>
            showDetails(
              'Contact',
              'E-Vent Flow Cavite serves events across Cavite from Tanza.',
            )
          }
        >
          Contact
        </button>
      </footer>

      <dialog
        ref={infoDialogRef}
        className="info-dialog"
        aria-labelledby="dialog-title"
      >
        <h2 id="dialog-title">{dialogContent?.title}</h2>
        <p>{dialogContent?.description}</p>
        <form method="dialog">
          <button type="submit" className="button primary">Close</button>
        </form>
      </dialog>

      <PackageExplorer
        dialogRef={packageDialogRef}
        services={services}
        catalog={serviceCatalog}
        activeProvider={activeProvider}
        onProviderChange={setActiveProvider}
        onSelectPackage={selectPackage}
      />

      <AvailabilityCalendar
  dialogRef={availabilityDialogRef}
  services={services}
  catalog={serviceCatalog}
  visit={availabilityVisit}
  provider={bookingProvider}
  packageName={bookingPackage?.name}
  onProviderChange={changeBookingProvider}
  onContinue={continueBooking}
/>

      <EventDetailsForm
        dialogRef={eventDetailsDialogRef}
        booking={eventBooking}
        onReview={reviewEventDetails}
        rateCatalog={municipalityCatalog}
      />

      <VenueQuote
        dialogRef={venueQuoteDialogRef}
        draft={quoteDraft}
        municipalities={municipalityCatalog.data}
        onClose={() => {
          setQuoteDraft(null)
          setCheckoutBooking(null)
        }}
        onEdit={editEventDetails}
        onCheckout={openMockCheckout}
      />

      <MockGcashCheckout
        dialogRef={checkoutDialogRef}
        booking={checkoutBooking}
        onClose={() => setCheckoutBooking(null)}
        onChooseAnotherDate={chooseAnotherDate}
      />

      <SignInDialog
  dialogRef={signInDialogRef}
  onSignIn={signIn}
  onRegister={registerAccount}
  onForgotPassword={openPasswordRecovery}
  onSuccess={handleSignInSuccess}
/>
      <PasswordResetDialog
  key={resetToken ?? 'request'}
  dialogRef={passwordResetDialogRef}
  resetToken={resetToken}
  onClose={() => setResetToken(null)}
  onBackToSignIn={returnToSignIn}
  onPasswordChanged={clearSession}
/>

      {user?.role === 'USER' && <CustomerChat key={user.id} user={user} />}
    </div>
  )
}

function readResetToken() {
  return new URLSearchParams(window.location.hash.slice(1)).get('reset')
}