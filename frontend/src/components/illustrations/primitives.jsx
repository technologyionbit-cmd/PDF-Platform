/*
 * Illustration primitives for the Fileaholic illustration language
 * (brand/illustrations/README.md): flat document sheets with the brand's 45°
 * folded corner, 2px strokes, Indigo / Ink / Mint / neutrals only.
 * Colours come from CSS classes (styles/illustrations.css), so every drawing
 * follows the light and dark themes automatically.
 */

/** Rounded document sheet with a folded top-right corner. */
export function Sheet({
  x = 0, y = 0, w = 34, h = 44, fold = 'plain', content = 'text', badge, tone = 'primary',
  dashed = false, className = '', rotate = 0, lines, children,
}) {
  const r = 3;
  const f = Math.round(Math.min(w, h) * 0.26);
  const outline = `M${r} 0H${w - f}L${w} ${f}V${h - r}Q${w} ${h} ${w - r} ${h}H${r}Q0 ${h} 0 ${h - r}V${r}Q0 0 ${r} 0Z`;
  const flap = `M${w - f} 0V${f - 2}Q${w - f} ${f} ${w - f + 2} ${f}H${w}Z`;
  const transform = `translate(${x} ${y})${rotate ? ` rotate(${rotate} ${w / 2} ${h / 2})` : ''}`;
  return (
    <g className={className || undefined}><g transform={transform}>
      <path className={dashed ? 'a-paper a-edge a-dashed' : 'a-paper a-edge'} d={outline} />
      {!dashed && <path className={fold === 'mint' ? 'a-mint' : fold === 'primary' ? 'a-primary' : 'a-fold'} d={flap} />}
      <SheetContent kind={content} w={w} h={h} f={f} lines={lines} hasBadge={Boolean(badge)} />
      {badge && <Badge x={4} y={h - 12} text={badge} tone={tone} />}
      {children}
    </g></g>
  );
}

function SheetContent({ kind, w, h, f, lines, hasBadge }) {
  const top = f + 4;
  const bottom = h - (hasBadge ? 15 : 6);
  const inner = w - 10;
  if (kind === 'text') {
    const n = lines ?? Math.max(1, Math.floor((bottom - top) / 6));
    return (
      <g>
        {Array.from({ length: n }, (_, i) => (
          <rect key={i} className="a-line" x="5" y={top + i * 6} width={i === n - 1 ? inner * 0.6 : i === 0 ? inner * 0.75 : inner} height="2.6" rx="1.3" />
        ))}
      </g>
    );
  }
  if (kind === 'table') {
    const th = Math.max(10, bottom - top);
    const cols = 3; const rows = Math.max(2, Math.floor(th / 6));
    return (
      <g>
        <rect className="a-soft" x="5" y={top} width={inner} height="5" rx="1" />
        <rect className="a-edge-only" x="5" y={top} width={inner} height={th} rx="1.5" />
        {Array.from({ length: cols - 1 }, (_, i) => (
          <line key={`c${i}`} className="a-grid" x1={5 + (inner / cols) * (i + 1)} y1={top} x2={5 + (inner / cols) * (i + 1)} y2={top + th} />
        ))}
        {Array.from({ length: rows - 1 }, (_, i) => (
          <line key={`r${i}`} className="a-grid" x1="5" y1={top + 5 + ((th - 5) / rows) * (i + 1) - 1} x2={5 + inner} y2={top + 5 + ((th - 5) / rows) * (i + 1) - 1} />
        ))}
      </g>
    );
  }
  if (kind === 'slide') {
    const sh = inner * 0.66;
    return (
      <g>
        <rect className="a-soft" x="5" y={top} width={inner} height={sh} rx="1.5" />
        <rect className="a-primary" x={9} y={top + sh - 4 - sh * 0.3} width="3.5" height={sh * 0.3} rx="0.8" />
        <rect className="a-primary" x={14.5} y={top + sh - 4 - sh * 0.55} width="3.5" height={sh * 0.55} rx="0.8" />
        <rect className="a-mint" x={20} y={top + sh - 4 - sh * 0.42} width="3.5" height={sh * 0.42} rx="0.8" />
        {bottom - (top + sh) > 6 && <rect className="a-line" x="5" y={top + sh + 4} width={inner * 0.7} height="2.6" rx="1.3" />}
      </g>
    );
  }
  if (kind === 'image') {
    const ih = Math.min(inner * 0.8, bottom - top);
    return (
      <g>
        <rect className="a-soft" x="5" y={top} width={inner} height={ih} rx="1.5" />
        <circle className="a-mint" cx={5 + inner * 0.72} cy={top + ih * 0.3} r={Math.max(2, inner * 0.09)} />
        <path className="a-primary" d={`M5 ${top + ih}L${5 + inner * 0.35} ${top + ih * 0.42}L${5 + inner * 0.62} ${top + ih * 0.78}L${5 + inner * 0.75} ${top + ih * 0.62}L${5 + inner} ${top + ih}Z`} />
      </g>
    );
  }
  return null;
}

/** Small format label ("PDF", "DOC"…). */
export function Badge({ x, y, text, tone = 'primary' }) {
  const w = 6 + text.length * 4.4;
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect className={`a-badge-${tone}`} width={w} height="8" rx="2" />
      <text className={`a-badge-text a-badge-text-${tone}`} x={w / 2} y="5.9" textAnchor="middle">{text}</text>
    </g>
  );
}

/** Horizontal flow arrow. */
export function Arrow({ x1, x2, y, className = '' }) {
  return (
    <g className={`a-arrow ${className}`.trim()}>
      <path d={`M${x1} ${y}H${x2}`} />
      <path d={`M${x2 - 4.5} ${y - 4.5}L${x2} ${y}L${x2 - 4.5} ${y + 4.5}`} />
    </g>
  );
}

/** Round action marker (plus, minus, cross, check). */
export function Marker({ cx, cy, r = 7, glyph = 'plus', tone = 'primary', className = '' }) {
  const s = r * 0.45;
  const paths = {
    plus: `M${cx - s} ${cy}H${cx + s}M${cx} ${cy - s}V${cy + s}`,
    minus: `M${cx - s} ${cy}H${cx + s}`,
    cross: `M${cx - s * 0.8} ${cy - s * 0.8}L${cx + s * 0.8} ${cy + s * 0.8}M${cx + s * 0.8} ${cy - s * 0.8}L${cx - s * 0.8} ${cy + s * 0.8}`,
    check: `M${cx - s} ${cy + 0.2}L${cx - s * 0.2} ${cy + s * 0.8}L${cx + s} ${cy - s * 0.7}`,
  };
  return (
    <g className={className}>
      <circle className={tone === 'mint' ? 'a-mint' : 'a-primary'} cx={cx} cy={cy} r={r} />
      <path className={tone === 'mint' ? 'a-glyph-ink' : 'a-glyph'} d={paths[glyph]} />
    </g>
  );
}
