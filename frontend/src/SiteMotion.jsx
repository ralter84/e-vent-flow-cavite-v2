import { useEffect } from 'react'
import './SiteMotion.css'

export default function SiteMotion() {
  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

    if (reducedMotion.matches || !('IntersectionObserver' in window)) {
      return
    }

    const targets = [...document.querySelectorAll('[data-motion-reveal]')]
      .filter((element) => element.getBoundingClientRect().top >= window.innerHeight)

    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue

        entry.target.classList.remove('motion-pending')
        observer.unobserve(entry.target)
      }
    }, {
      rootMargin: '0px 0px -24px 0px',
    })

    for (const target of targets) {
      target.classList.add('motion-pending')
      observer.observe(target)
    }

    return () => {
      observer.disconnect()

      for (const target of targets) {
        target.classList.remove('motion-pending')
      }
    }
  }, [])

  return null
}