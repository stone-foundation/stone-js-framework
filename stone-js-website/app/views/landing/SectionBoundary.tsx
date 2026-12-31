import { Component, ErrorInfo, ReactNode } from 'react'

export interface SectionBoundaryProps {
  /** Which section this guards, for the console. */
  name: string
  children: ReactNode
}

/**
 * Keeps one failing section from blanking the whole page: the section is skipped, the error is reported to the console.
 */
export class SectionBoundary extends Component<SectionBoundaryProps, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError (): { failed: boolean } {
    return { failed: true }
  }

  componentDidCatch (error: Error, info: ErrorInfo): void {
    console.error(`[landing] section "${this.props.name}" failed to render`, error, info.componentStack)
  }

  render (): ReactNode {
    return this.state.failed ? null : this.props.children
  }
}
