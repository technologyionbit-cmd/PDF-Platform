import BrandLogo from '../BrandLogo';
import { Link } from '../../lib/router';
import { CATEGORIES, toolPath, toolsInCategory } from '../../config/tools';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';

export default function Footer() {
  const { user } = useAuth();
  const { resolved } = useTheme();
  const year = new Date().getFullYear();
  const columns = CATEGORIES.filter((c) => ['organize', 'optimize', 'convert-from', 'security'].includes(c.id));
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid">
          <div className="footer-brand">
            <BrandLogo height={28} theme={resolved} />
            <p>Online PDF tools for people who get a lot done with documents.</p>
          </div>
          {columns.map((c) => (
            <nav key={c.id} className="footer-col" aria-label={c.name}>
              <h2>{c.name}</h2>
              <ul>
                {toolsInCategory(c.id).slice(0, 5).map((t) => (
                  <li key={t.id}><Link to={toolPath(t)}>{t.name}</Link></li>
                ))}
              </ul>
            </nav>
          ))}
          <nav className="footer-col" aria-label="Fileaholic">
            <h2>Fileaholic</h2>
            <ul>
              <li><Link to="/tools">All tools</Link></li>
              <li><Link to="/#how-it-works">How it works</Link></li>
              <li><Link to="/#privacy">Privacy &amp; security</Link></li>
              <li><Link to="/#faq">FAQ</Link></li>
              {user ? <li><Link to="/dashboard">Dashboard</Link></li> : <li><Link to="/login">Log in</Link></li>}
            </ul>
          </nav>
        </div>
        <div className="footer-bottom">
          <p>© {year} Fileaholic. All rights reserved.</p>
        </div>
      </div>
    </footer>
  );
}
