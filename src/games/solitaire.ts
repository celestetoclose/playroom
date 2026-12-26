import { createRng, shuffleDeterministic } from '../lib/prng';
import type { SolitaireDrawMode } from '../types/playroom';

export type CardSuit = '♠' | '♥' | '♣' | '♦';

export interface SolitaireCard {
  id: string;
  suit: CardSuit;
  rank: number; // 1 (A) .. 13 (K)
  faceUp: boolean;
}

export const SUITS: CardSuit[] = ['♠', '♥', '♣', '♦'];
export const RANK_LABELS = [
  '',
  'A',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K',
];

export function isRedSuit(suit: CardSuit): boolean {
  return suit === '♥' || suit === '♦';
}

export interface SolitaireSnapshot {
  stock: SolitaireCard[];
  waste: SolitaireCard[];
  foundations: SolitaireCard[][];
  tableau: SolitaireCard[][];
  moves: number;
  score: number;
}

export interface SolitaireState extends SolitaireSnapshot {
  seed: string;
  mode: SolitaireDrawMode;
  history: SolitaireSnapshot[];
  won: boolean;
}

export type SolitaireHint =
  | { type: 'waste-to-foundation'; foundationIdx: number }
  | { type: 'tableau-to-foundation'; col: number; foundationIdx: number }
  | { type: 'tableau-to-tableau'; fromCol: number; cardIndex: number; toCol: number }
  | { type: 'waste-to-tableau'; toCol: number }
  | { type: 'draw' };

function cloneCards(cards: SolitaireCard[]): SolitaireCard[] {
  return cards.map((c) => ({ ...c }));
}

function captureSnapshot(state: SolitaireState): SolitaireSnapshot {
  return {
    stock: cloneCards(state.stock),
    waste: cloneCards(state.waste),
    foundations: state.foundations.map(cloneCards),
    tableau: state.tableau.map(cloneCards),
    moves: state.moves,
    score: state.score,
  };
}

function pushHistory(state: SolitaireState): SolitaireSnapshot[] {
  const next = [...state.history, captureSnapshot(state)];
  return next.length > 40 ? next.slice(next.length - 40) : next;
}

export function createSolitaireState(
  seed: string,
  mode: SolitaireDrawMode = 'draw1',
): SolitaireState {
  const rng = createRng(`${seed}:solitaire`);
  const deck: SolitaireCard[] = [];
  for (const suit of SUITS) {
    for (let rank = 1; rank <= 13; rank++) {
      deck.push({
        id: `${suit}-${rank}`,
        suit,
        rank,
        faceUp: false,
      });
    }
  }
  const shuffled = shuffleDeterministic(deck, rng);

  const tableau: SolitaireCard[][] = Array.from({ length: 7 }, () => []);
  let cursor = 0;
  for (let col = 0; col < 7; col++) {
    for (let row = 0; row <= col; row++) {
      const card = { ...shuffled[cursor++], faceUp: row === col };
      tableau[col].push(card);
    }
  }

  const stock = shuffled.slice(cursor).map((c) => ({ ...c, faceUp: false }));

  return {
    seed,
    mode,
    stock,
    waste: [],
    foundations: [[], [], [], []],
    tableau,
    moves: 0,
    score: 0,
    history: [],
    won: false,
  };
}

export function canPlaceOnFoundation(
  card: SolitaireCard,
  foundation: SolitaireCard[],
): boolean {
  if (foundation.length === 0) return card.rank === 1;
  const top = foundation[foundation.length - 1];
  return top.suit === card.suit && card.rank === top.rank + 1;
}

export function canPlaceOnTableau(
  card: SolitaireCard,
  column: SolitaireCard[],
): boolean {
  if (column.length === 0) return card.rank === 13;
  const top = column[column.length - 1];
  if (!top.faceUp) return false;
  return isRedSuit(top.suit) !== isRedSuit(card.suit) && card.rank === top.rank - 1;
}

function checkWin(foundations: SolitaireCard[][]): boolean {
  return foundations.every((f) => f.length === 13);
}

export function drawFromStock(state: SolitaireState): SolitaireState {
  if (state.won) return state;
  const history = pushHistory(state);
  const stock = cloneCards(state.stock);
  const waste = cloneCards(state.waste);

  if (stock.length === 0) {
    if (waste.length === 0) return state;
    // Recycle waste back to stock preserving deal order
    const recycled = waste.reverse().map((c) => ({ ...c, faceUp: false }));
    return {
      ...state,
      stock: recycled,
      waste: [],
      moves: state.moves + 1,
      score: Math.max(0, state.score - 20),
      history,
    };
  }

  const count = state.mode === 'draw3' ? 3 : 1;
  for (let i = 0; i < count && stock.length > 0; i++) {
    const card = stock.pop()!;
    card.faceUp = true;
    waste.push(card);
  }

  return {
    ...state,
    stock,
    waste,
    moves: state.moves + 1,
    history,
  };
}

export function moveWasteToFoundation(
  state: SolitaireState,
  foundationIdx?: number,
): { state: SolitaireState; moved: boolean } {
  if (state.won || state.waste.length === 0) return { state, moved: false };
  const card = state.waste[state.waste.length - 1];
  const targetIdx =
    foundationIdx !== undefined
      ? canPlaceOnFoundation(card, state.foundations[foundationIdx])
        ? foundationIdx
        : -1
      : state.foundations.findIndex((f) => canPlaceOnFoundation(card, f));
  if (targetIdx < 0) return { state, moved: false };

  const history = pushHistory(state);
  const waste = cloneCards(state.waste);
  const movedCard = waste.pop()!;
  const foundations = state.foundations.map(cloneCards);
  foundations[targetIdx].push(movedCard);

  return {
    state: {
      ...state,
      waste,
      foundations,
      moves: state.moves + 1,
      score: state.score + 10,
      history,
      won: checkWin(foundations),
    },
    moved: true,
  };
}

export function moveWasteToTableau(
  state: SolitaireState,
  toCol: number,
): { state: SolitaireState; moved: boolean } {
  if (state.won || state.waste.length === 0) return { state, moved: false };
  const card = state.waste[state.waste.length - 1];
  const col = state.tableau[toCol];
  if (!col || !canPlaceOnTableau(card, col)) return { state, moved: false };

  const history = pushHistory(state);
  const waste = cloneCards(state.waste);
  const movedCard = waste.pop()!;
  const tableau = state.tableau.map(cloneCards);
  tableau[toCol].push(movedCard);

  return {
    state: {
      ...state,
      waste,
      tableau,
      moves: state.moves + 1,
      score: state.score + 5,
      history,
    },
    moved: true,
  };
}

export function moveTableauToFoundation(
  state: SolitaireState,
  fromCol: number,
  foundationIdx?: number,
): { state: SolitaireState; moved: boolean } {
  if (state.won) return { state, moved: false };
  const col = state.tableau[fromCol];
  if (!col || col.length === 0) return { state, moved: false };
  const card = col[col.length - 1];
  if (!card.faceUp) return { state, moved: false };

  const targetIdx =
    foundationIdx !== undefined
      ? canPlaceOnFoundation(card, state.foundations[foundationIdx])
        ? foundationIdx
        : -1
      : state.foundations.findIndex((f) => canPlaceOnFoundation(card, f));
  if (targetIdx < 0) return { state, moved: false };

  const history = pushHistory(state);
  const tableau = state.tableau.map(cloneCards);
  const movedCard = tableau[fromCol].pop()!;
  let flipBonus = 0;
  if (
    tableau[fromCol].length > 0 &&
    !tableau[fromCol][tableau[fromCol].length - 1].faceUp
  ) {
    tableau[fromCol][tableau[fromCol].length - 1].faceUp = true;
    flipBonus = 5;
  }
  const foundations = state.foundations.map(cloneCards);
  foundations[targetIdx].push(movedCard);

  return {
    state: {
      ...state,
      tableau,
      foundations,
      moves: state.moves + 1,
      score: state.score + 10 + flipBonus,
      history,
      won: checkWin(foundations),
    },
    moved: true,
  };
}

export function moveTableauStack(
  state: SolitaireState,
  fromCol: number,
  cardIndex: number,
  toCol: number,
): { state: SolitaireState; moved: boolean } {
  if (state.won || fromCol === toCol) return { state, moved: false };
  const source = state.tableau[fromCol];
  const target = state.tableau[toCol];
  if (!source || !target || cardIndex < 0 || cardIndex >= source.length) {
    return { state, moved: false };
  }
  const lead = source[cardIndex];
  if (!lead.faceUp || !canPlaceOnTableau(lead, target)) {
    return { state, moved: false };
  }

  const history = pushHistory(state);
  const tableau = state.tableau.map(cloneCards);
  const moving = tableau[fromCol].splice(cardIndex);
  tableau[toCol].push(...moving);

  let flipBonus = 0;
  if (
    tableau[fromCol].length > 0 &&
    !tableau[fromCol][tableau[fromCol].length - 1].faceUp
  ) {
    tableau[fromCol][tableau[fromCol].length - 1].faceUp = true;
    flipBonus = 5;
  }

  return {
    state: {
      ...state,
      tableau,
      moves: state.moves + 1,
      score: state.score + flipBonus,
      history,
    },
    moved: true,
  };
}

export function moveFoundationToTableau(
  state: SolitaireState,
  foundationIdx: number,
  toCol: number,
): { state: SolitaireState; moved: boolean } {
  if (state.won) return { state, moved: false };
  const foundation = state.foundations[foundationIdx];
  const target = state.tableau[toCol];
  if (!foundation || foundation.length === 0 || !target) {
    return { state, moved: false };
  }
  const card = foundation[foundation.length - 1];
  if (!canPlaceOnTableau(card, target)) return { state, moved: false };

  const history = pushHistory(state);
  const foundations = state.foundations.map(cloneCards);
  const movedCard = foundations[foundationIdx].pop()!;
  const tableau = state.tableau.map(cloneCards);
  tableau[toCol].push(movedCard);

  return {
    state: {
      ...state,
      foundations,
      tableau,
      moves: state.moves + 1,
      score: Math.max(0, state.score - 15),
      history,
    },
    moved: true,
  };
}

export function undoSolitaire(state: SolitaireState): SolitaireState {
  if (state.history.length === 0) return state;
  const history = state.history.slice(0, -1);
  const prev = state.history[state.history.length - 1];
  return {
    ...state,
    stock: cloneCards(prev.stock),
    waste: cloneCards(prev.waste),
    foundations: prev.foundations.map(cloneCards),
    tableau: prev.tableau.map(cloneCards),
    moves: prev.moves,
    score: prev.score,
    history,
    won: false,
  };
}

export function canAutoCompleteSolitaire(state: SolitaireState): boolean {
  if (state.won) return false;
  if (state.stock.length > 0 || state.waste.length > 0) return false;
  return state.tableau.every((col) => col.every((c) => c.faceUp));
}

export function stepAutoCompleteSolitaire(
  state: SolitaireState,
): { state: SolitaireState; moved: boolean } {
  if (state.won) return { state, moved: false };
  if (state.waste.length > 0) {
    const res = moveWasteToFoundation(state);
    if (res.moved) return res;
  }
  for (let col = 0; col < 7; col++) {
    const res = moveTableauToFoundation(state, col);
    if (res.moved) return res;
  }
  return { state, moved: false };
}

export function findSolitaireHint(state: SolitaireState): SolitaireHint | null {
  if (state.won) return null;
  // 1. Waste to foundation
  if (state.waste.length > 0) {
    const card = state.waste[state.waste.length - 1];
    const fi = state.foundations.findIndex((f) => canPlaceOnFoundation(card, f));
    if (fi >= 0) return { type: 'waste-to-foundation', foundationIdx: fi };
  }
  // 2. Tableau to foundation
  for (let col = 0; col < 7; col++) {
    const column = state.tableau[col];
    if (column.length === 0) continue;
    const card = column[column.length - 1];
    if (!card.faceUp) continue;
    const fi = state.foundations.findIndex((f) => canPlaceOnFoundation(card, f));
    if (fi >= 0) return { type: 'tableau-to-foundation', col, foundationIdx: fi };
  }
  // 3. Tableau stack exposing hidden card or moving King off non-empty base
  for (let fromCol = 0; fromCol < 7; fromCol++) {
    const col = state.tableau[fromCol];
    const firstFaceUp = col.findIndex((c) => c.faceUp);
    if (firstFaceUp < 0) continue;
    const card = col[firstFaceUp];
    if (firstFaceUp === 0 && card.rank === 13) continue; // Avoid useless King shuffle
    for (let toCol = 0; toCol < 7; toCol++) {
      if (toCol === fromCol) continue;
      if (canPlaceOnTableau(card, state.tableau[toCol])) {
        return {
          type: 'tableau-to-tableau',
          fromCol,
          cardIndex: firstFaceUp,
          toCol,
        };
      }
    }
  }
  // 4. Waste to tableau
  if (state.waste.length > 0) {
    const card = state.waste[state.waste.length - 1];
    for (let toCol = 0; toCol < 7; toCol++) {
      if (canPlaceOnTableau(card, state.tableau[toCol])) {
        return { type: 'waste-to-tableau', toCol };
      }
    }
  }
  // 5. Draw from stock / recycle
  if (state.stock.length > 0 || state.waste.length > 0) {
    return { type: 'draw' };
  }
  return null;
}
