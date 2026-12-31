import { useEffect } from 'react'
import { useService } from '@stone-js/use-react'
import type { AnalyticsService } from '../services/AnalyticsService'

/**
 * Load the analytics tag once the page is in the browser.
 */
export function useAnalytics (): AnalyticsService {
  const analytics = useService<AnalyticsService>('analytics')
  useEffect(() => { analytics.load() }, [analytics])
  return analytics
}

/**
 * Record a page view whenever the path changes. The first path is the document the browser loaded, which the tag already
 * counted when it loaded, so only the navigations after it are sent.
 *
 * @param path - The current path, `''` while unknown.
 */
export function usePageViews (path: string): void {
  const analytics = useService<AnalyticsService>('analytics')
  useEffect(() => {
    if (path === '') return
    const first = (window as unknown as { __stonePv?: string }).__stonePv === undefined
    ;(window as unknown as { __stonePv?: string }).__stonePv = path
    if (!first) analytics.pageView(path)
  }, [path, analytics])
}
