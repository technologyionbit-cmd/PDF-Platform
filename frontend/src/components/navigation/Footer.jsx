import BrandLogo from '../BrandLogo';
import { Link } from '../../lib/router';
import { CATEGORIES, toolPath, toolsInCategory } from '../../config/tools';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useT } from '../../i18n';
import { categoryText, toolText } from '../../i18n/tools';

export default function Footer() {
  const t = useT();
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
            <p>{t('footer.tagline')}</p>
          </div>
          {columns.map((c) => (
            <nav key={c.id} className="footer-col" aria-label={categoryText(t, c.id)}>
              <h2>{categoryText(t, c.id)}</h2>
              <ul>
                {toolsInCategory(c.id).slice(0, 5).map((tool) => (
                  <li key={tool.id}><Link to={toolPath(tool)}>{toolText(t, tool)}</Link></li>
                ))}
              </ul>
            </nav>
          ))}
          <nav className="footer-col" aria-label="Fileaholic">
            <h2>Fileaholic</h2>
            <ul>
              <li><Link to="/tools">{t('footer.allTools')}</Link></li>
              <li><Link to="/#how-it-works">{t('footer.howItWorks')}</Link></li>
              <li><Link to="/#privacy">{t('footer.privacy')}</Link></li>
              <li><Link to="/#faq">{t('footer.faq')}</Link></li>
              {user ? <li><Link to="/dashboard">{t('nav.dashboard')}</Link></li> : <li><Link to="/login">{t('nav.login')}</Link></li>}
            </ul>
          </nav>
        </div>
        <div className="footer-bottom">
          <p>{t('footer.copyright', { year })}</p>
        </div>
      </div>
    </footer>
  );
}
