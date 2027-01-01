import { JSX, ReactNode, Ref } from 'react'

export interface DialogProps {
  /** The accessible name of the dialog. */
  label: string
  /** The accessible name of the close button. */
  closeLabel: string
  onClose: () => void
  /** The dialog element, for the keyboard behaviour a hook adds (`useDialog`). */
  dialogRef?: Ref<HTMLDivElement>
  children: ReactNode
}

/** A modal dialog over a dimmed backdrop. A click on the backdrop, or on the close button, asks to close it. */
export function Dialog ({ label, closeLabel, onClose, dialogRef, children }: DialogProps): JSX.Element {
  return (
    <div className='st-modal-scrim' onClick={onClose}>
      <div ref={dialogRef} className='st-modal' role='dialog' aria-modal='true' aria-label={label} onClick={(e) => e.stopPropagation()}>
        <button className='st-modal-close' onClick={onClose} aria-label={closeLabel}>×</button>
        {children}
      </div>
    </div>
  )
}
