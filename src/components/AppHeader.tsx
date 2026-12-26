import { ArrowLeft, Search, Settings, Trophy, User, WifiOff, CloudUpload } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { BrandMark } from './BrandMark';
import { usePlayroom } from '../context/PlayroomContext';
import { interpolate } from '../lib/i18n';

interface AppHeaderProps {
  title?: string;
  showBack?: boolean;
  backTo?: string;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  showSearch?: boolean;
  onToggleMobileSearch?: () => void;
  rightAction?: React.ReactNode;
}

export function AppHeader({
  title,
  showBack = false,
  backTo = '/',
  searchValue = '',
  onSearchChange,
  showSearch = false,
  onToggleMobileSearch,
  rightAction,
}: AppHeaderProps) {
  const { t, profile, division, isOnline, pendingSyncCount } = usePlayroom();
  const location = useLocation();
  const navigate = useNavigate();

  const path = location.pathname;
  const isCatalogue = path === '/' || path.startsWith('/games/');
  const isLeague = path.startsWith('/league') || path.startsWith('/duel/');
  const isProfile = path.startsWith('/profile') || path.startsWith('/settings');

  const statusPill = !isOnline ? (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-dark-outline-variant bg-dark-surface-container px-2.5 py-1 text-xs font-medium text-dark-error">
      <WifiOff className="h-3.5 w-3.5" />
      <span className="hidden sm:inline">{t.app.offline}</span>
    </span>
  ) : pendingSyncCount > 0 ? (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-dark-outline-variant bg-dark-surface-container px-2.5 py-1 text-xs font-medium text-dark-tertiary">
      <CloudUpload className="h-3.5 w-3.5" />
      <span className="hidden sm:inline">
        {interpolate(t.app.syncPending, { count: pendingSyncCount })}
      </span>
    </span>
  ) : null;

  return (
    <header className="sticky top-0 z-30 border-b border-dark-outline-variant bg-dark-surface/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3.5 lg:px-8 lg:py-4">
        {/* Left side */}
        <div className="flex min-w-0 items-center gap-3 lg:gap-8">
          {showBack ? (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => (backTo ? navigate(backTo) : navigate(-1))}
                aria-label={t.nav.back}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-dark-outline-variant bg-dark-surface-low text-dark-on-surface transition-colors hover:bg-dark-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              {title ? (
                <span className="truncate font-display text-base uppercase tracking-wide text-dark-on-surface lg:hidden">
                  {title}
                </span>
              ) : null}
            </div>
          ) : null}

          <Link
            to="/"
            className={`${showBack ? 'hidden lg:flex' : 'flex'} items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary`}
          >
            <BrandMark size="md" />
            <span className="font-display text-lg tracking-wider text-dark-on-surface">
              {t.app.name}
            </span>
          </Link>

          {/* Desktop nav tabs */}
          <nav
            className="hidden items-center gap-6 lg:flex"
            aria-label={t.app.name}
          >
            <Link
              to="/"
              className={`relative py-1 text-sm font-medium transition-colors ${
                isCatalogue
                  ? 'text-dark-primary'
                  : 'text-dark-on-surface-variant hover:text-dark-on-surface'
              }`}
            >
              {t.nav.catalogue}
              {isCatalogue ? (
                <span className="absolute -bottom-[17px] left-0 right-0 h-[2px] bg-dark-primary" />
              ) : null}
            </Link>
            <Link
              to="/league"
              className={`relative py-1 text-sm font-medium transition-colors ${
                isLeague
                  ? 'text-dark-primary'
                  : 'text-dark-on-surface-variant hover:text-dark-on-surface'
              }`}
            >
              {t.nav.league}
              {isLeague ? (
                <span className="absolute -bottom-[17px] left-0 right-0 h-[2px] bg-dark-primary" />
              ) : null}
            </Link>
            <Link
              to="/profile"
              className={`relative py-1 text-sm font-medium transition-colors ${
                isProfile
                  ? 'text-dark-primary'
                  : 'text-dark-on-surface-variant hover:text-dark-on-surface'
              }`}
            >
              {t.nav.profile}
              {isProfile ? (
                <span className="absolute -bottom-[17px] left-0 right-0 h-[2px] bg-dark-primary" />
              ) : null}
            </Link>
          </nav>
        </div>

        {/* Right side */}
        <div className="flex items-center gap-2.5">
          {statusPill}

          {showSearch && onSearchChange ? (
            <div className="relative hidden lg:block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dark-on-surface-variant" />
              <input
                type="search"
                value={searchValue}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={t.nav.searchPlaceholder}
                className="h-9 w-56 rounded-full border border-dark-outline-variant bg-dark-surface-low pl-9 pr-3.5 text-sm text-dark-on-surface placeholder:text-dark-on-surface-variant focus:border-dark-primary focus:outline-none"
              />
            </div>
          ) : (
            <Link
              to="/league"
              className="hidden items-center gap-2 rounded-full border border-dark-outline-variant bg-dark-surface-low px-3.5 py-1.5 font-mono text-xs font-medium text-dark-tertiary transition-colors hover:border-dark-outline lg:inline-flex"
            >
              <span>
                {interpolate(t.league.streakShort, { count: profile.currentStreak })}
              </span>
              <span className="text-dark-outline">·</span>
              <span>{t.divisions[division]}</span>
            </Link>
          )}

          {showSearch && onToggleMobileSearch ? (
            <button
              type="button"
              onClick={onToggleMobileSearch}
              aria-label={t.nav.searchPlaceholder}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-dark-outline-variant bg-dark-surface-low text-dark-on-surface transition-colors hover:bg-dark-surface-container lg:hidden"
            >
              <Search className="h-4 w-4" />
            </button>
          ) : null}

          {rightAction ? (
            rightAction
          ) : (
            <>
              <Link
                to="/league"
                aria-label={t.nav.league}
                className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors lg:hidden ${
                  isLeague
                    ? 'border-dark-primary bg-dark-primary text-dark-on-primary'
                    : 'border-dark-outline-variant bg-dark-surface-low text-dark-on-surface hover:bg-dark-surface-container'
                }`}
              >
                <Trophy className="h-4 w-4" />
              </Link>
              {path === '/profile' ? (
                <Link
                  to="/settings"
                  aria-label={t.nav.settings}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-dark-outline-variant bg-dark-surface-low text-dark-on-surface transition-colors hover:bg-dark-surface-container"
                >
                  <Settings className="h-4 w-4" />
                </Link>
              ) : (
                <Link
                  to="/profile"
                  aria-label={t.nav.profile}
                  className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
                    isProfile
                      ? 'border-dark-primary bg-dark-primary text-dark-on-primary'
                      : 'border-dark-outline-variant bg-dark-surface-low text-dark-on-surface hover:bg-dark-surface-container'
                  }`}
                >
                  <User className="h-4 w-4" />
                </Link>
              )}
            </>
          )}
        </div>
      </div>
    </header>
  );
}
