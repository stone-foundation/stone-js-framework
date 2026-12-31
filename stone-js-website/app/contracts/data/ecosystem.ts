export interface EcosystemModule {
  id: string
  /** The docs page, when the module has a dedicated one. */
  href?: string
  /** When several modules share a page, the one the page is written for (the HTTP adapter of a cloud). The module prompt installs it. */
  primary?: boolean
}

export interface EcosystemTier {
  id: string
  modules: EcosystemModule[]
}
