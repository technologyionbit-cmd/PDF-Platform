/*
 * Home hero illustration: documents of different formats flow into one
 * Fileaholic sheet (mint fold = transformed) with the tool actions around it.
 * Abstract shapes only – no fake file names, numbers or UI chrome.
 */
import { Arrow, Badge, Marker, Sheet } from './primitives';

export default function HeroArt() {
  return (
    <svg className="hero-art tool-art" viewBox="0 0 480 380" role="img" aria-label="Documents of different formats being combined into one finished PDF" focusable="false">
      <rect className="a-stage" x="20" y="20" width="440" height="340" rx="28" />
      <circle className="a-stage-dot" cx="400" cy="70" r="46" />
      <circle className="a-stage-dot" cx="70" cy="320" r="30" />

      {/* Inputs */}
      <g className="hero-float hero-float-1">
        <Sheet x={52} y={58} w={78} h={100} content="text" badge="DOC" tone="ink" />
      </g>
      <g className="hero-float hero-float-2">
        <Sheet x={70} y={176} w={78} h={100} content="image" badge="JPG" tone="mint" />
      </g>
      <g className="hero-float hero-float-3">
        <Sheet x={44} y={262} w={70} h={74} content="table" badge="XLS" tone="ink" />
      </g>

      {/* Flow */}
      <g className="a-flow">
        <path d="M138 108C176 108 176 170 210 182" />
        <path d="M156 226C180 226 186 206 210 204" />
        <path d="M122 296C170 296 178 240 210 226" />
      </g>
      <Arrow x1={204} x2={222} y={204} className="hero-arrow" />

      {/* Result */}
      <g className="hero-result">
        <Sheet x={232} y={92} w={150} h={200} fold="mint" content="none" badge="PDF" />
        <rect className="a-line" x="250" y="146" width="96" height="6" rx="3" />
        <rect className="a-line" x="250" y="160" width="114" height="6" rx="3" />
        <rect className="a-soft" x="250" y="176" width="114" height="54" rx="5" />
        <circle className="a-mint" cx="340" cy="192" r="7" />
        <path className="a-primary" d="M250 230L284 196L306 218L320 206L364 230Z" />
        <rect className="a-line" x="250" y="240" width="80" height="6" rx="3" />
      </g>

      {/* Tool chips */}
      <g className="hero-chip hero-chip-1">
        <rect className="a-paper a-edge a-lifted" x="330" y="52" width="104" height="34" rx="17" />
        <Marker cx={349} cy={69} r={9} glyph="plus" />
        <rect className="a-line" x="364" y="66" width="56" height="6" rx="3" />
      </g>
      <g className="hero-chip hero-chip-2">
        <rect className="a-paper a-edge a-lifted" x="356" y="152" width="96" height="34" rx="17" />
        <path className="a-stroke-primary" d="M368 172c3-7 6-7 6-1s3 5 6 0 5-6 8-1" />
        <rect className="a-line" x="396" y="166" width="44" height="6" rx="3" />
      </g>
      <g className="hero-chip hero-chip-3">
        <rect className="a-paper a-edge a-lifted" x="304" y="300" width="128" height="40" rx="20" />
        <Marker cx={326} cy={320} r={10} glyph="check" tone="mint" />
        <rect className="a-line" x="344" y="313" width="70" height="6" rx="3" />
        <rect className="a-line" x="344" y="324" width="44" height="5" rx="2.5" />
      </g>
      <g transform="translate(258 300)"><Badge x={0} y={0} text="1 FILE" tone="primary" /></g>
    </svg>
  );
}
