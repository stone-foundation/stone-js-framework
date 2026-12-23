import { User, UserProfile } from '../../models/User'

/**
 * User Service contract
 */
export interface IUserService {
  /**
   * List users.
   *
   * @param limit - The limit of users to list.
   * @returns A list of users, without their password hash.
   */
  list: (limit?: number) => Promise<User[]>

  /**
   * Find a user by conditions.
   *
   * @param conditions - The conditions to find the user (e.g., by ID).
   * @returns The found user, without its password hash.
   * @throws NotFoundError if user is not found.
   */
  findBy: (conditions: Record<string, any>) => Promise<User>

  /**
   * Find a user by email or other unique field.
   *
   * @param conditions - The conditions (typically email).
   * @returns The user, without its password hash, or `undefined` if not found.
   */
  findByEmail: (conditions: Record<string, any>) => Promise<User | undefined>

  /**
   * Create a new user. Only the profile is taken from the payload, never a password.
   *
   * @param payload - The user data to create.
   * @returns The ID of the created user.
   * @throws BadRequestError if the name or the email is missing.
   */
  create: (payload: UserProfile) => Promise<bigint | undefined>

  /**
   * Update a user. Only the user themself may, and only the profile.
   *
   * @param actor - The signed-in user who asks.
   * @param id - The user ID.
   * @param payload - The profile fields to update.
   * @returns The updated user, without its password hash.
   * @throws ForbiddenError if the actor is not that user.
   * @throws NotFoundError if the user is not found.
   */
  update: (actor: User | undefined, id: number, payload: UserProfile) => Promise<User>

  /**
   * Delete a user. Only the user themself may.
   *
   * @param actor - The signed-in user who asks.
   * @param id - The user ID.
   * @throws ForbiddenError if the actor is not that user.
   * @throws NotFoundError if the user is not found.
   */
  delete: (actor: User | undefined, id: number) => Promise<void>
}
