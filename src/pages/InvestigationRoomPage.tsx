import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Fingerprint,
  HelpCircle,
  History,
  Radar,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { AgentActivityCard } from '../components/AgentActivityCard';
import { AppShell } from '../components/AppShell';
import { DemoBadge } from '../components/DemoBadge';
import { MatchScoreIndicator } from '../components/MatchScoreIndicator';
import { useAppData } from '../context/AppDataContext';
import { useToast } from '../context/ToastContext';

export const InvestigationRoomPage: React.FC = () => {
  const { caseId } = useParams();
  const {
    agents,
    matches,
    publicReports,
    investigations,
    handoffs,
    isLiveBackend,
    isSubmitting,
    refreshFromBackend,
    runBackendMatching,
    runLangGraphInvestigation,
  } = useAppData();
  const { showToast } = useToast();

  const [selectedReportId, setSelectedReportId] = useState<string>('');
  const activeInvestigation = useMemo(() => {
    if (!isLiveBackend || investigations.length === 0) return null;
    if (selectedReportId) {
      return investigations.find((inv) => inv.report_id === selectedReportId) || investigations[0];
    }
    return investigations[0];
  }, [isLiveBackend, investigations, selectedReportId]);

  const [selectedMatchId, setSelectedMatchId] = useState<string>(
    () => matches.find((m) => m.caseId === caseId || m.id === caseId)?.id || matches[0]?.id || ''
  );
  const [compareSplit, setCompareSplit] = useState(50);
  const [compareMode, setCompareMode] = useState<'split' | 'side'>('split');

  const activeMatch = useMemo(
    () => matches.find((m) => m.id === selectedMatchId) || matches[0],
    [matches, selectedMatchId]
  );

  const lostItem = activeMatch
    ? publicReports.find((r) => r.id === activeMatch.lostItemId)
    : undefined;
  const foundItem = activeMatch
    ? publicReports.find((r) => r.id === activeMatch.foundItemId)
    : undefined;

  return (
    <AppShell>
      <div className="space-y-7">
        {/* Header */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Radar className="h-6 w-6 text-cyan-300" />
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                AI Investigation Room
              </h1>
              <DemoBadge
                label={isLiveBackend ? 'Live Backend AI Pipeline' : 'Simulated Agent Telemetry'}
              />
            </div>
            <p className="mt-1 text-sm text-slate-400">
              {isLiveBackend
                ? 'Live multimodal matching (35% image, 25% description, 20% location, 20% time) with structured evidence explanations.'
                : 'Multi-agent forensic workspace displaying simulated investigation signals, image alignment, and verification progress.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isLiveBackend && (
              <div className="flex flex-wrap items-center gap-2">
                {publicReports.length > 0 && (
                  <select
                    value={selectedReportId || activeInvestigation?.report_id || publicReports[0].id}
                    onChange={(e) => setSelectedReportId(e.target.value)}
                    aria-label="Select report for LangGraph investigation"
                    className="rounded-xl border border-slate-700 bg-slate-900/90 px-3 py-2 text-xs text-slate-200 focus:border-cyan-400 focus:outline-none"
                  >
                    {publicReports.map((rep) => (
                      <option key={rep.id} value={rep.id}>
                        {rep.caseCode} • {rep.itemName} ({rep.type})
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  disabled={isSubmitting || publicReports.length === 0}
                  onClick={async () => {
                    const targetId =
                      selectedReportId || activeInvestigation?.report_id || publicReports[0]?.id;
                    if (!targetId) return;
                    try {
                      await runLangGraphInvestigation(targetId, true);
                      showToast({
                        title: 'LangGraph Investigation Executed',
                        description: 'All 6 backend agents updated shared investigation state.',
                        variant: 'success',
                      });
                    } catch (err) {
                      showToast({
                        title: 'Orchestrator Run Failed',
                        description: err instanceof Error ? err.message : 'Unable to run investigation',
                        variant: 'error',
                      });
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/40 bg-violet-500/15 px-4 py-2 text-xs font-semibold text-violet-200 hover:bg-violet-500/25 disabled:opacity-60 transition"
                >
                  <Radar className={`h-4 w-4 ${isSubmitting ? 'animate-spin' : ''}`} />
                  Trigger Multi-Agent Graph
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={async () => {
                    try {
                      await runBackendMatching();
                      showToast({
                        title: 'AI Matching Pipeline Completed',
                        description: 'Embeddings & weighted candidate scores updated.',
                        variant: 'success',
                      });
                    } catch (err) {
                      showToast({
                        title: 'AI Match Run Failed',
                        description: err instanceof Error ? err.message : 'Unable to run matching',
                        variant: 'error',
                      });
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-60 transition"
                >
                  <RefreshCw className={`h-4 w-4 ${isSubmitting ? 'animate-spin' : ''}`} />
                  Run AI Match Pipeline
                </button>
              </div>
            )}
            {activeMatch && (
              <>
                <Link
                  to={`/matches/${activeMatch.id}`}
                  className="rounded-xl border border-slate-700 bg-slate-900/80 px-4 py-2 text-xs font-semibold text-slate-200 hover:border-cyan-400/50 transition"
                >
                  Full Match Dossier
                </Link>
                <Link
                  to={`/verification/${activeMatch.id}`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-cyan-500/20 hover:brightness-110 transition"
                >
                  <Fingerprint className="h-4 w-4" />
                  Run Ownership Verification
                </Link>
              </>
            )}
          </div>
        </div>

        {/* Live Agent Activity Grid (Actual Backend LangGraph Execution Logs when connected) */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-cyan-300" />
              {activeInvestigation
                ? `LangGraph Orchestrator Execution (${activeInvestigation.workflow_stage})`
                : 'Live Agent Activity (6 Specialized Agents)'}
            </h2>
            <span className="font-mono text-[11px] text-slate-400">
              {activeInvestigation
                ? `Verification: ${activeInvestigation.verification_status} • Recovery: ${activeInvestigation.recovery_status}`
                : isLiveBackend
                  ? 'Trigger Multi-Agent Graph to inspect live backend execution logs'
                  : 'Demo telemetry preview (connect Supabase + FastAPI for live LangGraph runs)'}
            </span>
          </div>

          {activeInvestigation ? (
            <div className="space-y-4">
              {/* 6-Stage Investigation Pipeline Progress Bar */}
              {(() => {
                const executedAgents = new Set(
                  activeInvestigation.agent_execution_logs.map((l) => l.agent_name)
                );
                const stages = [
                  { label: '1. Intake', done: executedAgents.has('Investigation Agent') },
                  { label: '2. Vision', done: executedAgents.has('Vision Detective Agent') },
                  { label: '3. Matching', done: executedAgents.has('Matching Agent') },
                  {
                    label: '4. Verification',
                    done:
                      activeInvestigation.verification_status === 'verified' ||
                      activeInvestigation.verification_status === 'pending_admin_approval',
                    active: activeInvestigation.verification_status === 'challenge_pending',
                  },
                  { label: '5. Notification', done: executedAgents.has('Notification Agent') },
                  {
                    label: '6. Recovery',
                    done: activeInvestigation.closed,
                    active: activeInvestigation.recovery_status === 'ready_for_pickup',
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
                        onClick={() => void refreshFromBackend()}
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
              })()}

              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {activeInvestigation.agent_execution_logs.map((log, idx) => {
                  const statusColor =
                    log.status === 'completed'
                      ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                      : log.status === 'waiting'
                        ? 'border-amber-400/35 bg-amber-500/15 text-amber-200'
                        : log.status === 'failed'
                          ? 'border-rose-400/35 bg-rose-500/15 text-rose-200'
                          : log.status === 'retrying'
                            ? 'border-orange-400/35 bg-orange-500/15 text-orange-200'
                            : 'border-slate-700 bg-slate-900 text-slate-300';
                  return (
                    <div key={`${log.step_key}-${idx}`} className="glass-panel rounded-2xl p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-display text-sm font-semibold text-white">
                            {log.agent_name}
                          </h3>
                          <span className="font-mono text-[10px] text-slate-400">
                            {log.step_key} • attempt {log.attempts} • {log.duration_ms}ms
                          </span>
                        </div>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-mono uppercase ${statusColor}`}
                        >
                          {log.status}
                        </span>
                      </div>

                      <p className="text-xs text-slate-300">{log.summary}</p>

                      {log.error && (
                        <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-2 text-[11px] text-rose-200">
                          Error: {log.error}
                        </div>
                      )}

                      {Object.keys(log.output || {}).length > 0 && (
                        <details className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 text-[11px]">
                          <summary className="cursor-pointer font-mono text-cyan-300">
                            Structured Agent JSON Output
                          </summary>
                          <pre className="mt-2 max-h-40 overflow-auto text-[10px] text-slate-300">
                            {JSON.stringify(log.output, null, 2)}
                          </pre>
                        </details>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {agents.map((agent) => (
                <AgentActivityCard key={agent.id} agent={agent} compact />
              ))}
            </div>
          )}
        </section>

        {/* Candidate Match Selector Cards */}
        <section className="space-y-3">
          <h2 className="font-display text-base font-semibold text-white">
            Candidate Match Cases
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            {matches.map((m) => {
              const lost = publicReports.find((r) => r.id === m.lostItemId);
              const found = publicReports.find((r) => r.id === m.foundItemId);
              const selected = activeMatch?.id === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedMatchId(m.id)}
                  className={`glass-panel rounded-2xl p-4 text-left transition ${
                    selected
                      ? 'border-cyan-400/60 bg-cyan-500/10 shadow-[0_0_24px_rgba(34,211,238,0.14)]'
                      : 'hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-cyan-300">
                          {m.caseId}
                        </span>
                        <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] uppercase text-slate-300">
                          {m.verificationStatus.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="font-display text-sm font-semibold text-white">
                        {lost?.itemName} ↔ {found?.itemName}
                      </p>
                      <p className="line-clamp-1 text-xs text-slate-400">{m.aiSummary}</p>
                    </div>
                    <MatchScoreIndicator score={m.confidenceScore} size="sm" label="" />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {activeMatch && lostItem && foundItem && (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Image Comparison + Match Confidence + Evidence Breakdown */}
            <div className="lg:col-span-7 space-y-6">
              <div className="glass-panel rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-semibold text-white">
                      Forensic Image Comparison
                    </h3>
                    <p className="text-xs text-slate-400">
                      Compare Lost ({lostItem.caseCode}) vs Found ({foundItem.caseCode})
                    </p>
                  </div>
                  <div className="inline-flex rounded-xl border border-slate-800 bg-slate-900/80 p-1">
                    <button
                      type="button"
                      onClick={() => setCompareMode('split')}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs ${
                        compareMode === 'split'
                          ? 'bg-cyan-500/20 text-cyan-200'
                          : 'text-slate-400'
                      }`}
                    >
                      <SlidersHorizontal className="h-3 w-3" />
                      Overlay Slider
                    </button>
                    <button
                      type="button"
                      onClick={() => setCompareMode('side')}
                      className={`rounded-lg px-2.5 py-1 text-xs ${
                        compareMode === 'side'
                          ? 'bg-cyan-500/20 text-cyan-200'
                          : 'text-slate-400'
                      }`}
                    >
                      Side-by-Side
                    </button>
                  </div>
                </div>

                {compareMode === 'split' ? (
                  <div className="space-y-3">
                    <div className="relative h-64 w-full overflow-hidden rounded-2xl border border-slate-800 bg-slate-950">
                      <img
                        src={foundItem.images[0]}
                        alt={foundItem.itemName}
                        className="absolute inset-0 h-full w-full object-cover"
                      />
                      <div
                        className="absolute inset-0 overflow-hidden"
                        style={{ clipPath: `inset(0 ${100 - compareSplit}% 0 0)` }}
                      >
                        <img
                          src={lostItem.images[0]}
                          alt={lostItem.itemName}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div
                        className="pointer-events-none absolute inset-y-0 w-0.5 bg-cyan-400 shadow-[0_0_12px_#22D3EE]"
                        style={{ left: `${compareSplit}%` }}
                      />
                      <span className="absolute top-3 left-3 rounded-md bg-slate-950/85 px-2 py-0.5 font-mono text-[10px] text-cyan-200">
                        LOST • {lostItem.caseCode}
                      </span>
                      <span className="absolute top-3 right-3 rounded-md bg-slate-950/85 px-2 py-0.5 font-mono text-[10px] text-violet-200">
                        FOUND • {foundItem.caseCode}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-[11px] text-slate-400">Split: {compareSplit}%</span>
                      <input
                        type="range"
                        min={5}
                        max={95}
                        value={compareSplit}
                        onChange={(e) => setCompareSplit(Number(e.target.value))}
                        aria-label="Image comparison slider"
                        className="w-full accent-cyan-400"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
                      <img
                        src={lostItem.images[0]}
                        alt={lostItem.itemName}
                        className="h-48 w-full object-cover"
                      />
                      <p className="p-2 font-mono text-[11px] text-cyan-300">
                        LOST: {lostItem.caseCode}
                      </p>
                    </div>
                    <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
                      <img
                        src={foundItem.images[0]}
                        alt={foundItem.itemName}
                        className="h-48 w-full object-cover"
                      />
                      <p className="p-2 font-mono text-[11px] text-violet-300">
                        FOUND: {foundItem.caseCode}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Evidence Breakdown */}
              <div className="glass-panel rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-semibold text-white">
                    Evidence Breakdown
                  </h3>
                  <MatchScoreIndicator
                    score={activeMatch.confidenceScore}
                    size="sm"
                    label=""
                  />
                </div>

                <div className="space-y-3">
                  {activeMatch.evidence.map((ev) => (
                    <div
                      key={ev.id}
                      className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-white">{ev.label}</span>
                        <span className="font-mono text-[11px] text-cyan-300">
                          {ev.agentName} • {ev.score}%
                        </span>
                      </div>
                      <MatchScoreIndicator score={ev.score} variant="bar" label="" />
                      <p className="text-xs text-slate-400">{ev.summary}</p>
                    </div>
                  ))}
                </div>

                {activeMatch.evidenceDetails && (
                  <div className="mt-4 space-y-3 border-t border-slate-800 pt-4">
                    <div className="flex items-center justify-between">
                      <h4 className="font-display text-sm font-semibold text-white">
                        Structured Evidence Explanation
                      </h4>
                      <span className="rounded-full border border-amber-400/35 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-mono text-amber-200">
                        Similarity ≠ Ownership Proof
                      </span>
                    </div>

                    {activeMatch.evidenceDetails.matchingCharacteristics.length > 0 && (
                      <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/5 p-3">
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-200">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Matching Characteristics
                        </p>
                        <ul className="mt-1.5 list-disc list-inside space-y-1 text-xs text-slate-300">
                          {activeMatch.evidenceDetails.matchingCharacteristics.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {activeMatch.evidenceDetails.differingCharacteristics.length > 0 && (
                      <div className="rounded-xl border border-amber-400/25 bg-amber-500/5 p-3">
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Differing Characteristics
                        </p>
                        <ul className="mt-1.5 list-disc list-inside space-y-1 text-xs text-slate-300">
                          {activeMatch.evidenceDetails.differingCharacteristics.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {activeMatch.evidenceDetails.uncertainties.length > 0 && (
                      <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-3">
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                          <HelpCircle className="h-3.5 w-3.5 text-cyan-300" />
                          Uncertainties &amp; Renormalized Signals
                        </p>
                        <ul className="mt-1.5 list-disc list-inside space-y-1 text-xs text-slate-400">
                          {activeMatch.evidenceDetails.uncertainties.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Verification Status + Investigation Timeline + Case History */}
            <div className="lg:col-span-5 space-y-6">
              <div className="glass-panel rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-semibold text-white">
                    Verification Status
                  </h3>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-500/15 px-3 py-1 text-xs font-medium text-cyan-200 capitalize">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {activeMatch.verificationStatus.replace('_', ' ')}
                  </span>
                </div>

                <p className="text-xs leading-relaxed text-slate-300">{activeMatch.aiSummary}</p>

                <div className="flex flex-wrap gap-2 pt-1">
                  <Link
                    to={`/verification/${activeMatch.id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500/20 border border-cyan-400/40 px-3.5 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30 transition"
                  >
                    <Fingerprint className="h-3.5 w-3.5" />
                    Answer Verification Challenge
                  </Link>
                  <Link
                    to="/recovery"
                    className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-cyan-400/40 transition"
                  >
                    Recovery Center
                  </Link>
                </div>
              </div>

              <div className="glass-panel rounded-2xl p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-cyan-300" />
                  <h3 className="font-display text-base font-semibold text-white">
                    Investigation Timeline
                  </h3>
                </div>

                <ol className="relative space-y-4 border-l border-slate-800 pl-4 ml-1.5">
                  {activeMatch.timeline.map((tl) => (
                    <li key={tl.id} className="relative">
                      <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-cyan-400 ring-4 ring-[#080D1B]" />
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-white">{tl.title}</p>
                        <span className="font-mono text-[10px] text-slate-500">
                          {tl.timestamp}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">{tl.detail}</p>
                      <span className="mt-1 inline-block font-mono text-[10px] text-violet-300">
                        Actor: {tl.actor}
                      </span>
                    </li>
                  ))}
                  {handoffs
                    .filter((h) => h.matchId === activeMatch.id)
                    .flatMap((h) => h.chainOfCustody)
                    .map((step, idx) => (
                      <li key={`rec-${idx}`} className="relative">
                        <span
                          className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-[#080D1B] ${
                            step.completed ? 'bg-emerald-400' : 'bg-slate-600'
                          }`}
                        />
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-white">{step.step}</p>
                          <span className="font-mono text-[10px] text-slate-500">
                            {step.timestamp}
                          </span>
                        </div>
                      </li>
                    ))}
                </ol>
              </div>

              <div className="glass-panel rounded-2xl p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-violet-300" />
                  <h3 className="font-display text-base font-semibold text-white">
                    Case History Archive
                  </h3>
                </div>
                <div className="space-y-2 text-xs">
                  {publicReports.slice(0, 4).map((rep) => (
                    <Link
                      key={rep.id}
                      to={`/items/${rep.id}`}
                      className="flex items-center justify-between rounded-xl border border-slate-800/80 bg-slate-950/60 px-3 py-2.5 hover:border-cyan-400/40 transition"
                    >
                      <div>
                        <span className="font-mono text-[11px] text-cyan-300">
                          {rep.caseCode}
                        </span>
                        <p className="font-medium text-slate-200">{rep.itemName}</p>
                      </div>
                      <span className="rounded-full border border-slate-700 px-2 py-0.5 text-[10px] uppercase text-slate-400">
                        {rep.status.replace('_', ' ')}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
};
