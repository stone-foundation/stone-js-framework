/**
 * The colour theme. The saved choice is applied before first paint by the script in `index.html`, so there is nothing to
 * restore here: the hook only offers the toggle, and saves the choice.
 *
 * @returns A function that flips between dark and light and remembers the choice.
 */
export function useTheme (): { toggle: () => void } {
  const toggle = (): void => {
    const root = document.documentElement
    const current = root.getAttribute('data-theme') ?? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    const next = current === 'dark' ? 'light' : 'dark'
    root.setAttribute('data-theme', next)
    try { localStorage.setItem('stone-theme', next) } catch {}
  }
  return { toggle }
}
