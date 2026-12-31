import { Service, IBlueprint } from '@stone-js/core'

/** What Google's tag adds to `window`. */
interface Gtag { dataLayer?: unknown[], gtag?: (...args: unknown[]) => void }

/**
 * Page-view analytics (Google tag). Browser only: every method does nothing on the server, so a view can call it from an
 * effect without a guard. The service keeps no state of its own: whether the tag is loaded is read from `window`.
 */
@Service({ alias: 'analytics' })
export class AnalyticsService {
  private readonly measurementId: string

  constructor ({ blueprint }: { blueprint: IBlueprint }) {
    this.measurementId = blueprint.get<string>('app.analytics.ga', '')
  }

  /** Load the tag, once per document. */
  load (): void {
    if (typeof window === 'undefined' || this.measurementId === '') return
    const w = window as unknown as Gtag
    if (w.gtag !== undefined) return
    const script = document.createElement('script')
    script.async = true
    script.src = `https://www.googletagmanager.com/gtag/js?id=${this.measurementId}`
    document.head.appendChild(script)
    w.dataLayer = w.dataLayer ?? []
    // The tag reads the `arguments` object itself from the data layer: pushing an array of the arguments would not be understood.
    // eslint-disable-next-line prefer-rest-params
    w.gtag = function gtag () { (w.dataLayer as unknown[]).push(arguments) }
    w.gtag('js', new Date())
    w.gtag('config', this.measurementId)
  }

  /** Record a page view for a navigation inside the single-page app. */
  pageView (path: string): void {
    if (typeof window === 'undefined') return
    const w = window as unknown as Gtag
    w.gtag?.('event', 'page_view', { page_path: path, page_location: window.location.href })
  }
}
