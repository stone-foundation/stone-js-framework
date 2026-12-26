import { JSX, ReactNode } from 'react'

export interface StarterDetailProps {
  badges: ReactNode
  title: string
  /** The longer text. */
  about: string
  /** The line under it: who made it. */
  meta: string
  command: ReactNode
  actions: ReactNode
}

/** The body of a starter's detail dialog: the card's badges, title and command around a longer text. */
export function StarterDetail ({ badges, title, about, meta, command, actions }: StarterDetailProps): JSX.Element {
  return (
    <>
      {badges}
      <h3 className='st-title'>{title}</h3>
      <p className='st-about'>{about}</p>
      <p className='st-about-meta'>{meta}</p>
      {command}
      {actions}
    </>
  )
}
