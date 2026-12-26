import type { ChessColor, ChessPieceSymbol } from '../games/chessEngine';

interface ChessPieceProps {
  color: ChessColor;
  type: ChessPieceSymbol;
  className?: string;
}

/**
 * Custom Staunton Signature PLAYROOM vector chess pieces.
 * White: crisp pure white (#FFFFFF) with dark charcoal details (#18181B).
 * Black: signature PLAYROOM lavender (#A78BFA) with deep violet details (#2E1065)
 * for unmistakable contrast on dark monochrome boards across iOS/Android/Desktop.
 */
export function ChessPiece({
  color,
  type,
  className = 'w-9 h-9 sm:w-11 sm:h-11',
}: ChessPieceProps) {
  const fill = color === 'w' ? '#FFFFFF' : '#A78BFA';
  const stroke = color === 'w' ? '#18181B' : '#2E1065';
  const detail = color === 'w' ? '#18181B' : '#2E1065';

  return (
    <svg
      viewBox="0 0 45 45"
      className={`select-none drop-shadow-[0_2px_3px_rgba(0,0,0,0.45)] ${className}`}
      aria-hidden="true"
    >
      {type === 'p' && (
        <g
          fill={fill}
          stroke={stroke}
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="22.5" cy="13.5" r="5" />
          <path d="M16.5 22c0-2.5 2.5-4 6-4s6 1.5 6 4c0 1.4-.7 2.5-1.8 3.2 2.3 1.4 4.3 4.3 4.8 8.3h-18c.5-4 2.5-6.9 4.8-8.3-1.1-.7-1.8-1.8-1.8-3.2z" />
          <rect x="11.5" y="33.5" width="22" height="4" rx="1.8" />
        </g>
      )}

      {type === 'r' && (
        <g
          fill={fill}
          stroke={stroke}
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M11 9h4v3.5h5V9h5v3.5h5V9h4v7.5l-3 2.5v11.5l3 2.5v4.5H11V33l3-2.5V19l-3-2.5V9z" />
          <path d="M14 19h17" stroke={detail} strokeWidth="1.4" />
          <path d="M14 30.5h17" stroke={detail} strokeWidth="1.4" />
          <path d="M11 33h23" stroke={detail} strokeWidth="1.4" />
        </g>
      )}

      {type === 'n' && (
        <g
          fill={fill}
          stroke={stroke}
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M13 37.5h20v-4c0-7.5-1.5-14-6-19-1.2-1.3-3-2.6-4.5-3.5l.8-3-3.5 1.8c-1.5-1-3-1.3-4.3-1.3l-.5 2.8c-2.6 1.8-4.8 5.2-5.5 8.5-.4 1.8.8 3.3 2.5 3.3 1.6 0 3.2-1.2 4.8-2.3 1.2-.8 2.4-1.2 3.2-1.2-1 2.2-2.6 4.1-4.8 6.3-1.6 1.6-2.2 3.6-2.2 7.6v4z" />
          <circle cx="17.5" cy="15.5" r="1.3" fill={detail} stroke="none" />
          <path d="M13 33.5h20" stroke={detail} strokeWidth="1.4" />
        </g>
      )}

      {type === 'b' && (
        <g
          fill={fill}
          stroke={stroke}
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="22.5" cy="8.5" r="2.6" />
          <path d="M15 26.5c-1.5-4.5.8-10.5 7.5-15.5 6.7 5 9 11 7.5 15.5-1 2.5-3.5 4-7.5 4s-6.5-1.5-7.5-4z" />
          <path d="M14 30.5h17l2 3.5H12l2-3.5z" />
          <rect x="10.5" y="34" width="24" height="3.5" rx="1.6" />
          <path d="M22.5 16v6M19.5 19h6" stroke={detail} strokeWidth="1.6" />
        </g>
      )}

      {type === 'q' && (
        <g
          fill={fill}
          stroke={stroke}
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="8" cy="14" r="2.2" />
          <circle cx="15" cy="10" r="2.2" />
          <circle cx="22.5" cy="8.5" r="2.4" />
          <circle cx="30" cy="10" r="2.2" />
          <circle cx="37" cy="14" r="2.2" />
          <path d="M9 16.5l4.5 14h18l4.5-14-6.5 6.5L28 12.5l-5.5 8.5-5.5-8.5-1.5 10.5L9 16.5z" />
          <rect x="11.5" y="30.5" width="22" height="3.5" rx="1.2" />
          <rect x="10" y="34" width="25" height="3.5" rx="1.6" />
        </g>
      )}

      {type === 'k' && (
        <g
          fill={fill}
          stroke={stroke}
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M22.5 6.5v6.5M19.5 9.2h6" stroke={fill} strokeWidth="2.4" />
          <path d="M22.5 6.5v6.5M19.5 9.2h6" stroke={stroke} strokeWidth="1.2" />
          <path d="M22.5 14c-4.5-1.8-10.5.5-11.2 6.5-.6 4.8 2.2 8.2 4.7 10h13c2.5-1.8 5.3-5.2 4.7-10-.7-6-6.7-8.3-11.2-6.5z" />
          <path d="M22.5 14v16.5" stroke={detail} strokeWidth="1.4" />
          <rect x="11.5" y="30.5" width="22" height="3.5" rx="1.2" />
          <rect x="10" y="34" width="25" height="3.5" rx="1.6" />
        </g>
      )}
    </svg>
  );
}
