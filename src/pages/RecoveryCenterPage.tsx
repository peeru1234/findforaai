import React, { useState } from 'react';
import { CheckCircle2, KeyRound, MapPin, PackageCheck, QrCode, ShieldCheck } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { DemoBadge } from '../components/DemoBadge';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { useAppData } from '../context/AppDataContext';
import { useToast } from '../context/ToastContext';

export const RecoveryCenterPage: React.FC = () => {
  const { handoffs, completeHandoff, isLiveBackend, isSubmitting } = useAppData();
  const { showToast } = useToast();
  const [qrModalToken, setQrModalToken] = useState<string | null>(null);
  const [confirmCodes, setConfirmCodes] = useState<Record<string, string>>({});

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <PackageCheck className="h-6 w-6 text-emerald-300" />
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                Recovery Center
              </h1>
            </div>
            <p className="mt-1 text-sm text-slate-400">
              Coordinate secure campus desk pickups, recovery code validation, and chain-of-custody
              confirmations.
            </p>
          </div>
          <DemoBadge label={isLiveBackend ? 'Server-Verified Handoff' : 'Demo Handoff Pass'} />
        </div>

        {handoffs.length === 0 ? (
          <EmptyState
            icon={PackageCheck}
            title="No Active Recovery Handoffs"
            description="Complete an ownership verification challenge to stage a secure locker or campus security desk pickup."
            actionLabel="Go to Verification"
            actionTo="/verification"
          />
        ) : (
          <div className="grid gap-6">
            {handoffs.map((h) => (
              <div key={h.id} className="glass-panel rounded-3xl p-6 space-y-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-800 pb-4">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                          h.status === 'completed'
                            ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                            : 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200'
                        }`}
                      >
                        {h.status.replace(/_/g, ' ')}
                      </span>
                      <span className="font-mono text-xs text-slate-400">{h.scheduledWindow}</span>
                    </div>
                    <h2 className="mt-2 font-display text-xl font-bold text-white">{h.itemName}</h2>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-300">
                      <MapPin className="h-3.5 w-3.5 text-cyan-400" />
                      {h.pickupLocation}
                    </p>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2 text-xs text-slate-300">
                      <div>
                        <span className="text-slate-400">Verified Owner: </span>
                        <span className="font-medium text-white">
                          {h.verifiedOwnerName || 'Verified Claimant'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400">Finder Contact: </span>
                        <span className="font-medium text-cyan-200">
                          {h.finderContactDisplay || 'Campus Security Desk Custody'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400">Verification Status: </span>
                        <span className="font-mono uppercase text-emerald-300">
                          {h.verificationStatus || 'verified'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400">Recovery Code Status: </span>
                        <span className="font-mono uppercase text-cyan-300">
                          {h.recoveryCodeStatus || (h.status === 'completed' ? 'used' : 'active')}
                        </span>
                        {h.expiresAt && (
                          <span className="ml-1.5 text-[10px] text-slate-400">
                            (exp {h.expiresAt.slice(0, 16).replace('T', ' ')})
                          </span>
                        )}
                      </div>
                    </div>
                    {h.instructions && (
                      <p className="mt-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-300">
                        <strong>Instructions:</strong> {h.instructions}
                      </p>
                    )}
                    {h.confirmedAt && (
                      <p className="mt-1.5 text-[11px] font-mono text-emerald-300">
                        Handover Confirmed: {h.confirmedAt.slice(0, 19).replace('T', ' ')}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {!isLiveBackend && (
                      <div className="rounded-xl border border-slate-700 bg-slate-950/80 px-4 py-2 text-center">
                        <span className="block text-[10px] font-mono uppercase text-slate-400">
                          Demo Locker PIN
                        </span>
                        <span className="font-mono text-sm font-bold text-cyan-300 inline-flex items-center gap-1.5">
                          <KeyRound className="h-3.5 w-3.5" />
                          {h.lockerCode}
                        </span>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => setQrModalToken(h.qrTokenPreview)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-4 py-2.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20 transition"
                    >
                      <QrCode className="h-4 w-4" />
                      Show Handoff Pass
                    </button>

                    {h.status !== 'completed' && (
                      <div className="flex items-center gap-2">
                        {isLiveBackend && (
                          <input
                            type="text"
                            value={confirmCodes[h.id] || ''}
                            onChange={(e) =>
                              setConfirmCodes((prev) => ({ ...prev, [h.id]: e.target.value }))
                            }
                            placeholder="Enter FD-... code"
                            className="w-36 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white focus:border-cyan-400 focus:outline-none"
                          />
                        )}
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={async () => {
                            const code = confirmCodes[h.id];
                            if (isLiveBackend && (!code || code.trim().length < 4)) {
                              showToast({
                                title: 'Recovery Code Required',
                                description:
                                  'Enter the one-time FD-... recovery code issued after verification.',
                                variant: 'warning',
                              });
                              return;
                            }
                            try {
                              await completeHandoff(h.id, code?.trim());
                              showToast({
                                title: 'Recovery Confirmed',
                                description: `${h.itemName} chain-of-custody finalized.`,
                                variant: 'success',
                              });
                            } catch (err) {
                              showToast({
                                title: 'Confirmation Failed',
                                description:
                                  err instanceof Error
                                    ? err.message
                                    : 'Invalid recovery code.',
                                variant: 'error',
                              });
                            }
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-600 px-4 py-2.5 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-60 transition"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Confirm Pickup
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Chain of Custody
                  </p>
                  <div className="grid gap-3 sm:grid-cols-4">
                    {h.chainOfCustody.map((step, i) => (
                      <div
                        key={i}
                        className={`rounded-2xl border p-3.5 ${
                          step.completed
                            ? 'border-emerald-400/30 bg-emerald-500/10'
                            : 'border-slate-800 bg-slate-950/60'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-mono text-slate-400">STEP 0{i + 1}</span>
                          {step.completed && (
                            <ShieldCheck className="h-4 w-4 text-emerald-300" />
                          )}
                        </div>
                        <p className="mt-2 text-xs font-semibold text-white">{step.step}</p>
                        <p className="mt-1 font-mono text-[10px] text-slate-400">
                          {step.timestamp}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <Modal
          open={Boolean(qrModalToken)}
          onClose={() => setQrModalToken(null)}
          title="Secure Recovery Handoff Pass"
          subtitle="Present this token at the campus security desk or smart locker scanner"
        >
          <div className="flex flex-col items-center space-y-4 py-4">
            <div className="flex h-44 w-44 items-center justify-center rounded-2xl border-2 border-cyan-400/40 bg-slate-950 p-4">
              <QrCode className="h-28 w-28 text-cyan-300" />
            </div>
            <code className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 font-mono text-xs text-cyan-200">
              {qrModalToken}
            </code>
          </div>
        </Modal>
      </div>
    </AppShell>
  );
};
