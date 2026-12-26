import type { GameId } from '../types/playroom';
import { ChessPiece } from './ChessPiece';
import type { ChessColor, ChessPieceSymbol } from '../games/chessEngine';

const BLOCK_PREVIEW: [number, number][] = [
  [0, 1], [1, 1], [1, 2],
  [2, 4], [3, 3], [3, 4], [3, 5],
  [4, 1], [5, 1], [5, 2],
  [4, 7], [5, 6], [5, 7],
  [7, 1], [7, 2], [7, 4], [8, 4],
  [7, 6], [7, 7], [8, 1],
];

const BLOCK_SET = new Set(BLOCK_PREVIEW.map(([r, c]) => `${r},${c}`));

export function BlockudokuPreview({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={`grid grid-cols-9 gap-[2px] rounded-xl border border-dark-outline-variant bg-dark-surface p-2 ${
        compact ? 'w-40 h-40' : 'w-44 h-44 sm:w-48 sm:h-48'
      }`}
      aria-hidden="true"
    >
      {Array.from({ length: 81 }).map((_, idx) => {
        const r = Math.floor(idx / 9);
        const c = idx % 9;
        const active = BLOCK_SET.has(`${r},${c}`);
        const isDarkBox = (Math.floor(r / 3) + Math.floor(c / 3)) % 2 === 1;
        return (
          <div
            key={idx}
            className={`rounded-[3px] ${
              active
                ? 'bg-dark-primary'
                : isDarkBox
                  ? 'bg-dark-surface-high'
                  : 'bg-dark-surface-container'
            }`}
          />
        );
      })}
    </div>
  );
}

export function SolitairePreview() {
  return (
    <div className="flex items-center gap-2" aria-hidden="true">
      {[
        { rank: 'A', suit: '♠', red: false },
        { rank: 'Q', suit: '♥', red: true },
        { rank: 'K', suit: '♠', red: false },
      ].map((card) => (
        <div
          key={`${card.rank}${card.suit}`}
          className="flex h-20 w-14 flex-col justify-between rounded-lg bg-white p-1.5 font-mono text-xs font-semibold shadow-sm"
        >
          <span className={card.red ? 'text-[#E11D48]' : 'text-[#0A0A0C]'}>
            {card.rank}
          </span>
          <span
            className={`self-end text-sm leading-none ${
              card.red ? 'text-[#E11D48]' : 'text-[#0A0A0C]'
            }`}
          >
            {card.suit}
          </span>
        </div>
      ))}
    </div>
  );
}

export function Game2048Preview({ full = false }: { full?: boolean }) {
  if (!full) {
    return (
      <div className="flex items-center gap-2" aria-hidden="true">
        {[
          { v: '2', cls: 'bg-dark-surface-high text-dark-on-surface border border-dark-outline-variant' },
          { v: '8', cls: 'bg-dark-secondary-container text-dark-on-secondary-container' },
          { v: '256', cls: 'bg-dark-primary text-dark-on-primary' },
          { v: '1024', cls: 'bg-dark-tertiary text-dark-on-tertiary' },
        ].map((t) => (
          <div
            key={t.v}
            className={`flex h-11 w-11 items-center justify-center rounded-lg font-mono text-xs font-semibold tabular-nums ${t.cls}`}
          >
            {t.v}
          </div>
        ))}
      </div>
    );
  }
  const cells = [
    2, 4, 0, 2,
    16, 8, 0, 4,
    256, 64, 8, 0,
    1024, 512, 32, 4,
  ];
  return (
    <div
      className="grid w-44 grid-cols-4 gap-1.5 rounded-xl border border-dark-outline-variant bg-dark-surface p-2 sm:w-48"
      aria-hidden="true"
    >
      {cells.map((v, i) => {
        let cls = 'bg-dark-surface-container';
        if (v === 2 || v === 4) cls = 'bg-dark-surface-high text-dark-on-surface border border-dark-outline-variant';
        else if (v >= 8 && v <= 64) cls = 'bg-dark-secondary-container text-dark-on-secondary-container';
        else if (v === 256) cls = 'bg-dark-primary text-dark-on-primary';
        else if (v === 512) cls = 'bg-white/90 text-dark-on-primary';
        else if (v === 1024) cls = 'bg-dark-tertiary text-dark-on-tertiary';
        return (
          <div
            key={i}
            className={`flex aspect-square items-center justify-center rounded-md font-mono text-[11px] font-semibold tabular-nums ${cls}`}
          >
            {v || ''}
          </div>
        );
      })}
    </div>
  );
}

export function SudokuPreview() {
  const nums = [5, 3, 7, 6, 9, 2];
  return (
    <div className="grid w-fit grid-cols-3 gap-1.5" aria-hidden="true">
      {nums.map((n, i) => (
        <div
          key={n}
          className={`flex h-9 w-11 items-center justify-center rounded-md font-mono text-xs font-semibold tabular-nums ${
            i === 2
              ? 'bg-dark-primary text-dark-on-primary'
              : 'border border-dark-outline-variant bg-dark-surface-high text-dark-on-surface'
          }`}
        >
          {n}
        </div>
      ))}
    </div>
  );
}

export function MemoryPreview() {
  return (
    <div className="flex items-center gap-2" aria-hidden="true">
      <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-dark-primary text-dark-on-primary">
        <span className="h-1.5 w-1.5 rounded-full bg-current" />
      </div>
      <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-dark-outline bg-dark-surface-container text-dark-on-surface">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2}>
          <polygon points="12,5 19,18 5,18" />
        </svg>
      </div>
      <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-dark-outline bg-dark-surface-container text-dark-on-surface">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2}>
          <polygon points="12,5 19,18 5,18" />
        </svg>
      </div>
      <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-dark-primary text-dark-on-primary">
        <span className="h-1.5 w-1.5 rounded-full bg-current" />
      </div>
    </div>
  );
}

export function ChessPreview() {
  const squares: ({ c: ChessColor; t: ChessPieceSymbol } | null)[][] = [
    [{ c: 'b', t: 'r' }, null, { c: 'b', t: 'q' }, null],
    [null, { c: 'b', t: 'p' }, null, { c: 'b', t: 'p' }],
    [{ c: 'w', t: 'p' }, null, { c: 'w', t: 'n' }, null],
    [null, { c: 'w', t: 'k' }, null, { c: 'w', t: 'r' }],
  ];
  return (
    <div
      className="grid w-fit grid-cols-4 overflow-hidden rounded-lg border border-dark-outline-variant"
      aria-hidden="true"
    >
      {squares.flatMap((row, r) =>
        row.map((piece, c) => (
          <div
            key={`${r}-${c}`}
            className={`flex h-9 w-9 items-center justify-center ${
              (r + c) % 2 === 0 ? 'bg-[#383844]' : 'bg-[#1F1F27]'
            }`}
          >
            {piece ? (
              <ChessPiece color={piece.c} type={piece.t} className="h-7 w-7" />
            ) : null}
          </div>
        )),
      )}
    </div>
  );
}

export function GamePreviewById({ gameId }: { gameId: GameId }) {
  switch (gameId) {
    case 'blockudoku':
      return <BlockudokuPreview compact />;
    case 'solitaire':
      return <SolitairePreview />;
    case '2048':
      return <Game2048Preview />;
    case 'sudoku':
      return <SudokuPreview />;
    case 'memory':
      return <MemoryPreview />;
    case 'chess':
      return <ChessPreview />;
  }
}
