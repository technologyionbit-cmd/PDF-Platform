import '../styles/dashboard.css';
import Icon from '../components/common/Icon';
import { NavLink } from '../lib/router';
import { useT } from '../i18n';

/**
 * Dashboard / admin shell: sidebar navigation (horizontal tabs on small
 * screens) next to the page content.
 */
export default function AppLayout({ label, nav, footerNav, children }) {
  const t = useT();
  return (
    <div className="app-shell container">
      <aside className="app-sidebar">
        <nav aria-label={label}>
          <p className="app-sidebar-label">{label}</p>
          <ul>
            {nav.map((item) => (
              <li key={item.to}>
                <NavLink to={item.to} end={item.end} className="app-nav-link">
                  <Icon name={item.icon} size={19} />
                  <span>{item.label}</span>
                  {item.badge ? <span className="app-nav-badge" aria-label={t('count.unread', { count: item.badge })}>{item.badge}</span> : null}
                </NavLink>
              </li>
            ))}
          </ul>
          {footerNav && (
            <ul className="app-sidebar-footer">
              {footerNav.map((item) => (
                <li key={item.to}>
                  <NavLink to={item.to} end={item.end} className="app-nav-link">
                    <Icon name={item.icon} size={19} />
                    <span>{item.label}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
          )}
        </nav>
      </aside>
      <div className="app-content">{children}</div>
    </div>
  );
}

export function PageHeader({ title, description, actions }) {
  return (
    <header className="app-page-header">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="app-page-actions">{actions}</div>}
    </header>
  );
}
