import { defineConfig } from '@stone-js/core'
import { getString } from '@stone-js/env'

/**
 * Tokens are verified with the secret the environment holds.
 */
export const AuthConfiguration = defineConfig((blueprint) => {
  blueprint.set('stone.auth.secret', getString('JWT_SECRET'))
})
