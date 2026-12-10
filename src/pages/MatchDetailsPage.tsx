import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, CheckCircle2, Fingerprint, HelpCircle, Lock, Radar, ShieldCheck } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { DemoBadge } from '../components/DemoBadge';
import { EmptyState } from '../components/EmptyState';
import { MatchScoreIndicator } from '../components/MatchScoreIndicator';
import { useAppData } from '../context/AppDataContext';

export const MatchDetailsPage: React.FC = () => {
  const { id } = useParams();
  const { matches, getPublicReportById } = useAppData();

  const match = matches.find((m) => m.id === id) || matches[0];
  const lostItem = match ? getPublicReportById(match.lostItemId) : undefined;
  const foundItem = match ? getPublicReportById(match.foundItemId) : undefined;

  if (!match || !lostItem || !foundItem) {
    return (
      <AppShell>
        <EmptyState
          title="Match Candidate Not Found"
          description="No simulated match record matches that identifier."
          actionLabel="Open Investigation Room"
          actionTo="/investigation"
        />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/investigation"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-cyan-300"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Investigation Room
          </Link>
          <DemoBadge label="Simulated Match Analysis" />
        </div>

        <div className="glass-panel rounded-3xl p-6 flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <span className="font-mono text-xs text-cyan-300">{match.caseId}</span>
              <span className="rounded-full border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-0.5 text-[11px] capitalize text-cyan-200">
                {match.verificationStatus.replace('_', ' ')}
              </span>
            </div>
            <h1 className="font-display text-2xl font-bold text-white">
              {lostItem.itemName} ↔ {foundItem.itemName}
            </h1>
            <p className="max-w-2xl text-xs leading-relaxed text-slate-300">{match.aiSummary}</p>
          </div>

          <div className="flex items-center gap-5">
            <MatchScoreIndicator score={match.confidenceScore} size="lg" />
            <Link
              to={`/verification/${match.id}`}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-3 text-xs font-semibold text-white shadow-lg shadow-cyan-500/20 hover:brightness-110 transition"
            >
              <Fingerprint className="h-4 w-4" />
              Verify Ownership
            </Link>
          </div>
        </div>

        {/* Side-by-side Lost vs Found Comparison */}
        <div className="grid gap-5 md:grid-cols-2">
          <div className="glass-panel rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="rounded-full border border-rose-400/35 bg-rose-500/15 px-2.5 py-0.5 text-xs font-semibold text-rose-200">
                Lost Report • {lostItem.caseCode}
              </span>
              <Link
                to={`/items/${lostItem.id}`}
                className="text-xs text-cyan-300 hover:underline"
              >
                View Report
              </Link>
            </div>
            <img
              src={lostItem.images[0]}
              alt={lostItem.itemName}
              className="h-52 w-full rounded-xl object-cover bg-slate-950"
            />
            <div>
              <h2 className="font-display text-lg font-semibold text-white">{lostItem.itemName}</h2>
              <p className="text-xs text-slate-400">
                {lostItem.brand} • {lostItem.colour} • {lostItem.locationName}
              </p>
              <p className="mt-2 text-xs text-slate-300">{lostItem.description}</p>
            </div>
          </div>

          <div className="glass-panel rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-200">
                Found Report • {foundItem.caseCode}
              </span>
              <Link
                to={`/items/${foundItem.id}`}
                className="text-xs text-cyan-300 hover:underline"
              >
                View Report
              </Link>
            </div>
            <img
              src={foundItem.images[0]}
              alt={foundItem.itemName}
              className="h-52 w-full rounded-xl object-cover bg-slate-950"
            />
            <div>
              <h2 className="font-display text-lg font-semibold text-white">
                {foundItem.itemName}
              </h2>
              <p className="text-xs text-slate-400">
                {foundItem.brand} • {foundItem.colour} • {foundItem.locationName}
              </p>
              <p className="mt-2 text-xs text-slate-300">{foundItem.description}</p>
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-violet-400/30 bg-violet-500/10 px-3 py-2 text-[11px] text-violet-200">
                <Lock className="h-3.5 w-3.5 shrink-0" />
                Finder private clues remain encrypted until verification succeeds.
              </div>
            </div>
          </div>
        </div>

        {/* Forensic Evidence Factors */}
        <div className="glass-panel rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-white flex items-center gap-2">
              <Radar className="h-5 w-5 text-cyan-300" />
              Forensic Evidence Breakdown (Demo)
            </h2>
            <span className="inline-flex items-center gap-1 text-xs text-emerald-300">
              <ShieldCheck className="h-4 w-4" />
              Zero Clue Leakage
            </span>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {match.evidence.map((ev) => (
              <div
                key={ev.id}
                className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4 space-y-2"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">{ev.label}</span>
                  <span className="font-mono text-cyan-300">{ev.agentName}</span>
                </div>
                <MatchScoreIndicator score={ev.score} variant="bar" label="Factor Confidence" />
                <p className="text-xs text-slate-400">{ev.summary}</p>
              </div>
            ))}
          </div>

          {match.evidenceDetails && (
            <div className="grid gap-4 md:grid-cols-3 pt-2 border-t border-slate-800">
              <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/5 p-4 space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-200">
                  <CheckCircle2 className="h-4 w-4" />
                  Matching Characteristics
                </p>
                <ul className="list-disc list-inside space-y-1 text-xs text-slate-300">
                  {match.evidenceDetails.matchingCharacteristics.map((c, idx) => (
                    <li key={idx}>{c}</li>
                  ))}
                </ul>
              </div>

              <div className="rounded-2xl border border-amber-400/25 bg-amber-500/5 p-4 space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
                  <AlertTriangle className="h-4 w-4" />
                  Differing Characteristics
                </p>
                {match.evidenceDetails.differingCharacteristics.length === 0 ? (
                  <p className="text-xs text-slate-400">No major conflicts detected.</p>
                ) : (
                  <ul className="list-disc list-inside space-y-1 text-xs text-slate-300">
                    {match.evidenceDetails.differingCharacteristics.map((c, idx) => (
                      <li key={idx}>{c}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-2xl border border-slate-700 bg-slate-950/60 p-4 space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-cyan-200">
                  <HelpCircle className="h-4 w-4" />
                  Uncertainties &amp; Weights
                </p>
                <ul className="list-disc list-inside space-y-1 text-xs text-slate-400">
                  {match.evidenceDetails.uncertainties.map((u, idx) => (
                    <li key={idx}>{u}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
};
