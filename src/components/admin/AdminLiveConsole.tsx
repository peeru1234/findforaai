import React from 'react';
import { CheckCircle2, UserX, XCircle } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { backendApi, type BackendAdminOverview } from '../../lib/api';

interface AdminLiveConsoleProps {
  overview: BackendAdminOverview;
  busyAction: string | null;
  onBusyActionChange: (actionId: string | null) => void;
  onRefresh: () => Promise<void>;
}

export const AdminLiveConsole: React.FC<AdminLiveConsoleProps> = ({
  overview,
  busyAction,
  onBusyActionChange,
  onRefresh,
}) => {
  const { showToast } = useToast();

  return (
    <>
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
                      onBusyActionChange(claim.id);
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
                        await onRefresh();
                      } catch (err) {
                        showToast({
                          title: 'Approval Failed',
                          description:
                            err instanceof Error ? err.message : 'Unable to approve claim',
                          variant: 'error',
                        });
                      } finally {
                        onBusyActionChange(null);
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
                      onBusyActionChange(claim.id);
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
                        await onRefresh();
                      } catch (err) {
                        showToast({
                          title: 'Rejection Failed',
                          description:
                            err instanceof Error ? err.message : 'Unable to reject claim',
                          variant: 'error',
                        });
                      } finally {
                        onBusyActionChange(null);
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
                  {u.full_name} <span className="font-mono text-cyan-300">({u.role})</span>
                </p>
                <p className="text-slate-400">{u.email}</p>
              </div>
              {u.role !== 'admin' && (
                <button
                  type="button"
                  disabled={busyAction === `user-${u.id}`}
                  onClick={async () => {
                    onBusyActionChange(`user-${u.id}`);
                    try {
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
                      await onRefresh();
                    } catch (err) {
                      showToast({
                        title: 'Governance Action Failed',
                        description: err instanceof Error ? err.message : 'Unable to update user',
                        variant: 'error',
                      });
                    } finally {
                      onBusyActionChange(null);
                    }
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
                <span className="font-mono text-[11px] text-cyan-300">{log.event_type}</span>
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
  );
};
