// Mint a token the way an issuer would, to try the app locally.
//
//   JWT_SECRET=... node scripts/mint.mjs [subject] [scopes]
//   npm run token -- ana "tasks:read tasks:write"
//
// The app only verifies tokens, it never issues them: signing belongs to the service that knows who
// the caller is. This script stands in for that service, with the same secret, issuer and audience as
// app/configurations/AuthConfiguration.ts (a test keeps the two in step).
import { Authenticator } from '@stone-js/auth'

const secret = process.env.JWT_SECRET

if (secret === undefined || secret === '') {
  console.error('JWT_SECRET is not set. Export the secret the app verifies with, for example:\n  export JWT_SECRET=$(openssl rand -hex 32)')
  process.exit(1)
}

const [subject = 'ana', scope = 'tasks:read tasks:write'] = process.argv.slice(2)

const issuer = Authenticator.create({ secret, issuer: 'https://issuer.example', audience: 'tasks-api' })

console.log(await issuer.sign({ sub: subject, scope })) // valid for one hour
