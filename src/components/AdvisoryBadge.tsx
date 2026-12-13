import type { AdvisoryBand } from '../shared/types.ts';

interface AdvisoryLabelProps {
  band: AdvisoryBand;
  className?: string;
}

const BAND_CONFIG: Record<
  AdvisoryBand,
  { glyph: string; text: string; colorClass: string }
> = {
  NOMINAL: {
    glyph: '●',
    text: 'Nominal',
    colorClass: 'text-emerald-700 dark:text-emerald-400',
  },
  WATCH: {
    glyph: '▲',
    text: 'Watch',
    colorClass: 'text-amber-700 dark:text-amber-400',
  },
  ELEVATED: {
    glyph: '◆',
    text: 'Elevated',
    colorClass: 'text-orange-700 dark:text-orange-400',
  },
  SEVERE: {
    glyph: '✖',
    text: 'Severe',
    colorClass: 'text-red-700 dark:text-red-400',
  },
};

/**
 * Clean unboxed typographic status indicator (no pill enclosures, never hue-only).
 */
export function AdvisoryLabel({ band, className = '' }: AdvisoryLabelProps) {
  const cfg = BAND_CONFIG[band];
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-medium whitespace-nowrap ${cfg.colorClass} ${className}`}
    >
      <span aria-hidden="true" className="text-[11px] leading-none">
        {cfg.glyph}
      </span>
      <span>{cfg.text}</span>
    </span>
  );
}
