import React from 'react';
import { RefreshCw } from 'lucide-react';
import type { BackendInvestigation } from '../../lib/api';

interface PipelineProgressBarProps {
  investigation: BackendInvestigation;
  onRefresh: () => void;
}

export const PipelineProgressBar: React.FC<PipelineProgressBarProps> = ({
  investigation,
  onRefresh,
}) => {
  const executedAgents = new Set(
    investigation.agent_execution_logs.map((l) => l.agent_name)
  );
  const stages = [
    { label: '1. Intake', done: executedAgents.has('Investigation Agent') },
    { label: '2. Vision', done: executedAgents.has('Vision Detective Agent') },
    { label: '3. Matching', done: executedAgents.has('Matching Agent') },
    {
      label: '4. Verification',
      done:
        investigation.verification_status === 'verified' ||
        investigation.verification_status === 'pending_admin_approval',
      active: investigation.verification_status === 'challenge_pending',
    },
    { label: '5. Notification', done: executedAgents.has('Notification Agent') },
    {
      label: '6. Recovery',
      done: investigation.closed,
      active: investigation.recovery_status === 'ready_for_pickup',
    },
  ];
  const completedCount = stages.filter((s) => s.done).length;
  const progressPct = Math.round((completedCount / stages.length) * 100);

  return (
    <div className="glass-panel rounded-2xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-white">
          Investigation Pipeline Progress ({progressPct}%)
        </span>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1 text-[11px] font-mono text-cyan-300 hover:text-cyan-200"
        >
          <RefreshCw className="h-3 w-3" />
          Refresh State
        </button>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-blue-500 to-violet-500 transition-all duration-500"
          style={{ width: `${progressPct}%` }}
        />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        {stages.map((s) => (
          <div
            key={s.label}
            className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-medium text-center ${
              s.done
                ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                : s.active
                  ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                  : 'border-slate-800 bg-slate-950/60 text-slate-400'
            }`}
          >
            {s.label}
          </div>
        ))}
      </div>
    </div>
  );
};
