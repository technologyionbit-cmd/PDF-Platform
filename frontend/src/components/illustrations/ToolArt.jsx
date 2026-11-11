/*
 * One original illustration per tool, built from the shared primitives so the
 * whole set reads as one family. Input documents carry a neutral fold; the
 * result carries the Flow Mint fold (the brand's "transformed" moment).
 * Hover motion lives in CSS (.art-in / .art-out / .a-arrow) and is disabled
 * under prefers-reduced-motion.
 */
import { useId } from 'react';
import { Arrow, Badge, Marker, Sheet } from './primitives';

const W = 120;
const H = 90;

function Convert({ from, to }) {
  return (
    <>
      <Sheet className="art-in" x={12} y={20} w={34} h={46} {...from} />
      <Arrow x1={52} x2={68} y={43} />
      <Sheet className="art-out" x={74} y={20} w={34} h={46} fold="mint" {...to} />
    </>
  );
}

const PDF = { content: 'text', badge: 'PDF', tone: 'primary' };

function Grayscale() {
  const id = useId().replace(/:/g, '');
  return (
    <>
      <Sheet x={36} y={10} w={48} h={68} content="none" fold="mint" badge="PDF" />
      <defs>
        <clipPath id={`gl${id}`}><rect x="41" y="24" width="19" height="28" /></clipPath>
        <clipPath id={`gr${id}`}><rect x="60" y="24" width="19" height="28" /></clipPath>
      </defs>
      <g clipPath={`url(#gl${id})`}>
        <rect className="a-soft" x="41" y="24" width="38" height="28" rx="2" />
        <circle className="a-mint" cx="70" cy="31" r="3.5" />
        <path className="a-primary" d="M41 52L54 35L64 46L69 41L79 52Z" />
      </g>
      <g clipPath={`url(#gr${id})`}>
        <rect className="a-fold" x="41" y="24" width="38" height="28" rx="2" />
        <circle className="a-gray-strong" cx="70" cy="31" r="3.5" />
        <path className="a-gray-strong" d="M41 52L54 35L64 46L69 41L79 52Z" />
      </g>
      <line className="a-divider" x1="60" y1="21" x2="60" y2="55" />
      <rect className="a-line" x="41" y="58" width="30" height="2.6" rx="1.3" />
    </>
  );
}

const ART = {
  'merge-pdf': () => (
    <>
      <Sheet className="art-in" x={8} y={8} w={28} h={36} />
      <Sheet className="art-in art-in-2" x={18} y={26} w={28} h={36} content="image" />
      <Sheet className="art-in art-in-3" x={8} y={44} w={28} h={36} content="table" />
      <Arrow x1={52} x2={68} y={45} />
      <Sheet className="art-out" x={74} y={16} w={36} h={58} fold="mint" badge="PDF" />
    </>
  ),
  'split-pdf': () => (
    <>
      <Sheet className="art-in" x={10} y={18} w={34} h={52} {...PDF} />
      <path className="a-cut" d="M8 44H46" />
      <Arrow x1={52} x2={64} y={44} />
      <Sheet className="art-out" x={70} y={6} w={30} h={36} fold="mint" />
      <Sheet className="art-out art-out-2" x={82} y={46} w={30} h={36} fold="mint" />
    </>
  ),
  'organize-pdf': () => (
    <>
      {[['3', 12], ['1', 46], ['2', 80]].map(([n, x], i) => (
        <Sheet key={n} className={i === 1 ? 'art-out' : 'art-in'} x={x} y={30} w={28} h={38} content="none" fold={i === 1 ? 'mint' : 'plain'}>
          <text className="a-num" x="14" y="26" textAnchor="middle">{n}</text>
        </Sheet>
      ))}
      <g className="a-arrow art-swing">
        <path d="M26 24C38 8 82 8 94 24" />
        <path d="M88.5 22.5L94 24L94.5 18.5" />
      </g>
    </>
  ),
  'rotate-pdf': () => (
    <>
      <Sheet x={43} y={22} w={34} h={46} dashed content="none" />
      <Sheet className="art-rot" x={43} y={22} w={34} h={46} rotate={18} fold="mint" badge="PDF" />
      <g className="a-arrow">
        <path d="M86 18A34 34 0 0 1 96 58" />
        <path d="M91 55L96 58.5L99 53" />
      </g>
    </>
  ),
  'delete-pages': () => (
    <>
      <Sheet x={8} y={26} w={28} h={40} />
      <g className="art-del"><Sheet x={46} y={30} w={28} h={40} rotate={12} /></g>
      <Sheet x={84} y={26} w={28} h={40} fold="mint" />
      <Marker cx={66} cy={22} r={8} glyph="cross" />
    </>
  ),
  'add-blank-pages': () => (
    <>
      <Sheet x={6} y={24} w={30} h={42} />
      <Sheet className="art-pop" x={45} y={24} w={30} h={42} dashed content="none" />
      <Marker className="art-pop" cx={60} cy={45} r={8} glyph="plus" />
      <Sheet x={84} y={24} w={30} h={42} fold="mint" />
    </>
  ),
  'remove-blank-pages': () => (
    <>
      <Sheet x={8} y={30} w={30} h={42} />
      <g className="art-lift"><Sheet x={45} y={14} w={30} h={42} dashed content="none" /><Marker cx={60} cy={35} r={8} glyph="minus" /></g>
      <Sheet x={82} y={30} w={30} h={42} fold="mint" />
    </>
  ),
  'compress-pdf': () => (
    <>
      <Sheet className="art-in" x={8} y={10} w={38} h={64} {...PDF} />
      <Arrow x1={52} x2={66} y={42} />
      <Sheet className="art-out art-squeeze" x={78} y={26} w={26} h={34} fold="mint" lines={2} />
      <g className="a-arrow-thin">
        <path d="M72 20l5 5M110 20l-5 5M72 66l5-5M110 66l-5-5" />
      </g>
    </>
  ),
  'resize-pdf': () => (
    <>
      <rect className="a-frame" x="22" y="10" width="62" height="72" rx="4" />
      <Sheet className="art-grow" x={36} y={24} w={34} h={44} fold="mint" badge="A4" />
      <g className="a-arrow-thin">
        <path d="M33 21l-7-7M26 20v-6h6M74 71l7 7M81 72v6h-6" />
      </g>
      <g className="a-arrow-thin"><path d="M96 20v52M93 23l3-3 3 3M93 69l3 3 3-3" /></g>
    </>
  ),
  'pdf-to-grayscale': Grayscale,

  'jpg-to-pdf': () => <Convert from={{ content: 'image', badge: 'JPG', tone: 'mint' }} to={PDF} />,
  'png-to-pdf': () => <Convert from={{ content: 'image', badge: 'PNG', tone: 'mint' }} to={PDF} />,
  'word-to-pdf': () => <Convert from={{ content: 'text', badge: 'DOC', tone: 'ink' }} to={PDF} />,
  'powerpoint-to-pdf': () => <Convert from={{ content: 'slide', badge: 'PPT', tone: 'ink' }} to={PDF} />,
  'excel-to-pdf': () => <Convert from={{ content: 'table', badge: 'XLS', tone: 'ink' }} to={PDF} />,
  'pdf-to-word': () => <Convert from={PDF} to={{ content: 'text', badge: 'DOC', tone: 'ink' }} />,
  'pdf-to-excel': () => <Convert from={PDF} to={{ content: 'table', badge: 'XLS', tone: 'ink' }} />,
  'pdf-to-powerpoint': () => <Convert from={PDF} to={{ content: 'slide', badge: 'PPT', tone: 'ink' }} />,
  'pdf-to-text': () => <Convert from={PDF} to={{ content: 'text', badge: 'TXT', tone: 'ink' }} />,
  'pdf-to-jpg': () => (
    <>
      <Sheet className="art-in" x={10} y={20} w={34} h={46} {...PDF} />
      <Arrow x1={50} x2={64} y={43} />
      <Sheet className="art-out art-out-2" x={80} y={12} w={30} h={40} content="image" fold="mint" />
      <Sheet className="art-out" x={70} y={34} w={30} h={40} content="image" fold="mint" badge="JPG" tone="mint" />
    </>
  ),
  'pdf-to-png': () => (
    <>
      <Sheet className="art-in" x={10} y={20} w={34} h={46} {...PDF} />
      <Arrow x1={50} x2={64} y={43} />
      <Sheet className="art-out art-out-2" x={80} y={12} w={30} h={40} content="image" fold="mint" />
      <Sheet className="art-out" x={70} y={34} w={30} h={40} content="image" fold="mint" badge="PNG" tone="mint" />
    </>
  ),

  'edit-pdf': () => (
    <>
      <Sheet x={20} y={10} w={44} h={66} content="none" fold="mint" badge="PDF" />
      <rect className="a-line" x="26" y="24" width="30" height="2.6" rx="1.3" />
      <rect className="a-frame-mint" x="26" y="31" width="16" height="12" rx="2" />
      <path className="a-stroke-primary art-draw" d="M27 54c4-6 7 5 11 0s6-6 10-1" />
      <g className="art-pen"><g transform="translate(84 50) rotate(40)">
        <rect className="a-primary" x="-4" y="-26" width="8" height="30" rx="2" />
        <path className="a-ink" d="M-4 4L0 12L4 4Z" />
        <rect className="a-mint" x="-4" y="-26" width="8" height="5" rx="2" />
      </g></g>
    </>
  ),
  'edit-pdf-text': () => (
    <>
      <Sheet x={20} y={12} w={46} h={66} content="none" fold="mint" badge="PDF" />
      <rect className="a-line" x="26" y="26" width="34" height="2.6" rx="1.3" />
      <rect className="a-highlight" x="25" y="32.5" width="26" height="7" rx="1.5" />
      <rect className="a-primary" x="27" y="35" width="20" height="2.6" rx="1.3" />
      <path className="a-cursor art-blink" d="M53 31v10M51 31h4M51 41h4" />
      <rect className="a-line" x="26" y="45" width="34" height="2.6" rx="1.3" />
      <rect className="a-line" x="26" y="51" width="22" height="2.6" rx="1.3" />
      <g className="art-out">
        <rect className="a-primary" x="74" y="18" width="30" height="20" rx="5" />
        <path className="a-primary" d="M80 37l-3 7 8-6Z" />
        <text className="a-callout" x="89" y="31.5" textAnchor="middle">Aa</text>
      </g>
    </>
  ),
  'watermark-pdf': () => (
    <>
      <Sheet x={34} y={10} w={52} h={70} fold="mint" lines={8} />
      <text className="a-watermark art-fade" x="60" y="49" textAnchor="middle">DRAFT</text>
    </>
  ),
  'add-page-numbers': () => (
    <>
      <Sheet x={46} y={8} w={38} h={54} content="none" />
      <Sheet x={40} y={14} w={38} h={54} content="none" />
      <Sheet x={34} y={20} w={38} h={56} fold="mint" lines={5} />
      <g className="art-pop">
        <circle className="a-primary" cx="53" cy="67" r="6" />
        <text className="a-num-sm" x="53" y="69.6" textAnchor="middle">1</text>
      </g>
    </>
  ),
  'add-image-to-pdf': () => (
    <>
      <Sheet x={14} y={14} w={40} h={60} {...PDF} fold="mint" />
      <g className="art-in">
        <rect className="a-paper a-edge" x="66" y="30" width="40" height="32" rx="3" />
        <rect className="a-soft" x="70" y="34" width="32" height="24" rx="1.5" />
        <circle className="a-mint" cx="94" cy="40" r="3" />
        <path className="a-primary" d="M70 58L81 44L89 53L94 48L102 58Z" />
      </g>
      <Marker cx={66} cy={30} r={7} glyph="plus" />
    </>
  ),
  'edit-metadata': () => (
    <>
      <Sheet x={16} y={12} w={42} h={64} {...PDF} />
      <g className="art-out">
        <rect className="a-paper a-edge a-lifted" x="50" y="26" width="56" height="40" rx="5" />
        <circle className="a-primary" cx="60" cy="37" r="3" />
        <rect className="a-primary-soft" x="66" y="35.7" width="30" height="2.6" rx="1.3" />
        <circle className="a-mint" cx="60" cy="46" r="3" />
        <rect className="a-line" x="66" y="44.7" width="24" height="2.6" rx="1.3" />
        <circle className="a-ink" cx="60" cy="55" r="3" />
        <rect className="a-line" x="66" y="53.7" width="32" height="2.6" rx="1.3" />
      </g>
    </>
  ),
  'search-pdf': () => (
    <>
      <Sheet x={18} y={10} w={46} h={68} content="none" badge="PDF" />
      {[24, 30, 42, 48, 54].map((y) => <rect key={y} className="a-line" x="24" y={y} width="34" height="2.6" rx="1.3" />)}
      <rect className="a-highlight" x="23" y="34.5" width="24" height="6" rx="1.5" />
      <rect className="a-primary" x="25" y="36.2" width="20" height="2.6" rx="1.3" />
      <g className="art-scan">
        <circle className="a-lens" cx="78" cy="52" r="13" />
        <path className="a-handle" d="M87.5 61.5L100 74" />
      </g>
    </>
  ),
  'protect-pdf': () => (
    <>
      <Sheet x={20} y={12} w={42} h={64} {...PDF} />
      <g className="art-lock">
        <path className="a-shackle" d="M70 50V42a10 10 0 0 1 20 0v8" />
        <rect className="a-primary" x="62" y="48" width="36" height="28" rx="5" />
        <circle className="a-glyph-fill" cx="80" cy="59" r="3.5" />
        <rect className="a-glyph-fill" x="78.6" y="60" width="2.8" height="8" rx="1.2" />
      </g>
    </>
  ),
  'unlock-pdf': () => (
    <>
      <Sheet x={20} y={12} w={42} h={64} {...PDF} fold="mint" />
      <g className="art-unlock">
        <path className="a-shackle" d="M70 48V36a10 10 0 0 1 19.5-3" />
        <rect className="a-primary" x="62" y="48" width="36" height="28" rx="5" />
        <circle className="a-glyph-fill" cx="80" cy="59" r="3.5" />
        <rect className="a-glyph-fill" x="78.6" y="60" width="2.8" height="8" rx="1.2" />
      </g>
      <Marker cx={98} cy={44} r={6} glyph="check" tone="mint" />
    </>
  ),
  'sign-pdf': () => (
    <>
      <Sheet x={20} y={8} w={50} h={72} content="none" fold="mint" badge="PDF" />
      {[22, 28, 34, 40].map((y, i) => <rect key={y} className="a-line" x="26" y={y} width={i === 3 ? 24 : 38} height="2.6" rx="1.3" />)}
      <path className="a-stroke-primary art-draw" d="M28 60c3-9 6-9 6-2s-2 6 1 1 5-8 7-3 2 3 5-1 4-1 6 1" />
      <path className="a-baseline" d="M26 66H64" />
      <g className="art-pen"><g transform="translate(88 56) rotate(35)">
        <rect className="a-ink" x="-3.5" y="-24" width="7" height="26" rx="2" />
        <path className="a-primary" d="M-3.5 2L0 10L3.5 2Z" />
      </g></g>
    </>
  ),
};

/** Tool illustration. `size` is the rendered width in px (height follows 4:3). */
export default function ToolArt({ toolId, size = 120, className = '', title }) {
  const Draw = ART[toolId];
  if (!Draw) return null;
  return (
    <svg
      className={`tool-art ${className}`.trim()}
      viewBox={`0 0 ${W} ${H}`}
      width={size}
      height={(size * H) / W}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      <Draw />
    </svg>
  );
}

export { Badge, Sheet };
