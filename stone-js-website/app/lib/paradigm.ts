/** Whether the visitor chose the `define*` paradigm (`data-paradigm` on `<html>`). Read when something is pressed, never while rendering. */
export function imperativeChosen (): boolean {
  return typeof document !== 'undefined' && document.documentElement.getAttribute('data-paradigm') === 'imperative'
}
