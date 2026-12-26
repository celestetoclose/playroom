import { Check, Copy, Search, Swords, UserPlus, Users, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { usePlayroom } from '../context/PlayroomContext';
import {
  addFriendByCodeRemote,
  fetchFriendsAndRequests,
  respondFriendRequestRemote,
  searchPlayersRemote,
  sendFriendRequestRemote,
  type FriendsStatePayload,
  type PlayerSearchResult,
} from '../lib/friends';
import { interpolate } from '../lib/i18n';

export function FriendsCard() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { t, isAuthenticated, isSupabaseReady, feedbackSound } = usePlayroom();

  const [data, setData] = useState<FriendsStatePayload>({
    myFriendCode: '',
    friends: [],
    incoming: [],
  });
  const [codeInput, setCodeInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PlayerSearchResult[]>([]);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!isAuthenticated || !isSupabaseReady) return;
    const res = await fetchFriendsAndRequests();
    if (res) setData(res);
  }, [isAuthenticated, isSupabaseReady]);

  useEffect(() => {
    reload();
  }, [reload]);

  // Auto-add friend if opened via `/league?addFriend=PR-XXXX`
  useEffect(() => {
    const addCode = params.get('addFriend');
    if (!addCode || !isAuthenticated || !isSupabaseReady) return;
    addFriendByCodeRemote(addCode).then((res) => {
      if (res.ok) {
        setFeedback(t.friends.added);
        reload();
      }
      const next = new URLSearchParams(params);
      next.delete('addFriend');
      setParams(next, { replace: true });
    });
  }, [params, setParams, isAuthenticated, isSupabaseReady, reload, t.friends.added]);

  useEffect(() => {
    if (!isAuthenticated || searchQuery.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      const results = await searchPlayersRemote(searchQuery);
      setSearchResults(results);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [searchQuery, isAuthenticated]);

  async function handleAddByCode(e: React.FormEvent) {
    e.preventDefault();
    if (!codeInput.trim()) return;
    setError(null);
    setFeedback(null);
    const res = await addFriendByCodeRemote(codeInput);
    if (res.ok) {
      setCodeInput('');
      setFeedback(t.friends.added);
      feedbackSound('match');
      reload();
    } else {
      setError(t.friends.codeNotFound);
    }
  }

  async function handleCopyMyLink() {
    if (!data.myFriendCode) return;
    const url = `${window.location.origin}/league?addFriend=${encodeURIComponent(data.myFriendCode)}`;
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url).catch(() => {});
    }
    setCopiedInvite(true);
    feedbackSound('tap');
    window.setTimeout(() => setCopiedInvite(false), 2000);
  }

  async function handleSendRequest(userId: string) {
    const status = await sendFriendRequestRemote(userId);
    if (status) {
      setFeedback(status === 'accepted' ? t.friends.added : t.friends.requestSent);
      feedbackSound('match');
      setSearchResults((prev) =>
        prev.map((p) =>
          p.userId === userId
            ? {
                ...p,
                isFriend: status === 'accepted' || status === 'already_friends',
                hasPendingRequest: status === 'pending',
              }
            : p,
        ),
      );
      reload();
    }
  }

  async function handleRespond(requestId: string, accept: boolean) {
    const ok = await respondFriendRequestRemote(requestId, accept);
    if (ok) {
      feedbackSound(accept ? 'match' : 'tap');
      reload();
    }
  }

  return (
    <section className="rounded-[20px] border border-dark-outline-variant bg-dark-surface-low p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <Users className="h-5 w-5 text-dark-tertiary" />
          <h2 className="font-display text-2xl text-dark-on-surface">
            {t.friends.title}
          </h2>
        </div>

        {isAuthenticated && data.myFriendCode ? (
          <button
            type="button"
            onClick={handleCopyMyLink}
            className="inline-flex items-center gap-2 rounded-full border border-dark-outline-variant bg-dark-surface px-3.5 py-1.5 font-mono text-xs text-dark-on-surface transition-colors hover:border-dark-primary"
          >
            <span className="text-dark-on-surface-variant">{t.friends.myCode}:</span>
            <strong>{data.myFriendCode}</strong>
            {copiedInvite ? (
              <Check className="h-3.5 w-3.5 text-dark-tertiary" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-dark-on-surface-variant" />
            )}
          </button>
        ) : null}
      </div>

      {!isAuthenticated ? (
        <p className="mt-3 text-sm text-dark-on-surface-variant">
          {t.friends.signInRequired}
        </p>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Add by code & search by username */}
          <div className="flex flex-col gap-3 lg:col-span-6">
            <form onSubmit={handleAddByCode} className="flex gap-2">
              <input
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder={t.friends.addByCodePlaceholder}
                className="h-10 min-w-0 flex-1 rounded-full border border-dark-outline-variant bg-dark-surface px-4 font-mono text-xs text-dark-on-surface placeholder:text-dark-on-surface-variant focus:border-dark-primary focus:outline-none"
              />
              <button
                type="submit"
                className="shrink-0 rounded-full bg-dark-primary px-4 py-2 text-xs font-semibold text-dark-on-primary transition-opacity hover:opacity-90"
              >
                {t.friends.addByCodeBtn}
              </button>
            </form>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-dark-on-surface-variant" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.friends.searchPlaceholder}
                className="h-10 w-full rounded-full border border-dark-outline-variant bg-dark-surface pl-10 pr-4 text-xs text-dark-on-surface placeholder:text-dark-on-surface-variant focus:border-dark-primary focus:outline-none"
              />
            </div>

            {feedback ? (
              <p className="text-xs text-dark-tertiary">{feedback}</p>
            ) : null}
            {error ? <p className="text-xs text-dark-error">{error}</p> : null}

            {searchResults.length > 0 ? (
              <ul className="divide-y divide-dark-outline-variant overflow-hidden rounded-xl border border-dark-outline-variant bg-dark-surface">
                {searchResults.map((p) => (
                  <li
                    key={p.userId}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-dark-surface-container font-mono text-[11px] font-semibold">
                        {p.initials}
                      </span>
                      <span className="truncate text-xs font-medium text-dark-on-surface">
                        {p.displayName}
                      </span>
                    </div>
                    {p.isFriend ? (
                      <span className="font-mono text-[11px] text-dark-tertiary">
                        {t.friends.alreadyFriend}
                      </span>
                    ) : p.hasPendingRequest ? (
                      <span className="font-mono text-[11px] text-dark-on-surface-variant">
                        {t.friends.pending}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleSendRequest(p.userId)}
                        className="inline-flex items-center gap-1 rounded-full bg-dark-primary px-3 py-1 text-[11px] font-semibold text-dark-on-primary"
                      >
                        <UserPlus className="h-3 w-3" />
                        <span>{t.friends.addByCodeBtn}</span>
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ) : null}

            {data.incoming.length > 0 ? (
              <div className="mt-1">
                <p className="mb-2 font-mono text-[11px] uppercase tracking-wider text-dark-tertiary">
                  {t.friends.requestsTitle}
                </p>
                <ul className="flex flex-col gap-2">
                  {data.incoming.map((req) => (
                    <li
                      key={req.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-dark-tertiary/30 bg-dark-surface px-3.5 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-dark-tertiary/15 font-mono text-[11px] font-semibold text-dark-tertiary">
                          {req.senderInitials}
                        </span>
                        <span className="truncate text-xs font-semibold text-dark-on-surface">
                          {req.senderName}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleRespond(req.id, true)}
                          className="rounded-full bg-dark-primary px-3 py-1 text-[11px] font-semibold text-dark-on-primary"
                        >
                          {t.friends.accept}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRespond(req.id, false)}
                          aria-label={t.friends.decline}
                          className="flex h-7 w-7 items-center justify-center rounded-full border border-dark-outline-variant text-dark-on-surface-variant hover:text-dark-on-surface"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>

          {/* Friends list */}
          <div className="lg:col-span-6">
            <p className="mb-2.5 font-mono text-[11px] uppercase tracking-wider text-dark-on-surface-variant">
              {interpolate(t.friends.listTitle, { count: data.friends.length })}
            </p>
            {data.friends.length === 0 ? (
              <div className="rounded-xl border border-dark-outline-variant bg-dark-surface p-5 text-center text-xs text-dark-on-surface-variant">
                {t.friends.empty}
              </div>
            ) : (
              <ul className="divide-y divide-dark-outline-variant overflow-hidden rounded-xl border border-dark-outline-variant bg-dark-surface">
                {data.friends.map((f) => (
                  <li
                    key={f.userId}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-dark-surface-container font-mono text-xs font-semibold">
                        {f.initials}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-dark-on-surface">
                          {f.displayName}
                        </p>
                        <p className="font-mono text-[11px] text-dark-on-surface-variant">
                          {interpolate(t.league.streakShort, { count: f.currentStreak })}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/play/chess')}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-dark-outline-variant bg-dark-surface-container px-3 py-1.5 text-xs font-semibold text-dark-on-surface transition-colors hover:bg-dark-surface-high"
                    >
                      <Swords className="h-3.5 w-3.5 text-dark-tertiary" />
                      <span>{t.friends.challengeChess}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
