import '../../styles/auth.css';
import ToolArt from '../../components/illustrations/ToolArt';
import Icon from '../../components/common/Icon';
import { TOOL_COUNT } from '../../config/tools';
import { useT } from '../../i18n';

/** Two-panel auth layout: brand panel + form card. */
export default function AuthShell({ children, art = 'merge-pdf' }) {
  const t = useT();
  const points = [t('auth.point.tools', { count: TOOL_COUNT }), t('auth.point.files'), t('auth.point.history')];
  return (
    <div className="auth-page">
      <div className="container auth-grid">
        <aside className="auth-aside" aria-hidden="true">
          <div className="auth-aside-art"><ToolArt toolId={art} size={260} /></div>
          <p className="auth-aside-title">{t('auth.asideTitle')}</p>
          <ul>
            {points.map((p) => <li key={p}><Icon name="check" size={16} /> {p}</li>)}
          </ul>
        </aside>
        <div className="auth-card">{children}</div>
      </div>
    </div>
  );
}
