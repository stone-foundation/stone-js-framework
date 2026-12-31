
import { Axios } from 'axios'
import { defineService } from '@stone-js/core'
import { IAxiosClient } from './contracts/IAxiosClient'
import { ISecurityClient } from './contracts/ISecurityClient'
import { UserChangePassword, UserLogin, UserRegister, UserToken } from '../models/User'

/**
 * Security Client Options
*/
export interface SecurityClientOptions {
  axios: Axios
  httpClient: IAxiosClient
}

/**
 * Security Client
 */
export const SecurityClient = ({ axios, httpClient: client }: SecurityClientOptions): ISecurityClient => {
  return {
    /**
     * Login a user
     *
     * @param user - The user to login
     */
    async login (user: UserLogin): Promise<UserToken> {
      return (await axios.post<UserToken>('/login', user)).data
    },

    /**
     * Logout a user
     */
    async logout (): Promise<void> {
      await client.post<UserToken>('/logout')
    },

    /**
     * Register a user
     *
     * @param user - The user to register
     */
    async register (user: UserRegister): Promise<void> {
      await axios.post('/register', user)
    },

    /**
     * Change the user password
     *
     * The API changes a password with `POST /change-password`: there is no PATCH route for it.
     *
     * @param password - The password to change
     */
    async changePassword (password: UserChangePassword): Promise<void> {
      await client.post('/change-password', password)
    }
  }
}

/**
 * Security Client blueprint.
*/
export const SecurityClientBlueprint = defineService(SecurityClient, { alias: 'securityClient' })
