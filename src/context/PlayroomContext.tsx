import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type {
  Division,
  DuelRecord,
  GameId,
  GameMode,
  GameResultInput,
  LeaderboardEntry,
  PersonalBest,
  PlayerProfile,
  SessionRecord,
  UserSettings,
} from '../types/playroom';
import { getTranslations } from '../lib/i18n';
import type { TranslationDict } from '../locales/fr';
import {
  applySessionToBests,
  clearLocalRecords,
  loadDailyProgress,
  loadGuestProfile,
  loadLocalDuels,
  loadPersonalBests,
  loadSessions,
  loadSettings,
  loadSyncQueue,
  recordDailyCompletion,
  saveGuestProfile,
  savePersonalBests,
  saveSessions,
  saveSettings,
  upsertLocalDuel,
  type DailyProgressState,
} from '../lib/storage';
import {
  computeLeaguePoints,
  getDivisionFromPoints,
  getInitials,
} from '../lib/scoring';
import {
  evaluateDailyObjective,
  getDailyChallenge,
  getUtcDateKey,
  getWeekStartUtcKey,
} from '../lib/daily';
import { generateDuelCode, generateRandomSeed } from '../lib/prng';
import { playSound, triggerHaptic, type HapticType, type SoundType } from '../lib/audio';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  claimGuestSessionsRemote,
  createRemoteDuel,
  enqueueSyncItem,
  fetchRemoteBests,
  fetchRemoteDuelByCode,
  fetchRemoteDuelsForUser,
  fetchRemoteProfile,
  fetchRemoteSessions,
  fetchWeeklyLeaderboard,
  flushSyncQueue,
  pushDuelResultToRemote,
  pushSessionToRemote,
  updateRemoteProfile,
} from '../lib/sync';

export interface CompleteSessionOutcome {
  session: SessionRecord;
  isNewBest: boolean;
  dailyValidated: boolean;
  leaguePoints: number;
  duel?: DuelRecord | null;
}

interface PlayroomContextValue {
  settings: UserSettings;
  updateSettings: (patch: Partial<UserSettings>) => void;
  t: TranslationDict;
  profile: PlayerProfile;
  isAuthenticated: boolean;
  isSupabaseReady: boolean;
  isOnline: boolean;
  pendingSyncCount: number;
  bests: PersonalBest[];
  sessions: SessionRecord[];
  dailyProgress: DailyProgressState;
  duels: DuelRecord[];
  weeklyPoints: number;
  division: Division;
  feedbackSound: (type: SoundType) => void;
  feedbackHaptic: (type: HapticType) => void;
  completeGameSession: (input: GameResultInput) => Promise<CompleteSessionOutcome>;
  createDuel: (params: {
    gameId: GameId;
    mode: GameMode;
    seed?: string;
    score?: number | null;
    durationSec?: number | null;
    moves?: number | null;
    won?: boolean | null;
  }) => Promise<DuelRecord>;
  getDuel: (code: string) => Promise<DuelRecord | null>;
  loadLeaderboard: (
    scope: 'global' | 'friends',
    gameId: 'all' | GameId,
  ) => Promise<LeaderboardEntry[]>;
  updateProfile: (patch: { displayName?: string; isPublic?: boolean }) => Promise<void>;
  resetLocalData: () => void;
  refreshRemoteData: () => Promise<void>;
  signOut: () => Promise<void>;
}

const PlayroomContext = createContext<PlayroomContextValue | null>(null);

function makeClientSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `pr-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function PlayroomProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<UserSettings>(() => loadSettings());
  const [bests, setBests] = useState<PersonalBest[]>(() => loadPersonalBests());
  const [sessions, setSessions] = useState<SessionRecord[]>(() => loadSessions());
  const [dailyProgress, setDailyProgress] = useState<DailyProgressState>(() =>
    loadDailyProgress(),
  );
  const [duels, setDuels] = useState<DuelRecord[]>(() => loadLocalDuels());
  const [profile, setProfile] = useState<PlayerProfile>(() =>
    loadGuestProfile(loadSettings().locale),
  );
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [pendingSyncCount, setPendingSyncCount] = useState(() => loadSyncQueue().length);

  const t = useMemo(() => getTranslations(settings.locale), [settings.locale]);

  // Apply accessibility attributes and document language
  useEffect(() => {
    const root = document.documentElement;
    root.lang = settings.locale;
    root.dataset.reducedMotion = settings.reducedMotion ? 'true' : 'false';
    root.dataset.highContrast = settings.highContrast ? 'true' : 'false';
  }, [settings.locale, settings.reducedMotion, settings.highContrast]);

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const feedbackSound = useCallback(
    (type: SoundType) => playSound(type, settings.soundEnabled),
    [settings.soundEnabled],
  );

  const feedbackHaptic = useCallback(
    (type: HapticType) => triggerHaptic(type, settings.hapticsEnabled),
    [settings.hapticsEnabled],
  );

  const loadRemoteUserState = useCallback(
    async (userId: string, email?: string, importGuest = false) => {
      if (!supabase) return;
      if (importGuest) {
        const localSessions = loadSessions().filter((s) => !s.synced);
        if (localSessions.length > 0) {
          await claimGuestSessionsRemote(localSessions);
        }
      }
      const remaining = await flushSyncQueue();
      setPendingSyncCount(remaining);

      const [remoteProfile, remoteBests, remoteSessions, remoteDuels] = await Promise.all([
        fetchRemoteProfile(userId, email),
        fetchRemoteBests(userId),
        fetchRemoteSessions(userId),
        fetchRemoteDuelsForUser(userId),
      ]);

      if (remoteProfile) {
        setProfile(remoteProfile);
      }
      if (remoteBests.length > 0) {
        setBests(remoteBests);
        savePersonalBests(remoteBests);
      }
      if (remoteSessions.length > 0) {
        setSessions(remoteSessions);
        saveSessions(remoteSessions);
      }
      if (remoteDuels.length > 0) {
        setDuels((prev) => {
          const map = new Map<string, DuelRecord>();
          for (const d of [...remoteDuels, ...prev]) {
            if (!map.has(d.code)) map.set(d.code, d);
          }
          return Array.from(map.values());
        });
      }
    },
    [],
  );

  const refreshRemoteData = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase.auth.getSession();
    if (data.session?.user) {
      await loadRemoteUserState(data.session.user.id, data.session.user.email, false);
    }
  }, [loadRemoteUserState]);

  // Listen to Supabase Auth state
  useEffect(() => {
    if (!supabase) return;
    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      if (data.session?.user) {
        setIsAuthenticated(true);
        loadRemoteUserState(data.session.user.id, data.session.user.email, false).catch(
          () => {},
        );
      }
    });

    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (session?.user) {
        setIsAuthenticated(true);
        const shouldImport = event === 'SIGNED_IN';
        loadRemoteUserState(session.user.id, session.user.email, shouldImport).catch(
          () => {},
        );
      } else {
        setIsAuthenticated(false);
        setProfile(loadGuestProfile(loadSettings().locale));
      }
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, [loadRemoteUserState]);

  // Online / offline sync watcher
  useEffect(() => {
    const handleOnline = async () => {
      setIsOnline(true);
      if (supabase && isAuthenticated) {
        const remaining = await flushSyncQueue();
        setPendingSyncCount(remaining);
      }
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [isAuthenticated]);

  const weeklyPoints = useMemo(() => {
    const weekStart = getWeekStartUtcKey();
    return sessions
      .filter((s) => s.playedAt.slice(0, 10) >= weekStart)
      .reduce((acc, s) => acc + (s.leaguePoints || 0), 0);
  }, [sessions]);

  const division = useMemo(() => getDivisionFromPoints(weeklyPoints), [weeklyPoints]);

  const completeGameSession = useCallback(
    async (input: GameResultInput): Promise<CompleteSessionOutcome> => {
      const todayKey = getUtcDateKey();
      let dailyValidated = false;
      let dailyDate = input.dailyDate;

      if (input.isDaily) {
        const spec = getDailyChallenge(input.dailyDate || todayKey);
        dailyDate = spec.dateKey;
        dailyValidated = evaluateDailyObjective(spec, input);
        if (dailyValidated) {
          const updatedDaily = recordDailyCompletion(spec.dateKey);
          setDailyProgress(updatedDaily);
          setProfile((prev) => ({
            ...prev,
            currentStreak: updatedDaily.currentStreak,
            bestStreak: updatedDaily.bestStreak,
            lastDailyDate: updatedDaily.lastDailyDate,
          }));
        }
      }

      const leaguePoints = computeLeaguePoints(input, dailyValidated);
      const clientSessionId = makeClientSessionId();
      const playedAt = new Date().toISOString();

      const session: SessionRecord = {
        ...input,
        dailyDate,
        dailyValidated,
        clientSessionId,
        leaguePoints,
        playedAt,
        synced: false,
      };

      const { updated: updatedBests, isNewBest } = applySessionToBests(bests, session);
      setBests(updatedBests);

      const nextSessions = [session, ...sessions].slice(0, 120);
      setSessions(nextSessions);
      saveSessions(nextSessions);

      // Handle duel submission if playing a duel link
      let duelOutcome: DuelRecord | null = null;
      if (input.duelCode) {
        const duelPayload = {
          code: input.duelCode,
          playerName: profile.displayName,
          score: input.score,
          durationSec: Math.max(1, input.durationSec),
          moves: input.moves,
          won: input.won,
        };
        if (supabase && navigator.onLine) {
          duelOutcome = await pushDuelResultToRemote(duelPayload);
        }
        if (duelOutcome) {
          setDuels(upsertLocalDuel(duelOutcome));
        } else {
          // Update local duel fallback
          const localList = loadLocalDuels();
          const found = localList.find((d) => d.code === input.duelCode);
          if (found) {
            const isCreator =
              found.creatorScore === null &&
              (!found.creatorId || found.creatorId === profile.id);
            const updatedDuel: DuelRecord = isCreator
              ? {
                  ...found,
                  creatorScore: input.score,
                  creatorDurationSec: Math.max(1, input.durationSec),
                  creatorMoves: input.moves,
                  creatorWon: input.won,
                  creatorSubmittedAt: playedAt,
                  status: found.challengerScore !== null ? 'completed' : 'active',
                }
              : {
                  ...found,
                  challengerId: profile.id,
                  challengerName: profile.displayName,
                  challengerScore: input.score,
                  challengerDurationSec: Math.max(1, input.durationSec),
                  challengerMoves: input.moves,
                  challengerWon: input.won,
                  challengerSubmittedAt: playedAt,
                  status: found.creatorScore !== null ? 'completed' : 'active',
                };
            duelOutcome = updatedDuel;
            setDuels(upsertLocalDuel(updatedDuel));
          }
          if (supabase) {
            const q = enqueueSyncItem({
              id: `duel-${input.duelCode}-${clientSessionId}`,
              type: 'duel_result',
              payload: duelPayload,
            });
            setPendingSyncCount(q.length);
          }
        }
      }

      // Sync session to Supabase if signed in & online, else queue if signed in
      if (supabase && isAuthenticated) {
        if (navigator.onLine) {
          const ok = await pushSessionToRemote(session);
          if (ok) {
            session.synced = true;
            const marked = nextSessions.map((s) =>
              s.clientSessionId === clientSessionId ? { ...s, synced: true } : s,
            );
            setSessions(marked);
            saveSessions(marked);
          } else {
            const q = enqueueSyncItem({
              id: clientSessionId,
              type: 'session',
              payload: session as unknown as Record<string, unknown>,
            });
            setPendingSyncCount(q.length);
          }
        } else {
          const q = enqueueSyncItem({
            id: clientSessionId,
            type: 'session',
            payload: session as unknown as Record<string, unknown>,
          });
          setPendingSyncCount(q.length);
        }
      }

      return {
        session,
        isNewBest,
        dailyValidated,
        leaguePoints,
        duel: duelOutcome,
      };
    },
    [bests, sessions, profile.displayName, profile.id, isAuthenticated],
  );

  const createDuel = useCallback(
    async (params: {
      gameId: GameId;
      mode: GameMode;
      seed?: string;
      score?: number | null;
      durationSec?: number | null;
      moves?: number | null;
      won?: boolean | null;
    }): Promise<DuelRecord> => {
      const code = generateDuelCode(params.gameId);
      const seed = params.seed || generateRandomSeed(params.gameId.slice(0, 2).toUpperCase());

      if (supabase && navigator.onLine) {
        const remote = await createRemoteDuel({
          code,
          gameId: params.gameId,
          mode: params.mode,
          seed,
          creatorName: profile.displayName,
          score: params.score ?? null,
          durationSec: params.durationSec ?? null,
          moves: params.moves ?? null,
          won: params.won ?? null,
        });
        if (remote) {
          setDuels(upsertLocalDuel(remote));
          return remote;
        }
      }

      const hasScore = params.score !== undefined && params.score !== null;
      const local: DuelRecord = {
        code,
        gameId: params.gameId,
        mode: params.mode,
        seed,
        creatorId: profile.isGuest ? null : profile.id,
        creatorName: profile.displayName,
        creatorScore: hasScore ? (params.score ?? null) : null,
        creatorDurationSec: hasScore ? (params.durationSec ?? null) : null,
        creatorMoves: hasScore ? (params.moves ?? null) : null,
        creatorWon: hasScore ? (params.won ?? null) : null,
        creatorSubmittedAt: hasScore ? new Date().toISOString() : null,
        challengerId: null,
        challengerName: null,
        challengerScore: null,
        challengerDurationSec: null,
        challengerMoves: null,
        challengerWon: null,
        challengerSubmittedAt: null,
        status: hasScore ? 'active' : 'open',
        createdAt: new Date().toISOString(),
      };
      setDuels(upsertLocalDuel(local));
      return local;
    },
    [profile.displayName, profile.id, profile.isGuest],
  );

  const getDuel = useCallback(async (code: string): Promise<DuelRecord | null> => {
    const normalized = code.trim().toUpperCase();
    if (supabase && navigator.onLine) {
      const remote = await fetchRemoteDuelByCode(normalized);
      if (remote) {
        setDuels(upsertLocalDuel(remote));
        return remote;
      }
    }
    const local = loadLocalDuels().find((d) => d.code.toUpperCase() === normalized);
    return local ?? null;
  }, []);

  const loadLeaderboard = useCallback(
    async (
      scope: 'global' | 'friends',
      gameId: 'all' | GameId,
    ): Promise<LeaderboardEntry[]> => {
      if (!supabase) return [];
      return fetchWeeklyLeaderboard(scope, gameId);
    },
    [],
  );

  const updateProfile = useCallback(
    async (patch: { displayName?: string; isPublic?: boolean }) => {
      const nextName = (patch.displayName ?? profile.displayName).trim() || profile.displayName;
      const nextPublic = patch.isPublic ?? profile.isPublic;
      const updated: PlayerProfile = {
        ...profile,
        displayName: nextName,
        initials: getInitials(nextName),
        isPublic: nextPublic,
        preferredLocale: settings.locale,
      };
      setProfile(updated);
      if (profile.isGuest) {
        saveGuestProfile(updated);
      } else if (supabase && navigator.onLine) {
        await updateRemoteProfile({
          displayName: nextName,
          isPublic: nextPublic,
          preferredLocale: settings.locale,
        });
      }
    },
    [profile, settings.locale],
  );

  const resetLocalData = useCallback(() => {
    clearLocalRecords();
    setBests([]);
    setSessions([]);
    setDailyProgress({
      completedDates: [],
      currentStreak: 0,
      bestStreak: 0,
      lastDailyDate: null,
    });
    setDuels([]);
    setPendingSyncCount(0);
  }, []);

  const signOut = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setIsAuthenticated(false);
    setProfile(loadGuestProfile(settings.locale));
  }, [settings.locale]);

  const value: PlayroomContextValue = {
    settings,
    updateSettings,
    t,
    profile,
    isAuthenticated,
    isSupabaseReady: isSupabaseConfigured,
    isOnline,
    pendingSyncCount,
    bests,
    sessions,
    dailyProgress,
    duels,
    weeklyPoints,
    division,
    feedbackSound,
    feedbackHaptic,
    completeGameSession,
    createDuel,
    getDuel,
    loadLeaderboard,
    updateProfile,
    resetLocalData,
    refreshRemoteData,
    signOut,
  };

  return <PlayroomContext.Provider value={value}>{children}</PlayroomContext.Provider>;
}

export function usePlayroom(): PlayroomContextValue {
  const ctx = useContext(PlayroomContext);
  if (!ctx) throw new Error('usePlayroom must be used inside PlayroomProvider');
  return ctx;
}
