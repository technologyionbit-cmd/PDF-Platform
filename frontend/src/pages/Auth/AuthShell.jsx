import '../../styles/auth.css';
import ToolArt from '../../components/illustrations/ToolArt';
import Icon from '../../components/common/Icon';
import { TOOL_COUNT } from '../../config/tools';

const POINTS = [
  `All ${TOOL_COUNT} PDF tools with one account`,
  'Results saved privately in My Files',
  'Processing history and notifications',
];

/** Two-panel auth layout: brand panel + form card. */
export default function AuthShell({ children, art = 'merge-pdf' }) {
  return (
    <div className="auth-page">
      <div className="container auth-grid">
        <aside className="auth-aside" aria-hidden="true">
          <div className="auth-aside-art"><ToolArt toolId={art} size={260} /></div>
          <p className="auth-aside-title">Your documents, handled.</p>
          <ul>
            {POINTS.map((p) => <li key={p}><Icon name="check" size={16} /> {p}</li>)}
          </ul>
        </aside>
        <div className="auth-card">{children}</div>
      </div>
    </div>
  );
}
