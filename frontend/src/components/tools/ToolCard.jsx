import '../../styles/cards.css';
import { Link } from '../../lib/router';
import { toolPath } from '../../config/tools';
import ToolArt from '../illustrations/ToolArt';
import Icon from '../common/Icon';
import { useT } from '../../i18n';
import { toolText } from '../../i18n/tools';
import { engineState, useCapabilities } from '../../services/capabilities';

/** Clickable tool card: the whole card is one link to the tool page. */
export default function ToolCard({ tool, size = 'md', headingLevel = 3 }) {
  const t = useT();
  const H = `h${headingLevel}`;
  // Tools whose external engine is not set up on this server are marked, never hidden.
  const needsSetup = engineState(useCapabilities(), tool) === 'missing';
  return (
    <Link to={toolPath(tool)} className={`tool-card tool-card-${size}`} data-tool={tool.id}>
      <span className="tool-card-art">
        <ToolArt toolId={tool.id} size={size === 'lg' ? 196 : 150} />
      </span>
      <span className="tool-card-body">
        <H className="tool-card-title">{toolText(t, tool, 'name')}</H>
        {needsSetup && <span className="badge badge-warning badge-xs tool-card-badge" data-testid="setup-badge">{t('tool.setup.badge')}</span>}
        <span className="tool-card-text">{toolText(t, tool, 'short')}</span>
      </span>
      <span className="tool-card-go" aria-hidden="true">
        <Icon name="arrow-right" size={18} />
      </span>
    </Link>
  );
}
