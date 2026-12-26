import type { MemorySymbolId } from '../games/memory';

const LETTERS = 'ABCDEFGHIJKLMNOPQR';

interface MemoryIconProps {
  symbol: MemorySymbolId;
  pairIndex: number;
  highContrast?: boolean;
  className?: string;
}

export function MemoryIcon({
  symbol,
  pairIndex,
  highContrast = false,
  className = 'w-7 h-7',
}: MemoryIconProps) {
  return (
    <div className="relative flex flex-col items-center justify-center">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={highContrast ? 2.4 : 1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        {symbol === 'triangle' && <polygon points="12,4 20,19 4,19" />}
        {symbol === 'hexagon' && <polygon points="12,3 20,7.5 20,16.5 12,21 4,16.5 4,7.5" />}
        {symbol === 'circle' && <circle cx="12" cy="12" r="7.5" />}
        {symbol === 'square' && <rect x="5" y="5" width="14" height="14" rx="2" />}
        {symbol === 'star' && (
          <polygon points="12,3 14.8,8.7 21,9.6 16.5,14 17.6,20.2 12,17.2 6.4,20.2 7.5,14 3,9.6 9.2,8.7" />
        )}
        {symbol === 'diamond' && <polygon points="12,3 20,12 12,21 4,12" />}
        {symbol === 'pentagon' && <polygon points="12,3 20.5,9.2 17.2,19.5 6.8,19.5 3.5,9.2" />}
        {symbol === 'bolt' && <polygon points="13,2.5 5,13 11,13 10.5,21.5 19,10.5 13,10.5" />}
        {symbol === 'heart' && (
          <path d="M12 20s-7-4.5-8.5-9A4.8 4.8 0 0 1 12 7a4.8 4.8 0 0 1 8.5 4c-1.5 4.5-8.5 9-8.5 9Z" />
        )}
        {symbol === 'flower' && (
          <>
            <circle cx="12" cy="7.5" r="3" />
            <circle cx="16.5" cy="12" r="3" />
            <circle cx="12" cy="16.5" r="3" />
            <circle cx="7.5" cy="12" r="3" />
            <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
          </>
        )}
        {symbol === 'sparkle' && (
          <path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3Z" />
        )}
        {symbol === 'octagram' && (
          <>
            <rect x="6" y="6" width="12" height="12" />
            <rect x="6" y="6" width="12" height="12" transform="rotate(45 12 12)" />
          </>
        )}
        {symbol === 'cross' && (
          <path d="M9.5 4h5v5.5H20v5h-5.5V20h-5v-5.5H4v-5h5.5V4Z" />
        )}
        {symbol === 'leaf' && (
          <path d="M19 5c-6.5 0-12 3.5-12 10 0 1.5.5 3 1 4 1 .5 2.5 1 4 1 6.5 0 7-6.5 7-15Zm-12 14L14 12" />
        )}
        {symbol === 'waves' && (
          <>
            <path d="M3 9c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
            <path d="M3 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
          </>
        )}
        {symbol === 'snowflake' && (
          <>
            <path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9" />
            <circle cx="12" cy="12" r="2.2" />
          </>
        )}
        {symbol === 'sun' && (
          <>
            <circle cx="12" cy="12" r="4.5" />
            <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4" />
          </>
        )}
        {symbol === 'moon' && (
          <path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5Z" />
        )}
      </svg>
      {highContrast ? (
        <span className="mt-0.5 font-mono text-[10px] font-semibold leading-none tracking-wider">
          {LETTERS[pairIndex] ?? ''}
        </span>
      ) : null}
    </div>
  );
}
