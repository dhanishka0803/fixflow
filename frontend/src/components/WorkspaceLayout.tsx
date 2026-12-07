import { Link, NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../contexts/useAuth'
import NotificationBell from './NotificationBell'

type WorkspaceLayoutProps = {
  kind: 'customer' | 'technician'
}

function WorkspaceLayout({ kind }: WorkspaceLayoutProps) {
  const { user, signOut } = useAuth()

  const links =
    kind === 'customer'
      ? [
          { label: 'Dashboard', to: '/customer' },
          { label: 'New request', to: '/customer/request' },
        ]
      : [
          { label: 'Work requests', to: '/technician' },
        ]

  return (
    <div className="workspace">
      <header className="workspace-header">
        <div className="workspace-nav wrap">
          <Link className="logo" to="/">
            FIXFLOW <i>ai</i>
          </Link>
          <nav aria-label={`${kind} navigation`}>
            {links.map((link) => (
              <NavLink key={link.to} to={link.to} end>
                {link.label}
              </NavLink>
            ))}
          </nav>
          <div className="workspace-account">
            <NotificationBell />
            <span>{user?.name}</span>
            <button type="button" className="text-button" onClick={signOut}>
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="workspace-main wrap">
        <Outlet />
      </main>
      <footer className="workspace-footer">
        <div className="wrap">FIXFLOW AI · Multi-appliance repair marketplace.</div>
      </footer>
    </div>
  )
}

export default WorkspaceLayout
