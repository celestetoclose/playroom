import { fr, type TranslationDict } from '../locales/fr';
import { en } from '../locales/en';
import { es } from '../locales/es';
import type { DailyChallengeSpec, GameId, Locale, PersonalBest } from '../types/playroom';
import { formatDuration, formatScore } from './scoring';

const DICTS: Record<Locale, TranslationDict> = { fr, en, es };

export function getTranslations(locale: Locale): TranslationDict {
  return DICTS[locale] ?? fr;
}

export function interpolate(
  template: string,
  params?: Record<string, string | number>,
): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    params[key] !== undefined ? String(params[key]) : `{${key}}`,
  );
}

export function formatBestLabel(
  gameId: GameId,
  best: PersonalBest | null | undefined,
  locale: Locale,
  t: TranslationDict,
): string {
  if (!best) return '—';
  if (gameId === 'blockudoku' || gameId === '2048' || gameId === 'chess') {
    return best.bestScore !== null ? formatScore(best.bestScore, locale) : '—';
  }
  if (gameId === 'solitaire' || gameId === 'sudoku') {
    return best.bestDurationSec !== null ? formatDuration(best.bestDurationSec) : '—';
  }
  return best.bestMoves !== null ? `${best.bestMoves} ${t.catalogue.movesUnit}` : '—';
}

export function formatDailyGoalText(
  spec: DailyChallengeSpec,
  locale: Locale,
  t: TranslationDict,
): string {
  if (spec.gameId === 'blockudoku' || spec.gameId === '2048') {
    return interpolate(t.games[spec.gameId].dailyGoal, {
      score: formatScore(spec.targetScore ?? 0, locale),
    });
  }
  if (spec.gameId === 'solitaire' || spec.gameId === 'sudoku') {
    return interpolate(t.games[spec.gameId].dailyGoal, {
      time: formatDuration(spec.targetDurationSec ?? 0),
    });
  }
  return interpolate(t.games.memory.dailyGoal, {
    moves: spec.targetMoves ?? 24,
  });
}

export function formatGameModeLabel(
  gameId: GameId,
  mode: string,
  t: TranslationDict,
): string {
  if (gameId === 'solitaire') {
    return mode === 'draw3' ? t.games.solitaire.draw3 : t.games.solitaire.draw1;
  }
  if (gameId === 'sudoku') {
    if (mode === 'easy') return t.games.sudoku.easy;
    if (mode === 'hard') return t.games.sudoku.hard;
    return t.games.sudoku.medium;
  }
  if (gameId === 'memory') {
    return mode === '6' ? t.games.memory.grid6Short : t.games.memory.grid4Short;
  }
  if (gameId === 'chess') {
    return mode === 'ai' ? t.games.chess.ai : t.games.chess.online;
  }
  return t.games[gameId].category;
}
