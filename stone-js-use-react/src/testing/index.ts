/**
 * `@stone-js/use-react/testing`: mount a view under the real Stone context.
 *
 * A separate entry on purpose: it needs `@stone-js/testing` and Testing Library, which an
 * application bundle has no business carrying. Import it from tests only.
 */
export * from './renderPage'
