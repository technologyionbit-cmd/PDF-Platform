/* Small spot illustrations for empty states, errors and the 404 page. */
import { Marker, Sheet } from './primitives';

const SPOTS = {
  files: () => (
    <>
      <Sheet x={46} y={14} w={34} h={44} fold="mint" />
      <path className="a-soft a-edge" d="M24 40a5 5 0 015-5h22l6 7h40a5 5 0 015 5v32a5 5 0 01-5 5H29a5 5 0 01-5-5z" />
    </>
  ),
  history: () => (
    <>
      <Sheet x={28} y={22} w={34} h={46} />
      <Sheet x={40} y={30} w={34} h={46} fold="mint" />
      <circle className="a-paper a-edge" cx="96" cy="40" r="18" />
      <path className="a-stroke-primary" d="M96 30v10l7 4" />
    </>
  ),
  notifications: () => (
    <>
      <path className="a-paper a-edge" d="M50 70V52a20 20 0 0140 0v18l6 7H44z" />
      <path className="a-stroke-primary" d="M64 82a6 6 0 0012 0" />
      <Marker cx={92} cy={34} r={8} glyph="check" tone="mint" />
    </>
  ),
  search: () => (
    <>
      <Sheet x={30} y={16} w={40} h={56} />
      <circle className="a-lens" cx="84" cy="56" r="14" />
      <path className="a-handle" d="M94 66L106 78" />
    </>
  ),
  users: () => (
    <>
      <circle className="a-soft a-edge" cx="58" cy="38" r="12" />
      <path className="a-soft a-edge" d="M36 78a22 22 0 0144 0z" />
      <circle className="a-paper a-edge" cx="88" cy="44" r="9" />
      <path className="a-paper a-edge" d="M72 80a16 16 0 0132 0z" />
    </>
  ),
  error: () => (
    <>
      <Sheet x={40} y={14} w={44} h={60} />
      <Marker cx={84} cy={62} r={12} glyph="cross" />
    </>
  ),
  lost: () => (
    <>
      <Sheet x={26} y={20} w={40} h={56} rotate={-8} />
      <Sheet x={58} y={18} w={40} h={56} rotate={6} dashed content="none" />
      <text className="a-num" x="78" y="52" textAnchor="middle">?</text>
    </>
  ),
  locked: () => (
    <>
      <Sheet x={30} y={14} w={42} h={60} />
      <path className="a-shackle" d="M76 52V44a10 10 0 0120 0v8" />
      <rect className="a-primary" x="68" y="50" width="36" height="28" rx="5" />
      <circle className="a-glyph-fill" cx="86" cy="62" r="3.5" />
    </>
  ),
};

export default function SpotArt({ name = 'files', size = 128, className = '' }) {
  const Draw = SPOTS[name] || SPOTS.files;
  return (
    <svg className={`tool-art spot-art ${className}`.trim()} viewBox="0 0 130 96" width={size} height={(size * 96) / 130} aria-hidden="true" focusable="false">
      <Draw />
    </svg>
  );
}
