import { RefObject, useEffect, useLayoutEffect } from 'react'

/**
 * Scroll-driven reveal for the landing page.
 *
 * One pass at mount finds what should be revealed (headings, text, cards, strata rows, the vein, the joints between sections)
 * and tags each with `data-rv`. One IntersectionObserver reveals them as they enter the viewport; elements entering together
 * are staggered, so a row of cards cascades while a lone paragraph simply rises. Once revealed an element is released
 * (the attribute goes away), so hover states and any transition of its own work as usual afterwards.
 *
 * Nothing is hidden before the script runs, and nothing at all under `prefers-reduced-motion: reduce`: the page
 * is complete without JavaScript. The hero has its own entrance, in CSS.
 */

type Kind = 'rise' | 'title' | 'card' | 'row' | 'vein' | 'joint'

const STAGGER_MS = 85
const STAGGER_MAX = 6
const RELEASE_MS: Record<Kind, number> = { rise: 1400, title: 1500, card: 1600, row: 1700, vein: 3200, joint: 1500 }

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

/** A wrapper whose children are the real units: a flex or grid row with no look of its own. */
function isLayoutRow (el: HTMLElement): boolean {
  const cs = getComputedStyle(el)
  if (cs.display !== 'flex' && cs.display !== 'grid') return false
  if (el.children.length < 2) return false
  const hasLook = cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || cs.backgroundImage !== 'none' || parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderLeftWidth) > 0
  return !hasLook
}

function kindOf (el: HTMLElement): Kind {
  if (el.matches('h1, h2, .h2b')) return 'title'
  const cs = getComputedStyle(el)
  const hasLook = cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || cs.backgroundImage !== 'none' || parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderLeftWidth) > 0
  return hasLook ? 'card' : 'rise'
}

function collect (root: HTMLElement): Array<{ el: HTMLElement, observe: HTMLElement, kind: Kind }> {
  const found: Array<{ el: HTMLElement, observe: HTMLElement, kind: Kind }> = []
  const seen = new Set<HTMLElement>()
  const add = (el: HTMLElement, kind: Kind, observe: HTMLElement = el): void => {
    if (seen.has(el)) return
    seen.add(el)
    found.push({ el, observe, kind })
  }

  const walk = (el: HTMLElement, depth: number): void => {
    for (const child of Array.from(el.children) as HTMLElement[]) {
      if (child.getAttribute('aria-hidden') === 'true' || getComputedStyle(child).position === 'absolute') continue
      if (child.matches('script, style')) continue
      // a stratum of the geological record is one band: it is wiped in, top to bottom
      if (child.querySelector(':scope > .era-row') !== null) { add(child, 'row'); continue }
      // the block that holds the strata, and a heading group (eyebrow, title, lead): their parts are the units
      if (child.querySelector(':scope > div > .era-row') !== null) { walk(child, depth + 1); continue }
      if (depth < 3 && Array.from(child.children).some((c) => c.matches('h1, h2, h3, .h2b, .eb, .lead'))) { walk(child, depth + 1); continue }
      if (depth < 3 && isLayoutRow(child)) { walk(child, depth + 1); continue }
      add(child, kindOf(child))
    }
  }

  root.querySelectorAll<HTMLElement>(':scope > section.sec').forEach((section, i) => {
    if (i === 0) return // the hero enters on its own, in CSS
    for (const wrapper of Array.from(section.children) as HTMLElement[]) {
      if (wrapper.getAttribute('aria-hidden') === 'true' || getComputedStyle(wrapper).position === 'absolute') continue
      if (wrapper.matches('div, article')) walk(wrapper, 0)
    }
  })

  root.querySelectorAll<HTMLElement>('svg.lp-vein').forEach((svg) => add(svg, 'vein'))
  root.querySelectorAll<HTMLElement>('.jt .jv').forEach((jv) => add(jv, 'vein'))
  root.querySelectorAll<HTMLElement>(':scope > .jt').forEach((jt) => {
    const sheet = jt.firstElementChild as HTMLElement | null
    if (sheet !== null) add(jt, 'joint', sheet)
  })
  return found
}

/** Reveals the content of a long page as it scrolls into view (the landing page). */
export function useReveal (root: RefObject<HTMLElement | null>): void {
  useIsoLayoutEffect(() => {
    const host = root.current
    if (host === null) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || typeof IntersectionObserver === 'undefined') return

    const items = collect(host)
    const byObserved = new Map<Element, { el: HTMLElement, kind: Kind }>()
    for (const item of items) {
      item.el.setAttribute('data-rv', item.kind)
      byObserved.set(item.observe, { el: item.el, kind: item.kind })
    }
    host.classList.add('rv-on')

    const timers: number[] = []
    const revealed = new Set<Element>()
    const reveal = (target: Element, index: number): void => {
      const item = byObserved.get(target)
      if (item === undefined || revealed.has(target)) return
      revealed.add(target)
      io.unobserve(target)
      const delay = Math.min(index, STAGGER_MAX) * STAGGER_MS
      item.el.style.setProperty('--rv-d', `${delay}ms`)
      // two frames: the hidden state must be painted once, or the transition has nothing to start from
      requestAnimationFrame(() => requestAnimationFrame(() => item.el.classList.add('rv-in')))
      timers.push(window.setTimeout(() => {
        item.el.removeAttribute('data-rv')
        item.el.classList.remove('rv-in')
        item.el.style.removeProperty('--rv-d')
      }, RELEASE_MS[item.kind] + delay + 200))
    }
    const io = new IntersectionObserver((entries) => {
      entries
        .filter((e) => e.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left)
        .forEach((entry, index) => reveal(entry.target, index))
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0 })
    byObserved.forEach((_, target) => io.observe(target))

    // The observer line sits a little above the bottom of the viewport. At the very end of the page nothing can scroll
    // past it any more, so whatever is still hidden in view is revealed there.
    const onScroll = (): void => {
      if (window.innerHeight + window.scrollY < document.documentElement.scrollHeight - 4) return
      let index = 0
      byObserved.forEach((_, target) => {
        const r = target.getBoundingClientRect()
        if (r.top < window.innerHeight && r.bottom > 0) reveal(target, index++)
      })
    }
    window.addEventListener('scroll', onScroll, { passive: true })

    return () => {
      window.removeEventListener('scroll', onScroll)
      io.disconnect()
      timers.forEach((t) => window.clearTimeout(t))
      host.classList.remove('rv-on')
      host.querySelectorAll('[data-rv]').forEach((el) => { el.removeAttribute('data-rv'); el.classList.remove('rv-in') })
    }
  }, [root])
}
