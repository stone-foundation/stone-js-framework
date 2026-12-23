import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { ISessionService } from './contracts/ISessionService'
import { ISecurityService } from './contracts/ISecurityService'
import { BadCredentialsError } from '../errors/CredentialsError'
import { IUserRepository } from '../repositories/contracts/IUserRepository'
import { defineService, IBlueprint, isEmpty, isNotEmpty } from '@stone-js/core'
import { BadRequestError, IncomingHttpEvent, UnauthorizedError } from '@stone-js/http-core'
import { User, toUser, UserLogin, UserToken, UserRegister, UserChangePassword, UserModel, UserTokenPayload } from '../models/User'

/**
 * Tells whether a value is a non-empty string.
 *
 * @param value - The value of a request field
 * @returns `true` for a non-empty string
 */
const isFilled = (value: unknown): value is string => typeof value === 'string' && value !== ''

/**
 * Security Service Options
*/
export interface SecurityServiceOptions {
  blueprint: IBlueprint
  userRepository: IUserRepository
  sessionService: ISessionService
}

/**
 * Factory Security Service
*/
export function factorySecurityService ({ blueprint, userRepository, sessionService }: SecurityServiceOptions): ISecurityService {
  /**
   * How long a session lasts, in milliseconds.
   *
   * It is the lifetime of the token, `security.jwt.expiresIn`, which is in seconds: a token and the
   * session it names end together.
   */
  const sessionLifetime = (): number => blueprint.get<number>('security.jwt.expiresIn', 3600) * 1000

  return {
    /**
     * Login a user
     *
     * @param credentials - The user to login
     * @returns The user token
    */
    async login (event: IncomingHttpEvent, credentials: UserLogin): Promise<UserToken> {
      const user = await userRepository.findBy(credentials)

      if (isEmpty(user)) {
        throw new BadCredentialsError(`The user with email ${credentials.email} does not exist`)
      }

      if (!(await this.comparePassword(credentials.password, user.password))) {
        throw new BadCredentialsError('Invalid user password')
      }

      return {
        tokenType: 'bearer',
        expiresIn: blueprint.get<number>('security.jwt.expiresIn', 3600),
        accessToken: await this.generateToken(user, event.ip, event.userAgent)
      }
    },

    /**
     * Refresh a token
     *
     * @param token - The token to refresh
    */
    async refresh (token: string): Promise<UserToken> {
      const payload = this.verifyToken(token)
      const user = await userRepository.findById(payload.user.id)

      if (isEmpty(user)) {
        throw new UnauthorizedError('User not found')
      }

      return {
        tokenType: 'bearer',
        expiresIn: blueprint.get<number>('security.jwt.expiresIn', 3600),
        accessToken: await this.generateToken(user, payload.session.ip, payload.session.userAgent ?? undefined)
      }
    },

    /**
     * Logout a user
     *
     * @param token - The token to logout
    */
    async logout (token: string): Promise<void> {
      const payload = this.verifyToken(token)
      await sessionService.close(payload.session)
    },

    /**
     * Authenticate a user
     *
     * The token alone is not enough: it is signed and stays valid until it expires, so the session it
     * names is read again. A session that a logout or a password change closed, or whose expiry has
     * passed, refuses the token.
     *
     * @param token - The token to authenticate
     * @returns The authenticated user, without its password hash
    */
    async authenticate (token: string, ip: string, userAgent?: string): Promise<User> {
      const payload = this.verifyToken(token)
      const user = await userRepository.findById(payload.user.id)
      const session = await sessionService.getById(payload.session.id)

      if (isEmpty(session) || isNotEmpty(session.closedAt)) {
        throw new UnauthorizedError('Session closed')
      } else if (session.expiresAt <= Date.now()) {
        throw new UnauthorizedError('Session expired')
      } else if (payload.session.ip !== ip) {
        throw new UnauthorizedError('Invalid IP address')
      } else if (payload.session.userAgent !== userAgent) {
        throw new UnauthorizedError('Invalid user agent')
      } else if (isEmpty(user)) {
        throw new UnauthorizedError('User not found')
      }

      await sessionService.updateLastActivity(payload.session)

      return toUser(user)
    },

    /**
     * Hashes a password before storing it in the database.
     *
     * @param password - The plaintext password.
     * @returns The hashed password.
     */
    async hashPassword (password: string): Promise<string> {
      return await bcrypt.hash(password, blueprint.get<number>('security.bcrypt.saltRounds', 10))
    },

    /**
     * Compares a plaintext password with a hashed password.
     *
     * @param password - The plaintext password.
     * @param hashedPassword - The stored hashed password.
     * @returns `true` if the password matches, otherwise `false`.
     */
    async comparePassword (password: string, hashedPassword?: string | null): Promise<boolean> {
      if (typeof password !== 'string') return false
      return await bcrypt.compare(password, hashedPassword ?? '')
    },

    /**
     * Generates a JWT token for a user.
     *
     * @param user - The user information to include in the token.
     * @returns The generated JWT token.
     */
    async generateToken (user: UserModel, ip: string, userAgent?: string): Promise<string> {
      let session = await sessionService.getLatest(user)

      if (
        isEmpty(session) ||
        session?.ip !== ip ||
        isNotEmpty(session.closedAt) ||
        session.expiresAt <= Date.now() ||
        session?.userAgent !== userAgent
      ) {
        session = await sessionService.createForUser(user, ip, sessionLifetime(), userAgent)
      } else {
        session = await sessionService.extend(session, sessionLifetime())
      }

      return jwt.sign(
        {
          user: {
            ...user,
            password: undefined
          },
          session
        },
        blueprint.get<string>('security.secret', 'secret'),
        blueprint.get<jwt.SignOptions>('security.jwt')
      )
    },

    /**
     * Verifies a JWT token and returns the decoded payload.
     *
     * @param token - The JWT token to verify.
     * @returns The decoded user payload or null if invalid.
     */
    verifyToken (token: string): UserTokenPayload {
      try {
        return jwt.verify(
          token,
          blueprint.get<string>('security.secret', 'secret')
        ) as UserTokenPayload
      } catch (error: any) {
        throw new UnauthorizedError('Invalid token', { cause: error })
      }
    },

    /**
     * Register a user
     *
     * The route is public, so it takes three fields and nothing else: a name, an email and a password,
     * each a non-empty string. The id, the avatar and the dates are never taken from the request.
     *
     * @param payload - The user to register
     * @throws BadRequestError if a field is missing or is not a non-empty string, or the email is taken
    */
    async register (payload: UserRegister): Promise<void> {
      const { name, email, password }: Partial<UserRegister> = payload ?? {}

      if (!isFilled(name) || !isFilled(email) || !isFilled(password)) {
        throw new BadRequestError('A name, an email and a password are required')
      }

      const user = await userRepository.findBy({ email })

      if (isNotEmpty(user)) {
        throw new BadRequestError(`The user with email ${email} already exists`)
      }

      await userRepository.create({
        name,
        email,
        password: await this.hashPassword(password),
        updatedAt: Date.now(),
        createdAt: Date.now()
      })
    },

    /**
     * Change the user password
     *
     * The current password must be right, and the new one is hashed before it is stored, exactly as
     * `register` does: the database never holds a password as it was typed. Every other open session
     * of the user is closed, so that whoever held the old password is signed out; the session that
     * made the change stays open and the caller stays signed in.
     *
     * @param actor - The signed-in user who changes their password
     * @param payload - The current password and the new one
     * @param token - The token of the request: its session is the one that stays open
    */
    async changePassword (actor: User | undefined, payload: UserChangePassword | undefined, token: string): Promise<void> {
      if (isEmpty(actor)) {
        throw new UnauthorizedError('User not found')
      }

      const { session } = this.verifyToken(token)

      const user = await userRepository.findById(actor.id)

      if (isEmpty(user) || isEmpty(payload) || !(await this.comparePassword(payload.password, user.password))) {
        throw new UnauthorizedError('Invalid user password')
      }

      if (typeof payload.newPassword !== 'string' || payload.newPassword === '') {
        throw new BadRequestError('The new password is required')
      }

      await userRepository.update(user.id, {
        password: await this.hashPassword(payload.newPassword),
        updatedAt: Date.now()
      })
      await sessionService.closeOthers(session)
    }
  }
}

/**
 * Security Service
 *
 * The alias is required to get benefits of desctructuring Dependency Injection.
 * And because the front-end class will be minified, we need to use alias to keep the class name.
 */
export const SecurityService = defineService(factorySecurityService, { isFactory: true, singleton: true, alias: 'securityService' })
