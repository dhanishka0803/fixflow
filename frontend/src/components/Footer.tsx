import { Link } from 'react-router-dom'

function Footer() {
  return (
    <footer className="site-footer" id="about">
      <div className="wrap">
        <div className="footer-grid">
          <div className="footer-brand">
            <Link className="footer-logo" to="/">FIXFLOW <i>ai</i></Link>
            <p>
              A local service platform for appliance repairs. Find a technician, chat directly
              and keep your service record.
            </p>
          </div>
          <div>
            <h4>Customers</h4>
            <Link to="/register">Find a technician</Link>
            <a href="#services">Appliances</a>
            <a href="#how">How it works</a>
          </div>
          <div>
            <h4>Technicians</h4>
            <Link to="/register-technician">Join FixFlow</Link>
            <Link to="/login">Sign in</Link>
          </div>
          <div>
            <h4>Support</h4>
            <a href="#about">About FixFlow</a>
            <a href="#how">How it works</a>
            <a href="#services">Appliances</a>
          </div>
        </div>
        <div className="legal">© 2026 FixFlow AI. Student project prototype.</div>
      </div>
    </footer>
  )
}

export default Footer
