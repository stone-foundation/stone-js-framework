export interface SiteSettings {
  name: string
  url: string
  social: { github: string, discord: string, manifesto: string }
  ogImage: { path: string, width: number, height: number }
}
