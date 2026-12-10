import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Eye,
  Lock,
  ShieldAlert,
  ShieldCheck,
  UserX,
  Users,
  XCircle,
} from 'lucide-react';
import { AnalyticsBarChart } from '../components/AnalyticsBarChart';
import { AppShell } from '../components/AppShell';
import { DemoBadge } from '../components/DemoBadge';
import { StatCard } from '../components/StatCard';
import { ADMIN_MODERATION_QUEUE } from '../data/demoData';
import { useAuth } from '../context/AuthContext';
import { useAppData } from '../context/AppDataContext';
import { useToast } from '../context/ToastContext';
import { backendApi, type BackendAdminAnalytics, type BackendAdminOverview } from '../lib/api';

export const AdminDashboardPage: React.FC = () => {
  const { isServerVerifiedAdmin } = useAuth();
  const { publicReports, zones } = useAppData();
  const { showToast } = useToast();
  const [previewUnlocked, setPreviewUnlocked] = useState(false);
  const [overview, setOverview] = useState<BackendAdminOverview | null>(null);
  const [analytics, setAnalytics] = useState<BackendAdminAnalytics | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    if (!isServerVerifiedAdmin) {
      setOverview(null);
      setAnalytics(null);
      return;
    }
    try {
      const [data, statsData] = await Promise.all([
        backendApi.getAdminOverview(),
        backendApi.getAdminAnalytics(),
      ]);
      setOverview(data);
      setAnalytics(statsData);
    } catch {
      // ignore when backend is offline
    }
  }, [isServerVerifiedAdmin]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleBlockedAdminAction = (actionName: string) => {
    showToast({
      title: 'Action Blocked — Backend Auth Required',
      description: `"${actionName}" requires a server-verified Supabase JWT admin claim & RLS policy. Frontend-only admin authorization is intentionally disabled.`,
      variant: 'warning',
    });
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <ShieldAlert className="h-6 w-6 text-amber-300" />
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                Administrator Command Center
              </h1>
              <DemoBadge
                label={isServerVerifiedAdmin ? 'Server-Verified Admin' : 'Server Auth Gate Enforced'}
              />
            </div>
            <p className="mt-1 text-sm text-slate-400">
              Review disputed ownership claims, approve sensitive recoveries, manage reported items,
              inspect audit logs, and suspend abusive accounts.
            </p>
          </div>
        </div>

        {/* Strict Server-Side Authorization Gate */}
        {!isServerVerifiedAdmin && (
          <div className="glass-panel rounded-3xl border border-amber-400/35 bg-amber-500/10 p-6 space-y-4">
            <div className="flex items-start gap-3">
              <Lock className="h-6 w-6 shrink-0 text-amber-300 mt-0.5" />
              <div className="space-y-2">
                <h2 className="font-display text-lg font-bold text-white">
                  Server-Verified Administrator Authorization Required
                </h2>
                <p className="text-xs leading-relaxed text-amber-100/90">
                  Current Status:{' '}
                  <code className="rounded bg-slate-950/70 px-1.5 py-0.5 font-mono text-amber-200">
                    isServerVerifiedAdmin = false
                  </code>
                  . FINDORA AI{' '}
                  <strong>
                    never enforces or grants administrator privileges solely in frontend state
                  </strong>
                  . Sign in with an account holding <code>role = &apos;admin&apos;</code> in
                  Supabase <code>profiles</code> to manage live claims, suspensions, and audit logs.
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setPreviewUnlocked((v) => !v)}
                    className="inline-flex items-center gap-2 rounded-xl border border-amber-300/40 bg-slate-950/80 px-4 py-2 text-xs font-semibold text-amber-200 hover:bg-slate-900 transition"
                  >
                    <Eye className="h-4 w-4" />
                    {previewUnlocked
                      ? 'Hide Read-Only UI Layout Preview'
                      : 'Inspect Read-Only Admin UI Preview (Simulated Data)'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {(previewUnlocked || isServerVerifiedAdmin) && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                title={overview ? 'Total Items (Live)' : 'Public Cases (Demo)'}
                value={overview ? overview.stats.total_items : publicReports.length}
                icon={Database}
                accent="blue"
                isDemo={!overview}
              />
              <StatCard
                title={overview ? 'Total Matches (Live)' : 'Campus Zones'}
                value={overview ? overview.stats.total_matches : zones.length}
                icon={ShieldCheck}
                accent="cyan"
                isDemo={!overview}
              />
              <StatCard
                title={overview ? 'Pending Claims (Live)' : 'Open Policy Flags'}
                value={
                  overview
                    ? overview.pending_claims.length
                    : ADMIN_MODERATION_QUEUE.filter((i) => i.status === 'open').length
                }
                icon={AlertTriangle}
                accent="amber"
                isDemo={!overview}
              />
              <StatCard
                title="Profiles"
                value={overview ? overview.stats.total_profiles : 'Server Only'}
                subtitle={overview ? overview.stats.storage_mode : 'Requires Supabase RLS'}
                icon={Users}
                accent="violet"
                isDemo={!overview}
              />
            </div>

            {overview && analytics ? (
              <>
                {/* Real Database Analytics & Campus Hotspots */}
                <div className="glass-panel rounded-2xl p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-lg font-semibold text-white">
                        Campus Analytics &amp; Hotspots (Live Database)
                      </h2>
                      <p className="text-xs text-slate-400">
                        Recovery rate: {analytics.recovery_rate_percent}% • Avg recovery time:{' '}
                        {analytics.avg_recovery_time_hours !== null
                          ? `${analytics.avg_recovery_time_hours}h`
                          : 'N/A'}{' '}
                        • Active investigations: {analytics.active_investigations}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await backendApi.runReminderJob();
                        showToast({
                          title: 'Reminder Workflow Executed',
                          description: `Dispatched ${res.reminders_sent} deduplicated reminder(s).`,
                          variant: 'success',
                        });
                      }}
                      className="rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-3.5 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25"
                    >
                      Run Reminder Job
                    </button>
                  </div>

                  <div className="grid gap-4 md:grid-cols-3">
                    <AnalyticsBarChart
                      title="Lost Reports by Category"
                      accent="rose"
                      data={Object.entries(analytics.lost_by_category).map(([label, value]) => ({
                        label,
                        value,
                      }))}
                    />
                    <AnalyticsBarChart
                      title="Found Reports by Category"
                      accent="emerald"
                      data={Object.entries(analytics.found_by_category).map(([label, value]) => ({
                        label,
                        value,
                      }))}
                    />
                    <AnalyticsBarChart
                      title="Campus Hotspot Locations"
                      accent="cyan"
                      data={analytics.campus_hotspots.slice(0, 5).map((h) => ({
                        label: h.location_label,
                        value: h.total_reports,
                        sublabel: `${h.lost_count}L/${h.found_count}F`,
                      }))}
                    />
                  </div>
                </div>

                {/* Live Sensitive / Disputed Claims Approval Queue */}
                <div className="glass-panel rounded-2xl p-6 space-y-4">
                  <h2 className="font-display text-lg font-semibold text-white">
                    Sensitive &amp; Disputed Claim Queue ({overview.pending_claims.length})
                  </h2>
                  {overview.pending_claims.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      No claims currently awaiting administrator approval.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {overview.pending_claims.map((claim) => (
                        <div
                          key={claim.id}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-950/60 p-4"
                        >
                          <div className="space-y-1">
                            <span className="font-mono text-xs text-amber-300 uppercase">
                              {claim.match_status.replace(/_/g, ' ')} • {Math.round(claim.overall_score)}%
                            </span>
                            <p className="font-display text-sm font-semibold text-white">
                              {claim.lost_item?.item_name || claim.lost_item_id}
                            </p>
                            <p className="text-xs text-slate-400">{claim.evidence_summary}</p>
                          </div>
                          <div className="flex shrink-0 gap-2">
                            <button
                              type="button"
                              disabled={busyAction === claim.id}
                              onClick={async () => {
                                setBusyAction(claim.id);
                                try {
                                  const res = await backendApi.adminApproveClaim(
                                    claim.id,
                                    'Approved by Campus Safety Admin'
                                  );
                                  showToast({
                                    title: 'Claim Approved & Recovery Code Issued',
                                    description: `Code: ${res.recovery_code}`,
                                    variant: 'success',
                                  });
                                  await loadOverview();
                                } catch (err) {
                                  showToast({
                                    title: 'Approval Failed',
                                    description:
                                      err instanceof Error ? err.message : 'Unable to approve claim',
                                    variant: 'error',
                                  });
                                } finally {
                                  setBusyAction(null);
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-xl bg-emerald-500/20 border border-emerald-400/40 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={busyAction === claim.id}
                              onClick={async () => {
                                setBusyAction(claim.id);
                                try {
                                  await backendApi.adminRejectClaim(
                                    claim.id,
                                    'Rejected by Campus Safety Admin'
                                  );
                                  showToast({
                                    title: 'Claim Rejected',
                                    description: 'Claimant notified and logged.',
                                    variant: 'info',
                                  });
                                  await loadOverview();
                                } finally {
                                  setBusyAction(null);
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-xl bg-rose-500/20 border border-rose-400/40 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/30"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Reject
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Live User Account Governance (Suspend / Unsuspend) */}
                <div className="glass-panel rounded-2xl p-6 space-y-4">
                  <h2 className="font-display text-lg font-semibold text-white">
                    Account Governance &amp; Suspensions ({overview.users.length})
                  </h2>
                  <div className="space-y-2.5">
                    {overview.users.map((u) => (
                      <div
                        key={u.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-white">
                            {u.full_name}{' '}
                            <span className="font-mono text-cyan-300">({u.role})</span>
                          </p>
                          <p className="text-slate-400">{u.email}</p>
                        </div>
                        {u.role !== 'admin' && (
                          <button
                            type="button"
                            onClick={async () => {
                              if (u.is_suspended) {
                                await backendApi.adminUnsuspendUser(u.id);
                                showToast({ title: 'User Restored', variant: 'success' });
                              } else {
                                await backendApi.adminSuspendUser(
                                  u.id,
                                  'Suspended by Campus Safety Admin'
                                );
                                showToast({ title: 'User Suspended', variant: 'warning' });
                              }
                              await loadOverview();
                            }}
                            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-semibold ${
                              u.is_suspended
                                ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                                : 'border-rose-400/40 bg-rose-500/15 text-rose-200'
                            }`}
                          >
                            <UserX className="h-3.5 w-3.5" />
                            {u.is_suspended ? 'Unsuspend' : 'Suspend'}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Live Audit History */}
                <div className="glass-panel rounded-2xl p-6 space-y-3">
                  <h2 className="font-display text-lg font-semibold text-white">
                    Immutable Audit History ({overview.audit_logs.length})
                  </h2>
                  <div className="space-y-2 max-h-64 overflow-y-auto pr-1 text-xs">
                    {overview.audit_logs.map((log) => (
                      <div
                        key={log.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5"
                      >
                        <div>
                          <span className="font-mono text-[11px] text-cyan-300">
                            {log.event_type}
                          </span>
                          <p className="text-slate-200">{log.summary}</p>
                        </div>
                        <span className="shrink-0 font-mono text-[10px] text-slate-500">
                          {log.created_at.slice(0, 19).replace('T', ' ')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div className="glass-panel rounded-2xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-white">
                      Demo Analytics &amp; Moderation Queue (Read-Only Demo Preview)
                    </h2>
                    <p className="text-xs text-slate-400">
                      Demo recovery rate: 94.2% • Avg demo recovery: 6.4h • Mutating actions are
                      gated until backend JWT verification is active.
                    </p>
                  </div>
                  <DemoBadge label="Clearly Labelled Demo Data" />
                </div>

                <div className="grid gap-4 md:grid-cols-3">
                  <AnalyticsBarChart
                    title="Lost by Category (Demo)"
                    accent="rose"
                    data={[
                      {
                        label: 'Electronics',
                        value: publicReports.filter(
                          (r) => r.type === 'lost' && r.category === 'Electronics'
                        ).length,
                      },
                      {
                        label: 'Audio & Wearables',
                        value: publicReports.filter(
                          (r) => r.type === 'lost' && r.category === 'Audio & Wearables'
                        ).length,
                      },
                      {
                        label: 'Keys & Access',
                        value: publicReports.filter(
                          (r) => r.type === 'lost' && r.category === 'Keys & Access'
                        ).length,
                      },
                    ]}
                  />
                  <AnalyticsBarChart
                    title="Found by Category (Demo)"
                    accent="emerald"
                    data={[
                      {
                        label: 'Electronics',
                        value: publicReports.filter(
                          (r) => r.type === 'found' && r.category === 'Electronics'
                        ).length,
                      },
                      {
                        label: 'Wallets & IDs',
                        value: publicReports.filter(
                          (r) => r.type === 'found' && r.category === 'Wallets & IDs'
                        ).length,
                      },
                      {
                        label: 'Audio & Wearables',
                        value: publicReports.filter(
                          (r) => r.type === 'found' && r.category === 'Audio & Wearables'
                        ).length,
                      },
                    ]}
                  />
                  <AnalyticsBarChart
                    title="Campus Hotspots (Demo)"
                    accent="cyan"
                    data={zones.map((z) => ({
                      label: z.shortName,
                      value: z.activeLostCount + z.activeFoundCount,
                      sublabel: `${z.activeLostCount}L/${z.activeFoundCount}F`,
                    }))}
                  />
                </div>

                <div className="space-y-3">
                  {ADMIN_MODERATION_QUEUE.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-950/60 p-4"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              item.severity === 'high'
                                ? 'bg-rose-500/20 text-rose-200 border border-rose-400/35'
                                : item.severity === 'medium'
                                  ? 'bg-amber-500/20 text-amber-200 border border-amber-400/35'
                                  : 'bg-slate-700/40 text-slate-300 border border-slate-600'
                            }`}
                          >
                            {item.severity}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">
                            {item.reportId} • {item.timestamp}
                          </span>
                        </div>
                        <p className="font-display text-sm font-semibold text-white">
                          {item.itemName}
                        </p>
                        <p className="text-xs text-slate-400">{item.reason}</p>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleBlockedAdminAction(`Approve/Escalate ${item.id}`)}
                        className="shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-300 hover:border-amber-400/50 transition"
                      >
                        <Lock className="h-3.5 w-3.5 text-amber-300" />
                        Requires Server Auth
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
};
