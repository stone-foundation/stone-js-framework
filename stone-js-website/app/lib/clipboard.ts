/**
 * Put a text on the clipboard. Called only from a click, never while rendering, so the server and the first browser render agree.
 *
 * @returns Whether the text was copied. `false` when the browser refused, so the caller can tell the visitor to copy by hand.
 */
export async function copyText (text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText !== undefined) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch { /* the permission was refused: try the selection route below */ }
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.opacity = '0'
  document.body.appendChild(area)
  area.select()
  try {
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    document.body.removeChild(area)
  }
}
