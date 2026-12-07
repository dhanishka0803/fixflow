import { Component, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

type ErrorBoundaryProps = {
  children: ReactNode
}

type ErrorBoundaryState = {
  failed: boolean
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { failed: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true }
  }

  render() {
    if (this.state.failed) {
      return (
        <main className="error-page wrap" role="alert">
          <p className="eyebrow">FIXFLOW AI</p>
          <h1>That page hit a snag.</h1>
          <p>Something went wrong while displaying this page. You can try it again or return home.</p>
          <div className="actions">
            <button type="button" className="btn btn-fill" onClick={() => window.location.reload()}>
              Reload page
            </button>
            <Link to="/" className="btn">Go to homepage</Link>
          </div>
        </main>
      )
    }

    return this.props.children
  }
}

export default ErrorBoundary
