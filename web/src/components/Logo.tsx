// The HyperTournaments logo: HYPER in Saira Black Italic at its widest, a
// bracket (two lines joining into one), and TOURNAMENTS in Montserrat.
// Drawn as SVG so each lockup scales as one piece; textLength keeps the words
// their designed width even before the fonts load. The bracket is exactly as
// tall as the capitals: its top on their top (cap height 0.688 em), its bottom
// on the baseline. The words take the logo color (text-logo); the bracket
// takes the brand green.
import { BRAND } from '@/lib/brand';

const [first, second] = BRAND.logoWords.map((w) => w.toUpperCase());

const firstStyle = { fontFamily: 'var(--font-saira)', fontStyle: 'italic', fontWeight: 900, fontStretch: '125%' } as const;
const secondStyle = { fontFamily: 'var(--font-montserrat)', fontWeight: 500 } as const;
const bracketStyle = { stroke: 'var(--brand)' } as const;

/** H and the bracket, for small spaces. The H's capitals run from y 6.4 to 43.6. */
export function LogoMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 6.4 76 37.2" fill="currentColor" className={`text-logo ${className}`} aria-hidden>
      <text x="0" y="43.6" fontSize="54" textLength="43" lengthAdjust="spacingAndGlyphs" style={firstStyle}>
        {first[0]}
      </text>
      <path d="M51 9.4H63V40.6H51M63 25H75" fill="none" strokeWidth="6" style={bracketStyle} />
    </svg>
  );
}

/** HYPER ⊐ TOURNAMENTS on one line, for the header. HYPER's capitals run from y 9.1 to 44.9. */
export function LogoWordmark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 9.1 460 35.8" fill="currentColor" role="img" aria-label={BRAND.name} className={`text-logo ${className}`}>
      <text x="0" y="44.9" fontSize="52" textLength="193.4" lengthAdjust="spacingAndGlyphs" style={firstStyle}>
        {first}
      </text>
      <path d="M209.4 12.1H221.4V41.9H209.4M221.4 27H233.4" fill="none" strokeWidth="6" style={bracketStyle} />
      <text x="249.4" y="34.7" fontSize="22" textLength="209.3" lengthAdjust="spacing" style={secondStyle}>
        {second}
      </text>
    </svg>
  );
}
