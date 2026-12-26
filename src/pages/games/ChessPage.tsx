import { Chess, type Square } from 'chess.js';
import {
  Bot,
  Check,
  Copy,
  Flag,
  Globe,
  Link2,
  RefreshCw,
  Swords,
  Wifi,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { GameShell } from '../../components/GameShell';
import { PauseModal } from '../../components/GameModals';
import { usePlayroom } from '../../context/PlayroomContext';
import {
  CHESS_UNICODE,
  chooseChessAiMove,
  getChessOutcome,
  isPromotionMove,
  type ChessColor,
  type ChessPieceSymbol,
} from '../../games/chessEngine';
import {
  createOnlineChessMatch,
  fetchChessMatch,
  joinOnlineChessMatch,
  mapChessMatch,
  resignOnlineChessMatch,
  submitOnlineChessMove,
} from '../../lib/chessRemote';
import { formatDuration } from '../../lib/scoring';
import { supabase } from '../../lib/supabase';
import type { ChessMatchRecord } from '../../types/playroom';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

type TimeControlOption = 0 | 300 | 600;

export function ChessPage() {
  const { code: routeCode } = useParams<{ code?: string }>();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const {
    t,
    profile,
    isSupabaseReady,
    completeGameSession,
    feedbackSound,
    feedbackHaptic,
  } = usePlayroom();

  const initialMode = routeCode
    ? 'online'
    : params.get('mode') === 'ai'
      ? 'ai'
      : 'lobby';

  const [viewMode, setViewMode] = useState<'lobby' | 'ai' | 'online'>(initialMode);
  const [timeControl, setTimeControl] = useState<TimeControlOption>(600);
  const [fen, setFen] = useState(() => new Chess().fen());
  const [lastMoveUci, setLastMoveUci] = useState<string | null>(null);
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{ from: Square; to: Square } | null>(
    null,
  );
  const [whiteTimeMs, setWhiteTimeMs] = useState(600_000);
  const [blackTimeMs, setBlackTimeMs] = useState(600_000);
  const [aiThinking, setAiThinking] = useState(false);
  const [paused, setPaused] = useState(false);

  // Online state
  const [match, setMatch] = useState<ChessMatchRecord | null>(null);
  const [myColor, setMyColor] = useState<ChessColor>('w');
  const [loadingMatch, setLoadingMatch] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [moveCount, setMoveCount] = useState(0);

  const submittedResultRef = useRef(false);

  const game = useMemo(() => {
    const g = new Chess();
    try {
      g.load(fen);
    } catch {
      // fallback default
    }
    return g;
  }, [fen]);

  const outcome = useMemo(() => getChessOutcome(game), [game]);
  const isFinished =
    viewMode === 'online'
      ? match?.status === 'finished' || outcome.finished
      : outcome.finished;

  const legalTargets = useMemo(() => {
    if (!selectedSquare || isFinished) return new Set<string>();
    const moves = game.moves({ square: selectedSquare, verbose: true });
    return new Set(moves.map((m) => m.to));
  }, [game, selectedSquare, isFinished]);

  // Load or join online match from route `/chess/:code`
  useEffect(() => {
    if (!routeCode) return;
    let active = true;
    setViewMode('online');
    setLoadingMatch(true);
    setOnlineError(null);

    (async () => {
      let m = await fetchChessMatch(routeCode);
      if (!active) return;
      if (!m) {
        setOnlineError(t.games.chess.matchNotFound);
        setLoadingMatch(false);
        return;
      }

      const amWhite =
        (m.whiteId && m.whiteId === profile.id) ||
        (!m.whiteId && m.whiteName === profile.displayName && m.status === 'waiting');

      if (!amWhite && m.status === 'waiting' && !m.blackName) {
        const joined = await joinOnlineChessMatch(routeCode, profile.displayName);
        if (joined) m = joined;
      }

      if (!active) return;
      setMatch(m);
      setFen(m.fen);
      setLastMoveUci(m.lastMoveUci);
      setWhiteTimeMs(m.whiteTimeMs);
      setBlackTimeMs(m.blackTimeMs);
      setTimeControl(m.timeControlSec as TimeControlOption);
      const isBlack =
        (m.blackId && m.blackId === profile.id) ||
        (!amWhite && m.blackName === profile.displayName);
      setMyColor(isBlack ? 'b' : 'w');
      setLoadingMatch(false);
    })();

    return () => {
      active = false;
    };
  }, [routeCode, profile.id, profile.displayName, t.games.chess.matchNotFound]);

  // Subscribe to Supabase Realtime for live moves
  useEffect(() => {
    if (viewMode !== 'online' || !match?.code || !supabase) return;

    const channel = supabase
      .channel(`chess:${match.code}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'chess_matches',
          filter: `code=eq.${match.code}`,
        },
        (payload) => {
          const updated = mapChessMatch(payload.new as Record<string, unknown>);
          setMatch(updated);
          setFen(updated.fen);
          setLastMoveUci(updated.lastMoveUci);
          setWhiteTimeMs(updated.whiteTimeMs);
          setBlackTimeMs(updated.blackTimeMs);
          setSelectedSquare(null);
          feedbackSound('place');
          feedbackHaptic('light');
        },
      )
      .subscribe();

    // Lightweight fallback poll every 4s in case Realtime socket reconnects
    const poll = window.setInterval(async () => {
      const fresh = await fetchChessMatch(match.code);
      if (fresh && fresh.updatedAt !== match.updatedAt) {
        setMatch(fresh);
        setFen(fresh.fen);
        setLastMoveUci(fresh.lastMoveUci);
        setWhiteTimeMs(fresh.whiteTimeMs);
        setBlackTimeMs(fresh.blackTimeMs);
      }
    }, 4000);

    return () => {
      window.clearInterval(poll);
      supabase?.removeChannel(channel);
    };
  }, [viewMode, match?.code, match?.updatedAt, feedbackSound, feedbackHaptic]);

  // Chess clocks tick
  useEffect(() => {
    if (paused || isFinished || timeControl === 0) return;
    if (viewMode === 'online' && match?.status !== 'playing') return;
    if (viewMode === 'lobby') return;

    const id = window.setInterval(() => {
      if (game.turn() === 'w') {
        setWhiteTimeMs((ms) => Math.max(0, ms - 1000));
      } else {
        setBlackTimeMs((ms) => Math.max(0, ms - 1000));
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [paused, isFinished, timeControl, viewMode, match?.status, game]);

  // Record finished session once
  useEffect(() => {
    if (!isFinished || submittedResultRef.current || viewMode === 'lobby') return;
    submittedResultRef.current = true;
    const winner = viewMode === 'online' ? match?.winner ?? outcome.winner : outcome.winner;
    const won = winner === myColor;
    feedbackSound(won ? 'win' : 'tap');
    if (won) feedbackHaptic('success');

    completeGameSession({
      gameId: 'chess',
      mode: viewMode === 'online' ? 'online' : 'ai',
      seed: match?.code || 'AI-CHESS',
      score: won ? 320 : 60,
      durationSec: Math.max(10, moveCount * 5),
      moves: moveCount,
      won,
    }).catch(() => {});
  }, [
    isFinished,
    viewMode,
    match?.winner,
    match?.code,
    outcome.winner,
    myColor,
    moveCount,
    completeGameSession,
    feedbackSound,
    feedbackHaptic,
  ]);

  // AI move in Solo mode
  useEffect(() => {
    if (viewMode !== 'ai' || isFinished || paused) return;
    if (game.turn() !== 'b') return;

    setAiThinking(true);
    const timer = window.setTimeout(() => {
      const move = chooseChessAiMove(fen, 2);
      if (move) {
        const next = new Chess(fen);
        next.move(move);
        setFen(next.fen());
        setLastMoveUci(`${move.from}${move.to}`);
        setMoveCount((c) => c + 1);
        feedbackSound(move.captured ? 'match' : 'place');
      }
      setAiThinking(false);
    }, 320);

    return () => window.clearTimeout(timer);
  }, [viewMode, isFinished, paused, game, fen, feedbackSound]);

  const executeMove = useCallback(
    async (from: Square, to: Square, promotion: ChessPieceSymbol = 'q') => {
      const next = new Chess(fen);
      let played;
      try {
        played = next.move({ from, to, promotion });
      } catch {
        return false;
      }
      if (!played) return false;

      const nextFen = next.fen();
      const uci = `${from}${to}`;
      setFen(nextFen);
      setLastMoveUci(uci);
      setSelectedSquare(null);
      setPendingPromo(null);
      setMoveCount((c) => c + 1);
      feedbackSound(played.captured ? 'match' : 'place');
      feedbackHaptic('light');

      if (viewMode === 'online' && match) {
        const nextOutcome = getChessOutcome(next);
        const updated = await submitOnlineChessMove({
          code: match.code,
          fen: nextFen,
          pgn: next.pgn(),
          turn: next.turn(),
          lastMoveUci: uci,
          whiteTimeMs,
          blackTimeMs,
          status: nextOutcome.finished ? 'finished' : 'playing',
          winner: nextOutcome.winner,
          endReason: nextOutcome.reason,
        });
        if (updated) setMatch(updated);
      }
      return true;
    },
    [fen, viewMode, match, whiteTimeMs, blackTimeMs, feedbackSound, feedbackHaptic],
  );

  function handleSquareClick(sq: Square) {
    if (isFinished || paused || aiThinking) return;
    if (viewMode === 'online' && match?.status !== 'playing') return;
    const activeTurn = game.turn();
    if (viewMode === 'ai' && activeTurn !== 'w') return;
    if (viewMode === 'online' && activeTurn !== myColor) return;

    if (selectedSquare && legalTargets.has(sq)) {
      if (isPromotionMove(game, selectedSquare, sq)) {
        setPendingPromo({ from: selectedSquare, to: sq });
        return;
      }
      executeMove(selectedSquare, sq);
      return;
    }

    const piece = game.get(sq);
    if (piece && piece.color === activeTurn) {
      setSelectedSquare(sq);
      feedbackSound('tap');
    } else {
      setSelectedSquare(null);
    }
  }

  function startSoloAi() {
    submittedResultRef.current = false;
    setMatch(null);
    setViewMode('ai');
    setMyColor('w');
    setFen(new Chess().fen());
    setLastMoveUci(null);
    setSelectedSquare(null);
    setMoveCount(0);
    setWhiteTimeMs(timeControl * 1000);
    setBlackTimeMs(timeControl * 1000);
    navigate('/play/chess?mode=ai', { replace: true });
  }

  async function startOnlineMatch(isPublicQueue: boolean) {
    if (!isSupabaseReady) {
      setOnlineError(t.league.notConfigured);
      return;
    }
    setLoadingMatch(true);
    setOnlineError(null);
    submittedResultRef.current = false;
    const created = await createOnlineChessMatch(
      profile.displayName,
      timeControl,
      isPublicQueue,
    );
    setLoadingMatch(false);
    if (!created) {
      setOnlineError(t.games.chess.onlineError);
      return;
    }
    setMatch(created);
    setFen(created.fen);
    setLastMoveUci(created.lastMoveUci);
    setWhiteTimeMs(created.whiteTimeMs);
    setBlackTimeMs(created.blackTimeMs);
    setMyColor(created.blackName === profile.displayName && created.status === 'playing' ? 'b' : 'w');
    setViewMode('online');
    navigate(`/chess/${created.code}`, { replace: true });
  }

  async function handleCopyInvite() {
    if (!match) return;
    const url = `${window.location.origin}/chess/${match.code}`;
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url).catch(() => {});
    }
    setCopiedLink(true);
    feedbackSound('match');
    window.setTimeout(() => setCopiedLink(false), 2000);
  }

  async function handleResign() {
    if (isFinished) return;
    const winner: ChessColor = myColor === 'w' ? 'b' : 'w';
    if (viewMode === 'online' && match) {
      const updated = await resignOnlineChessMatch(match.code, winner);
      if (updated) setMatch(updated);
    } else {
      setViewMode('lobby');
    }
  }

  const displayRanks = myColor === 'b' ? [...RANKS].reverse() : RANKS;
  const displayFiles = myColor === 'b' ? [...FILES].reverse() : FILES;

  const winnerLabel = useMemo(() => {
    const w = viewMode === 'online' ? match?.winner ?? outcome.winner : outcome.winner;
    if (!w) return '';
    if (w === 'draw') return t.games.chess.draw;
    return w === myColor ? t.games.chess.youWon : t.games.chess.youLost;
  }, [viewMode, match?.winner, outcome.winner, myColor, t]);

  return (
    <GameShell gameId="chess" onPause={() => setPaused(true)}>
      {viewMode === 'lobby' ? (
        <div className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-6 py-4">
          <div>
            <p className="font-mono text-xs uppercase tracking-widest text-dark-tertiary">
              06 · {t.games.chess.category}
            </p>
            <h1 className="mt-1.5 font-display text-3xl text-dark-on-surface">
              {t.games.chess.title}
            </h1>
            <p className="mt-2 text-sm text-dark-on-surface-variant">
              {t.games.chess.description}
            </p>
          </div>

          {/* Time control selector */}
          <div className="rounded-2xl border border-dark-outline-variant bg-dark-surface-low p-4">
            <p className="mb-3 font-mono text-xs uppercase tracking-wider text-dark-on-surface-variant">
              {t.games.chess.timeControl}
            </p>
            <div className="grid grid-cols-3 gap-2">
              {([300, 600, 0] as const).map((tc) => (
                <button
                  key={tc}
                  type="button"
                  onClick={() => setTimeControl(tc)}
                  className={`rounded-full py-2 text-xs font-semibold transition-colors ${
                    timeControl === tc
                      ? 'bg-dark-primary text-dark-on-primary'
                      : 'border border-dark-outline-variant bg-dark-surface-container text-dark-on-surface hover:bg-dark-surface-high'
                  }`}
                >
                  {tc === 300
                    ? t.games.chess.tc5
                    : tc === 600
                      ? t.games.chess.tc10
                      : t.games.chess.tcUnlimited}
                </button>
              ))}
            </div>
          </div>

          {onlineError ? (
            <p className="rounded-xl border border-dark-error/40 bg-dark-error/10 px-4 py-2.5 text-xs text-dark-error">
              {onlineError}
            </p>
          ) : null}

          <div className="flex flex-col gap-3">
            <button
              type="button"
              disabled={loadingMatch}
              onClick={() => startOnlineMatch(true)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-dark-primary py-3.5 text-sm font-semibold text-dark-on-primary transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <Globe className="h-4 w-4" />
              <span>{t.games.chess.quickMatch}</span>
            </button>

            <button
              type="button"
              disabled={loadingMatch}
              onClick={() => startOnlineMatch(false)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-dark-outline-variant bg-dark-surface-container py-3.5 text-sm font-semibold text-dark-on-surface transition-colors hover:bg-dark-surface-high disabled:opacity-50"
            >
              <Link2 className="h-4 w-4" />
              <span>{t.games.chess.createPrivate}</span>
            </button>

            <button
              type="button"
              onClick={startSoloAi}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-dark-outline-variant bg-dark-surface-low py-3.5 text-sm font-medium text-dark-on-surface transition-colors hover:bg-dark-surface-container"
            >
              <Bot className="h-4 w-4" />
              <span>{t.games.chess.playAi}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 lg:grid lg:grid-cols-12 lg:items-center lg:gap-10">
          {/* Board column */}
          <div className="flex w-full max-w-[min(96vw,480px)] flex-col gap-2.5 lg:col-span-7 lg:mx-auto">
            {/* Top player bar (opponent) */}
            <div className="flex items-center justify-between rounded-xl border border-dark-outline-variant bg-dark-surface-low px-4 py-2.5">
              <div className="flex items-center gap-2.5">
                <span className="h-2.5 w-2.5 rounded-full bg-dark-on-surface-variant" />
                <span className="text-sm font-semibold text-dark-on-surface">
                  {viewMode === 'ai'
                    ? 'PLAYROOM IA'
                    : myColor === 'w'
                      ? match?.blackName || t.games.chess.waitingOpponent
                      : match?.whiteName || 'Blancs'}
                </span>
                {aiThinking ? (
                  <span className="font-mono text-[11px] text-dark-tertiary">...</span>
                ) : null}
              </div>
              {timeControl > 0 ? (
                <span className="font-mono text-sm font-semibold tabular-nums text-dark-on-surface">
                  {formatDuration(
                    Math.ceil((myColor === 'w' ? blackTimeMs : whiteTimeMs) / 1000),
                  )}
                </span>
              ) : null}
            </div>

            {/* 8x8 Chessboard */}
            <div className="relative grid aspect-square w-full touch-none select-none grid-cols-8 overflow-hidden rounded-2xl border border-dark-outline-variant bg-[#121216]">
              {displayRanks.flatMap((rank, rIdx) =>
                displayFiles.map((file, cIdx) => {
                  const sq = `${file}${rank}` as Square;
                  const piece = game.get(sq);
                  const isLight = (rIdx + cIdx) % 2 === 0;
                  const isSelected = selectedSquare === sq;
                  const isLegal = legalTargets.has(sq);
                  const isLast =
                    lastMoveUci &&
                    (lastMoveUci.slice(0, 2) === sq || lastMoveUci.slice(2, 4) === sq);
                  const isKingInCheck =
                    piece?.type === 'k' && piece.color === game.turn() && game.inCheck();

                  let bg = isLight ? 'bg-[#2B2B34]' : 'bg-[#17171D]';
                  if (isLast) bg = isLight ? 'bg-[#3D3566]' : 'bg-[#2D2650]';
                  if (isSelected) bg = 'bg-dark-tertiary/45';
                  if (isKingInCheck) bg = 'bg-dark-error/45';

                  return (
                    <button
                      key={sq}
                      type="button"
                      onClick={() => handleSquareClick(sq)}
                      aria-label={sq}
                      className={`relative flex aspect-square items-center justify-center transition-colors ${bg}`}
                    >
                      {piece ? (
                        <span
                          className={`text-[30px] leading-none sm:text-[38px] ${
                            piece.color === 'w'
                              ? 'text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]'
                              : 'text-[#09090B] drop-shadow-[0_0_2px_rgba(255,255,255,0.65)]'
                          }`}
                        >
                          {CHESS_UNICODE[piece.color][piece.type]}
                        </span>
                      ) : null}

                      {isLegal ? (
                        piece ? (
                          <span className="pointer-events-none absolute inset-1 rounded-full border-2 border-dark-tertiary/85" />
                        ) : (
                          <span className="pointer-events-none h-3 w-3 rounded-full bg-dark-tertiary/75" />
                        )
                      ) : null}
                    </button>
                  );
                }),
              )}
            </div>

            {/* Bottom player bar (me) */}
            <div className="flex items-center justify-between rounded-xl border border-dark-outline-variant bg-dark-surface-low px-4 py-2.5">
              <div className="flex items-center gap-2.5">
                <span className="h-2.5 w-2.5 rounded-full bg-dark-primary" />
                <span className="text-sm font-semibold text-dark-on-surface">
                  {profile.displayName}
                </span>
                <span className="font-mono text-[11px] text-dark-on-surface-variant">
                  ({myColor === 'w' ? t.games.chess.white : t.games.chess.black})
                </span>
              </div>
              {timeControl > 0 ? (
                <span className="font-mono text-sm font-semibold tabular-nums text-dark-on-surface">
                  {formatDuration(
                    Math.ceil((myColor === 'w' ? whiteTimeMs : blackTimeMs) / 1000),
                  )}
                </span>
              ) : null}
            </div>
          </div>

          {/* Right / Bottom info panel */}
          <aside className="flex w-full max-w-[min(96vw,480px)] flex-col gap-3 lg:col-span-5 lg:max-w-none">
            {viewMode === 'online' && match ? (
              <div className="rounded-2xl border border-dark-outline-variant bg-dark-surface-low p-4">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs text-dark-tertiary">
                    <Wifi className="h-3.5 w-3.5" />
                    {match.code}
                  </span>
                  <span className="font-mono text-xs text-dark-on-surface-variant">
                    {match.status === 'waiting'
                      ? t.games.chess.waitingOpponent
                      : match.status === 'finished'
                        ? winnerLabel
                        : game.turn() === myColor
                          ? t.games.chess.yourTurn
                          : t.games.chess.opponentTurn}
                  </span>
                </div>

                {match.status === 'waiting' ? (
                  <button
                    type="button"
                    onClick={handleCopyInvite}
                    className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-full bg-dark-primary py-2.5 text-xs font-semibold text-dark-on-primary"
                  >
                    {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>
                      {copiedLink ? t.common.copied : t.games.chess.copyInviteLink}
                    </span>
                  </button>
                ) : null}
              </div>
            ) : null}

            {isFinished ? (
              <div className="rounded-2xl border border-dark-tertiary/40 bg-dark-tertiary/10 p-4 text-center">
                <p className="font-display text-xl text-dark-on-surface">{winnerLabel}</p>
                <button
                  type="button"
                  onClick={() => {
                    submittedResultRef.current = false;
                    setViewMode('lobby');
                    navigate('/play/chess', { replace: true });
                  }}
                  className="mt-3 inline-flex items-center gap-2 rounded-full bg-dark-primary px-5 py-2 text-xs font-semibold text-dark-on-primary"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>{t.gameHud.playAgain}</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleResign}
                  className="inline-flex items-center justify-center gap-1.5 rounded-full border border-dark-outline-variant bg-dark-surface-low py-2.5 text-xs font-semibold text-dark-on-surface-variant hover:text-dark-on-surface"
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>{t.games.chess.resign}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setViewMode('lobby');
                    navigate('/play/chess', { replace: true });
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-full border border-dark-outline-variant bg-dark-surface-low py-2.5 text-xs font-semibold text-dark-on-surface hover:bg-dark-surface-container"
                >
                  <Swords className="h-3.5 w-3.5" />
                  <span>{t.games.chess.newMatch}</span>
                </button>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Pawn promotion picker */}
      {pendingPromo ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-5">
          <div className="rounded-2xl border border-dark-outline-variant bg-dark-surface-low p-5">
            <p className="mb-3 text-center font-mono text-xs uppercase tracking-wider text-dark-on-surface-variant">
              {t.games.chess.promotion}
            </p>
            <div className="flex gap-3">
              {(['q', 'r', 'b', 'n'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => executeMove(pendingPromo.from, pendingPromo.to, p)}
                  className="flex h-14 w-14 items-center justify-center rounded-xl border border-dark-outline-variant bg-dark-surface-container text-3xl text-white hover:border-dark-primary"
                >
                  {CHESS_UNICODE[myColor][p]}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      <PauseModal
        open={paused}
        gameId="chess"
        onResume={() => setPaused(false)}
        onRestart={() => {
          setPaused(false);
          setViewMode('lobby');
          navigate('/play/chess', { replace: true });
        }}
      />
    </GameShell>
  );
}
