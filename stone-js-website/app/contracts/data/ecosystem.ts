export interface EcosystemModule {
  id: string
  /** The docs page, when the module has a dedicated one. */
  href?: string
}

export interface EcosystemTier {
  id: string
  modules: EcosystemModule[]
}
