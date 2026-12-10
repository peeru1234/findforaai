import React from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Lock,
  MapPin,
  Radar,
  ShieldCheck,
  Tag,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { DemoBadge } from '../components/DemoBadge';
import { EmptyState } from '../components/EmptyState';
import { useAppData } from '../context/AppDataContext';

export const ItemDetailsPage: React.FC = () => {
  const { id } = useParams();
  const { getPublicReportById, matches } = useAppData();

  const item = id ? getPublicReportById(id) : undefined;
  const relatedMatch = item
    ? matches.find((m) => m.lostItemId === item.id || m.foundItemId === item.id)
    : undefined;

  if (!item) {
    return (
      <AppShell>
        <EmptyState
          title="Case Report Not Found"
          description="This item report could not be located in the current demo dataset."
          actionLabel="Back to Dashboard"
          actionTo="/dashboard"
        />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-cyan-300"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Dashboard
          </Link>
          <DemoBadge />
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-6 space-y-4">
            <div className="glass-panel overflow-hidden rounded-3xl">
              <img
                src={item.images[0]}
                alt={item.itemName}
                className="h-72 sm:h-80 w-full object-cover bg-slate-950"
              />
            </div>

            {item.images.length > 1 && (
              <div className="grid grid-cols-4 gap-3">
                {item.images.map((img, i) => (
                  <img
                    key={i}
                    src={img}
                    alt={`${item.itemName} view ${i + 1}`}
                    className="h-20 w-full rounded-xl border border-slate-800 object-cover"
                  />
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-6 glass-panel rounded-3xl p-6 space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full border px-3 py-0.5 text-xs font-semibold uppercase ${
                  item.type === 'lost'
                    ? 'border-rose-400/40 bg-rose-500/20 text-rose-200'
                    : 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200'
                }`}
              >
                {item.type} Item
              </span>
              <span className="font-mono text-xs text-cyan-300">{item.caseCode}</span>
              <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-xs capitalize text-slate-300">
                {item.status.replace('_', ' ')}
              </span>
            </div>

            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                {item.itemName}
              </h1>
              <p className="mt-1 text-sm text-slate-400">
                {item.brand} • {item.colour} • {item.category}
              </p>
            </div>

            <p className="text-sm leading-relaxed text-slate-200">{item.description}</p>

            <div className="space-y-2.5 rounded-2xl border border-slate-800 bg-slate-950/60 p-4 text-xs">
              <div className="flex items-center gap-2 text-slate-300">
                <MapPin className="h-4 w-4 text-cyan-400" />
                <span>{item.locationName}</span>
              </div>
              <div className="flex items-center gap-2 text-slate-300">
                <Calendar className="h-4 w-4 text-violet-400" />
                <span>{item.eventDateTime.replace('T', ' at ')}</span>
              </div>
              <div className="flex items-center gap-2 text-slate-300">
                <Tag className="h-4 w-4 text-blue-400" />
                <span>Contact relay: {item.contactPreference.replace(/_/g, ' ')}</span>
              </div>
            </div>

            {item.uniqueCharacteristics && (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Publicly Listed Characteristics
                </p>
                <p className="mt-1.5 text-xs text-slate-200">{item.uniqueCharacteristics}</p>
              </div>
            )}

            {item.hasPrivateCluesLocked && (
              <div className="flex items-start gap-3 rounded-2xl border border-violet-400/35 bg-violet-500/10 p-4 text-xs text-violet-200">
                <Lock className="h-4 w-4 shrink-0 mt-0.5 text-violet-300" />
                <div>
                  <p className="font-semibold text-white">Private Identifying Clues Protected</p>
                  <p className="mt-0.5 text-violet-200/80">
                    The finder recorded hidden verification clues that are strictly hidden from
                    public item views and used only during ownership challenge verification.
                  </p>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-3 pt-2">
              {relatedMatch ? (
                <>
                  <Link
                    to={`/matches/${relatedMatch.id}`}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-cyan-500/20 hover:brightness-110 transition"
                  >
                    <Radar className="h-4 w-4" />
                    Inspect Match ({relatedMatch.confidenceScore}%)
                  </Link>
                  <Link
                    to={`/verification/${relatedMatch.id}`}
                    className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/40 bg-cyan-500/10 px-4 py-2.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20 transition"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    Verify Ownership
                  </Link>
                </>
              ) : (
                <Link
                  to="/investigation"
                  className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/40 bg-cyan-500/10 px-4 py-2.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20 transition"
                >
                  <Radar className="h-4 w-4" />
                  View in AI Investigation Room
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
};
