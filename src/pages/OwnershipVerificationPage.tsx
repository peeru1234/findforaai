import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, Fingerprint, KeyRound, Lock, ShieldCheck, Upload } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { DemoBadge } from '../components/DemoBadge';
import { useAppData } from '../context/AppDataContext';
import { useToast } from '../context/ToastContext';

export const OwnershipVerificationPage: React.FC = () => {
  const { matchId } = useParams();
  const {
    matches,
    getPublicReportById,
    isLiveBackend,
    isSubmitting,
    startBackendVerification,
    submitVerificationAnswers,
  } = useAppData();
  const { showToast } = useToast();

  const [selectedId, setSelectedId] = useState<string>(matchId || matches[0]?.id || '');
  const activeMatch = matches.find((m) => m.id === selectedId) || matches[0];
  const lostItem = activeMatch ? getPublicReportById(activeMatch.lostItemId) : undefined;

  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [proofFileName, setProofFileName] = useState<string>('');
  const [issuedRecoveryCode, setIssuedRecoveryCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (
      isLiveBackend &&
      activeMatch &&
      activeMatch.verificationQuestions.length === 0 &&
      activeMatch.verificationStatus !== 'verified'
    ) {
      void startBackendVerification(activeMatch.id).catch((err) => {
        setError(err instanceof Error ? err.message : 'Could not start verification.');
      });
    }
  }, [isLiveBackend, activeMatch, startBackendVerification]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMatch) return;
    setError(null);

    const payload: Record<string, string> = {};
    for (const q of activeMatch.verificationQuestions) {
      payload[q.id] = answers[q.id] || q.submittedAnswer || '';
    }

    try {
      const res = await submitVerificationAnswers(
        activeMatch.id,
        payload,
        proofFileName || undefined
      );
      if (!res.passed) {
        setError(res.message);
        showToast({ title: 'Verification Failed', description: res.message, variant: 'warning' });
        return;
      }

      if (res.recoveryCode) {
        setIssuedRecoveryCode(res.recoveryCode);
      }

      showToast({
        title: isLiveBackend ? 'Server Verification Passed' : 'Ownership Verified (Demo)',
        description: res.message,
        variant: 'success',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Verification request failed.';
      setError(msg);
      showToast({ title: 'Verification Error', description: msg, variant: 'error' });
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <Fingerprint className="h-6 w-6 text-cyan-300" />
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                Ownership Verification
              </h1>
            </div>
            <p className="mt-1 text-sm text-slate-400">
              Prove ownership by answering challenge prompts generated server-side from the
              finder&apos;s protected private clues.
            </p>
          </div>
          <DemoBadge label={isLiveBackend ? 'Server Verification' : 'Simulated Challenge'} />
        </div>

        <div className="flex flex-wrap gap-2">
          {matches.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setSelectedId(m.id);
                setIssuedRecoveryCode(null);
                setError(null);
              }}
              className={`rounded-xl border px-3.5 py-2 text-xs font-mono transition ${
                activeMatch?.id === m.id
                  ? 'border-cyan-400 bg-cyan-500/15 text-cyan-200'
                  : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
              }`}
            >
              {m.caseId} ({m.verificationStatus.replace('_', ' ')})
            </button>
          ))}
        </div>

        {activeMatch && (
          <form onSubmit={handleSubmit} className="glass-panel rounded-3xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <span className="font-mono text-xs text-cyan-300">{activeMatch.caseId}</span>
                <h2 className="font-display text-lg font-semibold text-white">
                  {lostItem?.itemName || 'Matched Belonging'}
                </h2>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/35 bg-violet-500/15 px-3 py-1 text-xs text-violet-200">
                <Lock className="h-3.5 w-3.5" />
                Private Clue Challenge
              </span>
            </div>

            {activeMatch.verificationStatus === 'pending_admin_approval' ? (
              <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-5 space-y-3">
                <div className="flex items-center gap-2 text-amber-200 font-semibold text-sm">
                  <ShieldCheck className="h-5 w-5" />
                  Ownership Clues Matched — Campus Safety Admin Approval Pending
                </div>
                <p className="text-xs text-amber-100/85">
                  Because this is a high-value or sensitive item, a server-verified Campus Safety
                  administrator must approve the release before your one-time recovery code is
                  issued.
                </p>
              </div>
            ) : activeMatch.verificationStatus === 'verified' || issuedRecoveryCode ? (
              <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-5 space-y-3">
                <div className="flex items-center gap-2 text-emerald-200 font-semibold text-sm">
                  <CheckCircle2 className="h-5 w-5" />
                  Ownership Verified
                </div>
                <p className="text-xs text-emerald-100/80">
                  Your responses passed verification. Proceed to the Recovery Center to finalize
                  pickup.
                </p>
                {issuedRecoveryCode && (
                  <div className="rounded-xl border border-cyan-400/40 bg-slate-950/80 p-3.5">
                    <span className="text-[11px] font-mono uppercase text-slate-400">
                      One-Time Server Recovery Code (Save This Now)
                    </span>
                    <p className="mt-1 flex items-center gap-2 font-mono text-lg font-bold text-cyan-300">
                      <KeyRound className="h-4 w-4" />
                      {issuedRecoveryCode}
                    </p>
                  </div>
                )}
                <Link
                  to="/recovery"
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/20 border border-emerald-400/40 px-4 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30"
                >
                  Open Recovery Center
                </Link>
              </div>
            ) : (
              <>
                <div className="space-y-4">
                  {activeMatch.verificationQuestions.map((q, idx) => (
                    <div
                      key={q.id}
                      className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4 space-y-2"
                    >
                      <label className="block text-sm font-medium text-white">
                        {idx + 1}. {q.prompt}
                      </label>
                      <p className="text-[11px] text-slate-400">Hint: {q.hint}</p>
                      <input
                        type="text"
                        value={answers[q.id] ?? q.submittedAnswer ?? ''}
                        onChange={(e) =>
                          setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                        }
                        placeholder="Enter your specific answer..."
                        className="w-full rounded-xl border border-slate-700/80 bg-slate-900/80 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
                      />
                    </div>
                  ))}
                </div>

                <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/50 p-4">
                  <label className="flex cursor-pointer items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <Upload className="h-5 w-5 text-cyan-300" />
                      <div>
                        <p className="text-xs font-semibold text-white">
                          Optional: Upload Purchase Receipt or Serial Screenshot
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {proofFileName
                            ? `Attached: ${proofFileName}`
                            : 'PDF, PNG, or JPG'}
                        </p>
                      </div>
                    </div>
                    <span className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-200">
                      Choose File
                    </span>
                    <input
                      type="file"
                      className="hidden"
                      onChange={(e) => setProofFileName(e.target.files?.[0]?.name || '')}
                    />
                  </label>
                </div>

                {error && <p className="text-xs text-rose-400">{error}</p>}

                <div className="flex items-center justify-between border-t border-slate-800 pt-4">
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                    <ShieldCheck className="h-4 w-4 text-emerald-300" />
                    Expected answers are never sent to the client
                  </span>
                  <button
                    type="submit"
                    disabled={isSubmitting || activeMatch.verificationQuestions.length === 0}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-cyan-500/20 hover:brightness-110 disabled:opacity-60 transition"
                  >
                    {isSubmitting ? 'Evaluating Server-Side...' : 'Submit Verification'}
                  </button>
                </div>
              </>
            )}
          </form>
        )}
      </div>
    </AppShell>
  );
};
