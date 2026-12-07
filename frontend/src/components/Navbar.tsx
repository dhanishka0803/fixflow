import { useState } from 'react'
import { Menu, X } from 'lucide-react'
import ActionLink from './ActionLink'

const links = [
  { label: 'Home', href: '#top' },
  { label: 'How it works', href: '#how' },
  { label: 'Services', href: '#services' },
  { label: 'For technicians', href: '#technicians' },
  { label: 'About', href: '#about' },
]

function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false)

  const closeMenu = () => setMenuOpen(false)

  return (
    <header className="site-header">
      <div className="wrap">
        <nav className="nav-bar" aria-label="Main navigation">
          <a className="logo" href="#top" onClick={closeMenu}>
            FIXFLOW <i>ai</i>
          </a>
          <div className="nav-links">
            {links.map((link) => (
              <a key={link.label} href={link.href}>
                {link.label}
              </a>
            ))}
          </div>
          <div className="actions">
            <ActionLink href="/login">Sign in</ActionLink>
            <ActionLink href="/register" filled>
              Get started
            </ActionLink>
            <button
              className="menu-toggle"
              type="button"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              aria-controls="mobile-navigation"
              onClick={() => setMenuOpen((open) => !open)}
            >
              {menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
            </button>
          </div>
        </nav>
        {menuOpen && (
          <nav
            className="mobile-menu"
            id="mobile-navigation"
            aria-label="Mobile navigation"
          >
            {links.map((link) => (
              <a key={link.label} href={link.href} onClick={closeMenu}>
                {link.label}
              </a>
            ))}
            <ActionLink href="/login" onClick={closeMenu}>
              Sign in
            </ActionLink>
          </nav>
        )}
      </div>
    </header>
  )
}

export default Navbar
