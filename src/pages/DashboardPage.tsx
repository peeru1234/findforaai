import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Bell,
  CheckCircle2,
  Compass,
  FilePlus2,
  Map,
  PackageSearch,
  Radar,
  RefreshCw,
  SearchCheck,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { DemoBadge } from '../components/DemoBadge';
import { EmptyState } from '../components/EmptyState';
import { FilterPanel, type FilterState } from '../components/FilterPanel';
import { ItemCard } from '../components/ItemCard';
import { MatchScoreIndicator } from '../components/MatchScoreIndicator';
import { SearchBar } from '../components/SearchBar';
import { ItemCardSkeleton, StatCardSkeleton } from '../components/Skeleton';
import { StatCard } from '../components/StatCard';
import { useAppData } from '../context/AppDataContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export const DashboardPage: React.FC = () => {
  const { user } = useAuth();
  const {
    publicReports,
    matches,
    notifications,
    isLiveBackend,
    isLoadingData,
    isSubmitting,
    dataError,
    refreshFromBackend,
    runBackendMatching,
  } = useAppData();
  const { showToast } = useToast();

  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<FilterState>({
    type: 'all',
    category: 'all',
    status: 'all',
  });
  const [tab, setTab] = useState<'all' | 'my_lost' | 'my_found'>('all');

  const activeUserId = user?.id || 'demo-user-student-01';

  const stats = useMemo(() => {
    const lostCount = publicReports.filter((r) => r.type === 'lost').length;
    const foundCount = publicReports.filter((r) => r.type === 'found').length;
    const recoveredCount = publicReports.filter((r) => r.status === 'recovered').length;
    return {
      lostCount,
      foundCount,
      matchCount: matches.length,
      recoveredCount,
    };
  }, [publicReports, matches]);

  const filteredReports = useMemo(() => {
    const q = query.trim().toLowerCase();
    return publicReports.filter((r) => {
      if (tab === 'my_lost' && (r.type !== 'lost' || r.reporterId !== activeUserId)) {
        return false;
      }
      if (tab === 'my_found' && (r.type !== 'found' || r.reporterId !== activeUserId)) {
        return false;
      }
      if (filters.type !== 'all' && r.type !== filters.type) return false;
      if (filters.category !== 'all' && r.category !== filters.category) return false;
      if (filters.status !== 'all' && r.status !== filters.status) return false;

      if (!q) return true;
      return (
        r.itemName.toLowerCase().includes(q) ||
        r.brand.toLowerCase().includes(q) ||
        r.caseCode.toLowerCase().includes(q) ||
        r.locationName.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q)
      );
    });
  }, [publicReports, tab, filters, query, activeUserId]);

  const myLostItems = publicReports.filter(
    (r) => r.type === 'lost' && r.reporterId === activeUserId
  );
  const myFoundItems = publicReports.filter((r) => r.type === 'found');

  return (
    <AppShell>
      <div className="space-y-7">
        {/* Header + Quick Action Buttons */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                Student Investigation Dashboard
              </h1>
              <DemoBadge label={isLiveBackend ? 'Live Supabase + FastAPI' : 'Demo Workspace'} />
            </div>
            <p className="mt-1 text-sm text-slate-400">
              Welcome back, {user?.name || 'Elena Vance (Demo)'} • Tracking active campus cases
              and {isLiveBackend ? 'live backend match candidates.' : 'simulated AI match candidates.'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {isLiveBackend && (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={async () => {
                  try {
                    await runBackendMatching();
                    showToast({
                      title: 'Backend Matching Complete',
                      description: 'Evaluated lost & found reports.',
                      variant: 'success',
                    });
                  } catch (err) {
                    showToast({
                      title: 'Match Run Failed',
                      description: err instanceof Error ? err.message : 'Error running match scan',
                      variant: 'error',
                    });
                  }
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-60 transition"
              >
                <RefreshCw className={`h-4 w-4 ${isSubmitting ? 'animate-spin' : ''}`} />
                Run Match Scan
              </button>
            )}
            <Link
              to="/report/lost"
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-cyan-500/20 hover:brightness-110 transition"
            >
              <FilePlus2 className="h-4 w-4" />
              Report Lost Item
            </Link>
            <Link
              to="/report/found"
              className="inline-flex items-center gap-2 rounded-xl border border-violet-400/40 bg-violet-500/15 px-4 py-2.5 text-xs font-semibold text-violet-200 hover:bg-violet-500/25 transition"
            >
              <Compass className="h-4 w-4" />
              Report Found Item
            </Link>
            <Link
              to="/investigation"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/80 px-4 py-2.5 text-xs font-semibold text-slate-200 hover:border-cyan-400/40 transition"
            >
              <Radar className="h-4 w-4 text-cyan-300" />
              Investigation Room
            </Link>
            <Link
              to="/map"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/80 px-4 py-2.5 text-xs font-semibold text-slate-200 hover:border-cyan-400/40 transition"
            >
              <Map className="h-4 w-4 text-cyan-300" />
              Campus Map
            </Link>
          </div>
        </div>

        {dataError && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-400/35 bg-rose-500/10 p-4 text-xs text-rose-200">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>Backend sync issue: {dataError}</span>
            </div>
            <button
              type="button"
              onClick={() => void refreshFromBackend()}
              className="rounded-lg border border-rose-300/40 px-3 py-1 font-semibold hover:bg-rose-500/20"
            >
              Retry
            </button>
          </div>
        )}

        {/* 4 Summary Statistics Cards */}
        {isLoadingData ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
          </div>
        ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            title="Total Lost Reports"
            value={stats.lostCount}
            subtitle="Publicly indexed search cases"
            icon={PackageSearch}
            accent="blue"
            isDemo={!isLiveBackend}
          />
          <StatCard
            title="Total Found Reports"
            value={stats.foundCount}
            subtitle="Protected with hidden private clues"
            icon={Compass}
            accent="violet"
            isDemo={!isLiveBackend}
          />
          <StatCard
            title="Potential Matches"
            value={stats.matchCount}
            subtitle={isLiveBackend ? 'Backend scored correlations' : 'Simulated AI candidate correlations'}
            trend={matches[0] ? `${matches[0].confidenceScore}% top` : undefined}
            icon={SearchCheck}
            accent="cyan"
            isDemo={!isLiveBackend}
          />
          <StatCard
            title="Items Recovered"
            value={stats.recoveredCount}
            subtitle="Verified & safely returned"
            icon={CheckCircle2}
            accent="emerald"
            isDemo={!isLiveBackend}
          />
        </div>
        )}

        {/* Potential Matches + Match Notifications + Recent Activity */}
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7 glass-panel rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  Match Notifications &amp; Candidates
                </h2>
                <p className="text-xs text-slate-400">
                  Simulated multi-agent match alerts awaiting verification or pickup
                </p>
              </div>
              <Link
                to="/investigation"
                className="text-xs font-medium text-cyan-300 hover:text-cyan-200"
              >
                Open Room →
              </Link>
            </div>

            <div className="space-y-3">
              {matches.map((m) => {
                const lost = publicReports.find((r) => r.id === m.lostItemId);
                return (
                  <div
                    key={m.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4"
                  >
                    <div className="flex items-center gap-4">
                      <MatchScoreIndicator score={m.confidenceScore} size="sm" label="" />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] text-cyan-300">{m.caseId}</span>
                          <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] uppercase text-slate-300">
                            {m.verificationStatus.replace('_', ' ')}
                          </span>
                        </div>
                        <p className="mt-1 font-display text-sm font-semibold text-white">
                          {lost?.itemName || 'Matched Item'}
                        </p>
                        <p className="mt-0.5 line-clamp-1 text-xs text-slate-400">{m.aiSummary}</p>
                      </div>
                    </div>

                    <div className="flex shrink-0 gap-2">
                      <Link
                        to={`/matches/${m.id}`}
                        className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:border-cyan-400/50 transition"
                      >
                        Compare
                      </Link>
                      <Link
                        to={`/verification/${m.id}`}
                        className="rounded-xl bg-cyan-500/20 border border-cyan-400/40 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30 transition"
                      >
                        Verify
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 glass-panel rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-cyan-300" />
                <h2 className="font-display text-base font-semibold text-white">
                  Recent Activity &amp; Alerts
                </h2>
              </div>
              <Link
                to="/notifications"
                className="text-xs font-medium text-cyan-300 hover:text-cyan-200"
              >
                All Alerts
              </Link>
            </div>

            <div className="space-y-2.5">
              {notifications.slice(0, 4).map((n) => (
                <Link
                  key={n.id}
                  to={n.actionUrl || '/notifications'}
                  className="flex items-start gap-3 rounded-xl border border-slate-800/80 bg-slate-950/55 p-3 hover:border-cyan-400/35 transition"
                >
                  <Bell className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-semibold text-white">{n.title}</p>
                      <span className="shrink-0 font-mono text-[10px] text-slate-500">
                        {n.timestamp}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-400">{n.message}</p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>

        {/* Search & Filtering + Tabs (All Public / My Lost Items / My Found Items) */}
        <div className="space-y-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="inline-flex rounded-xl border border-slate-800 bg-slate-900/75 p-1">
              <button
                type="button"
                onClick={() => setTab('all')}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
                  tab === 'all'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/30'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                All Public Cases ({publicReports.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('my_lost')}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
                  tab === 'my_lost'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/30'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                My Lost Items ({myLostItems.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('my_found')}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
                  tab === 'my_found'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/30'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Found Feed ({myFoundItems.length})
              </button>
            </div>

            <p className="text-[11px] font-mono text-slate-400">
              Private clues on Found items are automatically stripped from search results.
            </p>
          </div>

          <div className="glass-panel rounded-2xl p-4 space-y-3">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
              <SearchBar value={query} onChange={setQuery} className="flex-1" />
              <FilterPanel filters={filters} onChange={setFilters} />
            </div>
          </div>

          {isLoadingData ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              <ItemCardSkeleton />
              <ItemCardSkeleton />
              <ItemCardSkeleton />
            </div>
          ) : filteredReports.length === 0 ? (
            <EmptyState
              title="No matching reports found"
              description="Try clearing your search terms or adjusting category and status filters, or submit a new Lost or Found report."
              actionLabel="Reset Filters"
              onAction={() => {
                setQuery('');
                setFilters({ type: 'all', category: 'all', status: 'all' });
                setTab('all');
              }}
            />
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {filteredReports.map((item) => (
                <ItemCard key={item.id} item={item} />
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
};
