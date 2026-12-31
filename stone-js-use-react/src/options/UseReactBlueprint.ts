declare module '@stone-js/use-react-core' {
  /**
   * The options only the web renderer reads, declared by the package that reads them: the native
   * renderer has no document to transition or scroll, so `@stone-js/use-react-core` does not claim them.
   */
  interface UseReactConfig {
    /**
     * Whether a client navigation is wrapped in a View Transition when the browser supports it
     * (default `true`). The first render, hydration, SSR and unsupported browsers are unaffected.
     */
    viewTransitions?: boolean

    /**
     * Whether the router takes over scroll restoration (default `true`): back and forward restore the
     * remembered position, a new navigation scrolls to its hash target or to the top.
     */
    scrollRestoration?: boolean
  }
}

// This file only augments `UseReactConfig`: the empty export keeps it a module, and so keeps the
// `declare module` above an augmentation rather than a replacement of the declaration it extends.
export {}
