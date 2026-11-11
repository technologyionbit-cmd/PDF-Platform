import '../../styles/cards.css';
import { Link } from '../../lib/router';
import { toolPath } from '../../config/tools';
import ToolArt from '../illustrations/ToolArt';
import Icon from '../common/Icon';

/** Clickable tool card: the whole card is one link to the tool page. */
export default function ToolCard({ tool, size = 'md', headingLevel = 3 }) {
  const H = `h${headingLevel}`;
  return (
    <Link to={toolPath(tool)} className={`tool-card tool-card-${size}`} data-tool={tool.id}>
      <span className="tool-card-art">
        <ToolArt toolId={tool.id} size={size === 'lg' ? 196 : 150} />
      </span>
      <span className="tool-card-body">
        <H className="tool-card-title">{tool.name}</H>
        <span className="tool-card-text">{tool.short}</span>
      </span>
      <span className="tool-card-go" aria-hidden="true">
        <Icon name="arrow-right" size={18} />
      </span>
    </Link>
  );
}
