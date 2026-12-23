import jwt from 'jsonwebtoken'
import { Session } from './Session'

/**
 * User Interface
*/
export interface UserModel {
  id: number
  name: string
  email: string
  avatar?: string | null
  password?: string | null
  createdAt: number
  updatedAt: number
}

/**
 * User Interface
 *
 * What a route may show of a user: a stored user without its password hash.
*/
export interface User extends Omit<UserModel, 'password'> {}

/**
 * Drops the password hash from a stored user.
 *
 * The services that hand a user to a route call it, so a route cannot show a hash by forgetting to
 * delete it. Only the security service reads the stored hash, to compare it.
 *
 * @param user - The stored user
 * @returns The same user without its password
 */
export const toUser = ({ password, ...user }: UserModel): User => user

/**
 * User Profile Interface
 *
 * The only fields of a user that a request may set. The id, the creation date and the password are
 * never taken from a request: a password is set by `register` and `change-password`, which hash it.
*/
export interface UserProfile {
  name?: string
  email?: string
  avatar?: string | null
}

/**
 * User Response Interface
 * Represents a user response resource.
*/
export interface UserResponse extends User {}

/**
 * User Request Interface
 * Represents a user request resource.
*/
export interface UserRequest {
  name: string
  email: string
}

/**
 * User Login Interface
*/
export interface UserLogin {
  email: string
  password: string
}

/**
 * User Register Interface
*/
export interface UserRegister {
  name: string
  email: string
  password: string
}

/**
 * User Change Password Interface
*/
export interface UserChangePassword {
  password: string
  newPassword: string
}

/**
 * User Token Interface
*/
export interface UserToken {
  expiresIn: number
  tokenType: string
  accessToken: string
}

/**
 * User Token Payload Interface
*/
export interface UserTokenPayload extends jwt.JwtPayload {
  user: User
  session: Session
}
