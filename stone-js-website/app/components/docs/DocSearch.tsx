import { JSX, useEffect, useRef } from 'react'

export interface DocSearchSettings {
  appId: string
  apiKey: string
  indexName: string
}

/** Loads the vendored DocSearch stylesheet once (kept out of the JS bundle so the SSR build never sees a CSS import). */
function ensureStyles (): void {
  if (document.getElementById('docsearch-css') !== null) return
  const link = document.createElement('link')
  link.id = 'docsearch-css'
  link.rel = 'stylesheet'
  link.href = '/vendor/docsearch.css'
  document.head.appendChild(link)
}

/**
 * Docs search, powered by Algolia DocSearch. The runtime and its stylesheet load in the browser only (dynamic import),
 * so server-side rendering stays untouched; DocSearch injects its own button and the Cmd/Ctrl+K modal into the host.
 * Same-origin results navigate without a reload.
 */
export function DocSearch ({ settings, placeholder }: { settings: DocSearchSettings, placeholder: string }): JSX.Element {
  const host = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let active = true
    ensureStyles()
    void import('@docsearch/js').then((mod) => {
      if (!active || host.current === null) return
      mod.default({
        container: host.current,
        appId: settings.appId,
        apiKey: settings.apiKey,
        indexName: settings.indexName,
        placeholder,
        navigator: {
          navigate ({ itemUrl }) {
            try {
              const url = new URL(itemUrl, window.location.origin)
              if (url.origin === window.location.origin) {
                window.history.pushState(null, '', url.pathname + url.hash)
                window.dispatchEvent(new PopStateEvent('popstate'))
                return
              }
            } catch {}
            window.location.assign(itemUrl)
          }
        }
      })
    })
    return () => { active = false }
  }, [])

  return <div ref={host} className='docsearch-host' />
}
