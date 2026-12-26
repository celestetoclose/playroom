import { createRng, shuffleDeterministic } from '../lib/prng';
import type { MemoryGridSize } from '../types/playroom';

export const MEMORY_SYMBOLS = [
  'triangle',
  'hexagon',
  'circle',
  'square',
  'star',
  'diamond',
  'pentagon',
  'bolt',
  'heart',
  'flower',
  'sparkle',
  'octagram',
  'cross',
  'leaf',
  'waves',
  'snowflake',
  'sun',
  'moon',
] as const;

export type MemorySymbolId = (typeof MEMORY_SYMBOLS)[number];

export interface MemoryCard {
  id: number;
  symbol: MemorySymbolId;
  pairIndex: number; // 0..17 (used for high-contrast letter labels A..R)
}

export interface MemoryState {
  seed: string;
  size: MemoryGridSize;
  cards: MemoryCard[];
  flipped: number[];
  matched: number[];
  moves: number;
  won: boolean;
}

export function createMemoryState(
  seed: string,
  size: MemoryGridSize = '4',
): MemoryState {
  const count = size === '6' ? 36 : 16;
  const pairCount = count / 2;
  const rng = createRng(`${seed}:memory:${size}`);

  const deck: MemoryCard[] = [];
  let id = 0;
  for (let i = 0; i < pairCount; i++) {
    const symbol = MEMORY_SYMBOLS[i];
    deck.push({ id: id++, symbol, pairIndex: i });
    deck.push({ id: id++, symbol, pairIndex: i });
  }
  const cards = shuffleDeterministic(deck, rng).map((card, idx) => ({
    ...card,
    id: idx,
  }));

  return {
    seed,
    size,
    cards,
    flipped: [],
    matched: [],
    moves: 0,
    won: false,
  };
}

export type MemoryFlipOutcome = 'ignored' | 'first' | 'match' | 'mismatch';

export function flipMemoryCard(
  state: MemoryState,
  cardIndex: number,
): { state: MemoryState; outcome: MemoryFlipOutcome } {
  if (
    state.won ||
    cardIndex < 0 ||
    cardIndex >= state.cards.length ||
    state.flipped.length >= 2 ||
    state.flipped.includes(cardIndex) ||
    state.matched.includes(cardIndex)
  ) {
    return { state, outcome: 'ignored' };
  }

  const nextFlipped = [...state.flipped, cardIndex];
  if (nextFlipped.length === 1) {
    return {
      state: { ...state, flipped: nextFlipped },
      outcome: 'first',
    };
  }

  const [a, b] = nextFlipped;
  const isMatch = state.cards[a].symbol === state.cards[b].symbol;
  if (isMatch) {
    const matched = [...state.matched, a, b];
    const won = matched.length === state.cards.length;
    return {
      state: {
        ...state,
        flipped: [],
        matched,
        moves: state.moves + 1,
        won,
      },
      outcome: 'match',
    };
  }

  return {
    state: {
      ...state,
      flipped: nextFlipped,
      moves: state.moves + 1,
    },
    outcome: 'mismatch',
  };
}

export function resolveMemoryMismatch(state: MemoryState): MemoryState {
  if (state.flipped.length !== 2) return state;
  return {
    ...state,
    flipped: [],
  };
}
