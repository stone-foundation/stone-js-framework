import './UnauthorizedErrorPage.css'
import { JSX } from 'react'
import { ILogger } from '@stone-js/core'
import { UnauthorizedError } from '../../errors/UnauthorizedError'
import { IErrorPage, ReactIncomingEvent, ErrorPageRenderContext, defineErrorPage } from '@stone-js/use-react'

/**
 * Unauthorized Error Handler component.
 */
export const UnauthorizedErrorPage = ({ logger }: { logger: ILogger }): IErrorPage<ReactIncomingEvent> => ({
  /**
   * Handle the error.
   *
   * The declarative twin sets the status with `@PageStatus(401)`; the function form returns it with
   * the content. Without it the page is rendered under the default status, 500.
   *
   * @param error - The error to handle.
   * @returns The response.
   */
  handle (error: UnauthorizedError): { content: { message: string }, statusCode: number } {
    logger.error(error.message, { error })
    return { content: { message: "I think you're an alien! Eh ?" }, statusCode: 401 }
  },

  /**
   * Render the component.
   *
   * @param options - The options for rendering the component.
   * @returns The rendered component.
   */
  render ({ data, statusCode }: ErrorPageRenderContext<UnauthorizedError>): JSX.Element {
    return (
      <div className='text-center'>
        <h1 className='h1'>{statusCode}</h1>
        <h2 className='h4'>Are you in the right place?</h2>
        <p className='text-muted mt-24'>{data?.message}</p>
      </div>
    )
  }
})

/**
 * Unauthorized Error Page Blueprint.
 */
export const UnauthorizedErrorPageBlueprint = defineErrorPage(UnauthorizedErrorPage, { layout: 'error', error: 'UnauthorizedError' })
