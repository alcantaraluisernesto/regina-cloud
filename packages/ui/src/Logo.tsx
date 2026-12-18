import * as React from 'react';
import { cn } from './utils.js';

export interface DeployfinSymbolProps extends React.SVGAttributes<SVGSVGElement> {
  /** Pixel width & height (square 32x32 viewBox) */
  size?: number;
  tone?: 'dark' | 'light' | 'inherit';
}

/**
 * Deployfin fin-D geometric mark on a 32x32 grid.
 * Two solid paths with no embedded typography.
 */
export function DeployfinSymbol({
  size = 32,
  tone = 'dark',
  className,
  style,
  ...props
}: DeployfinSymbolProps) {
  const toneClass =
    tone === 'dark'
      ? 'text-[#80F1CC]'
      : tone === 'light'
        ? 'text-[#11645F]'
        : 'text-current';

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 32 32"
      width={size}
      height={size}
      fill="currentColor"
      className={cn('shrink-0', toneClass, className)}
      style={style}
      {...props}
    >
      <path d="M3 24Q13 19 16 2Q29 7 29 24H21Q21 15 18 12Q16 20 10 24Z" />
      <path d="M2 27H29L26 30H2Z" />
    </svg>
  );
}

export interface LogoProps {
  /** Symbol pixel height. At <= 16px, only the symbol is rendered per brand spec. */
  size?: number;
  showWordmark?: boolean;
  tone?: 'dark' | 'light';
  brandName?: string;
  /** Reserves 1/4 symbol height clear space around the lockup */
  withClearSpace?: boolean;
  className?: string;
}

export function Logo({
  size = 32,
  showWordmark = true,
  tone = 'dark',
  brandName = 'Deployfin',
  withClearSpace = false,
  className,
}: LogoProps) {
  const renderWordmark = showWordmark && size > 16;
  const clearSpace = withClearSpace ? Math.round(size / 4) : 0;
  const wordmarkColor = tone === 'dark' ? 'text-[#F3F9F7]' : 'text-[#11645F]';
  const fontSize = Math.max(18, Math.round(size * 0.78));

  return (
    <span
      className={cn('inline-flex items-center gap-2.5 select-none', className)}
      style={clearSpace > 0 ? { padding: `${clearSpace}px` } : undefined}
    >
      <DeployfinSymbol size={size} tone={tone} />
      {renderWordmark ? (
        <span
          className={cn('font-bold leading-none tracking-[-0.05em]', wordmarkColor)}
          style={{ fontSize: `${fontSize}px` }}
        >
          {brandName}
        </span>
      ) : null}
    </span>
  );
}

/** Backwards-compatible alias for the geometric symbol */
export function BrandMark({ className, size = 28 }: { className?: string; size?: number }) {
  return <DeployfinSymbol size={size} tone="dark" className={className} />;
}
