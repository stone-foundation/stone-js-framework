import { UserEvent } from '../events/UserEvent'
import { assertOwner } from '../security/ownership'
import { User, UserModel, UserProfile, toUser } from '../models/User'
import { BadRequestError, NotFoundError } from '@stone-js/http-core'
import { UserRepository } from '../repositories/UserRepository'
import { EventEmitter, IContainer, isNotEmpty, Service } from '@stone-js/core'

/**
 * User Service Options
*/
export interface UserServiceOptions {
  eventEmitter: EventEmitter
  userRepository: UserRepository
}

/**
 * User Service
 *
 * @Service() decorator is used to define a new service
 * @Service() is an alias of @Stone() decorator.
 * The alias is required to get benefits of desctructuring Dependency Injection.
 * And because the front-end class will be minified, we need to use alias to keep the class name.
*/
@Service({ alias: 'userService' })
export class UserService {
  private readonly eventEmitter: EventEmitter
  private readonly userRepository: UserRepository

  /**
   * Resolve route binding
   *
   * @param key - The key of the binding
   * @param value - The value of the binding
   * @param container - The container
   */
  static async resolveRouteBinding (key: string, value: any, container: IContainer): Promise<User | undefined> {
    const userService = container.resolve<UserService>('userService')
    return await userService.findBy({ [key]: value })
  }

  /**
   * Create a new User Service
  */
  constructor ({ userRepository, eventEmitter }: UserServiceOptions) {
    this.eventEmitter = eventEmitter
    this.userRepository = userRepository
  }

  /**
   * List users
   *
   * @param limit - The limit of users to list
   */
  async list (limit: number = 10): Promise<User[]> {
    return (await this.userRepository.list(limit)).map(toUser)
  }

  /**
   * Find a user
   *
   * @param conditions - The conditions to find the user
   * @returns The found user, without its password hash
   */
  async findBy (conditions: Record<string, any>): Promise<User> {
    const user = await this.userRepository.findById(conditions.id)
    if (isNotEmpty<UserModel>(user)) return toUser(user)
    throw new NotFoundError(`User with ID ${String(conditions.id)} not found`)
  }

  /**
   * Find a user
   *
   * @param conditions - The conditions to find the user
   * @returns The found user, without its password hash
   */
  async findByEmail (conditions: Record<string, any>): Promise<User | undefined> {
    const user = await this.userRepository.findBy(conditions)
    return isNotEmpty<UserModel>(user) ? toUser(user) : undefined
  }

  /**
   * Create a user
   *
   * Only the profile is taken from the payload. A user created here has no password and cannot sign
   * in: a credential is set by `register` or `change-password`, which hash it.
   *
   * @param payload - The user data to create
   */
  async create (payload: UserProfile): Promise<bigint | undefined> {
    if (typeof payload.name !== 'string' || typeof payload.email !== 'string') {
      throw new BadRequestError('A user needs a name and an email')
    }

    const profile = { name: payload.name, email: payload.email, avatar: payload.avatar }
    await this.eventEmitter.emit(new UserEvent(profile))
    return await this.userRepository.create({ ...profile, createdAt: Date.now(), updatedAt: Date.now() })
  }

  /**
   * Update a user
   *
   * Only the user themself may change their profile, and only the profile: the id, the password and
   * the dates are never taken from the payload.
   *
   * @param actor - The signed-in user who asks
   * @param id - The id of the user to update
   * @param payload - The profile fields to update
   * @returns The updated user, without its password hash
   */
  async update (actor: User | undefined, id: number, payload: UserProfile): Promise<User> {
    assertOwner(actor, id, 'account')

    const changes: Partial<UserModel> = { updatedAt: Date.now() }
    if (typeof payload.name === 'string') changes.name = payload.name
    if (typeof payload.email === 'string') changes.email = payload.email
    if (typeof payload.avatar === 'string') changes.avatar = payload.avatar

    const user = await this.userRepository.update(id, changes)
    if (isNotEmpty<UserModel>(user)) return toUser(user)
    throw new NotFoundError(`User with ID ${id} not found`)
  }

  /**
   * Delete a user
   *
   * Only the user themself may delete their account.
   *
   * @param actor - The signed-in user who asks
   * @param id - The id of the user to delete
   */
  async delete (actor: User | undefined, id: number): Promise<void> {
    assertOwner(actor, id, 'account')

    if (!(await this.userRepository.delete(id))) {
      throw new NotFoundError(`User with ID ${id} not found`)
    }
  }
}
