import { Link } from 'react-router-dom'

function NotFound() {
  return (
    <main className="error-page wrap">
      <p className="eyebrow">404 · PAGE NOT FOUND</p>
      <h1>We can’t find that page.</h1>
      <p>The address may have changed, or the page may no longer be available.</p>
      <Link to="/" className="btn btn-fill">Return to FixFlow</Link>
    </main>
  )
}

export default NotFound
