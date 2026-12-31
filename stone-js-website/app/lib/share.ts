import type { ShareNetwork } from '../contracts/data/blog'

/**
 * The share links of a page: each network's template with the page's address and title filled in, encoded.
 *
 * @param networks - The networks, with their `{url}` and `{title}` templates.
 * @param url - The absolute address of the page.
 * @param title - The page's title.
 * @returns The networks, their `href` ready to open.
 */
export function shareLinks (networks: ShareNetwork[], url: string, title: string): ShareNetwork[] {
  const fill = (template: string): string => template.replace('{url}', encodeURIComponent(url)).replace('{title}', encodeURIComponent(title))
  return networks.map((network) => ({ ...network, href: fill(network.href) }))
}
