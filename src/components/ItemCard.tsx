import React from 'react';
import { Link } from 'react-router-dom';
import { Calendar, Lock, MapPin, ArrowUpRight } from 'lucide-react';
import type { PublicItemReport } from '../types';

interface ItemCardProps {
  item: PublicItemReport;
}

const STATUS_BADGE: Record<PublicItemReport['status'], { label: string; style: string }> = {
  searching: {
    label: 'AI Scanning',
    style: 'bg-blue-500/15 text-blue-300 border-blue-400/30',
  },
  match_found: {
    label: 'Match Candidate',
    style: 'bg-cyan-500/15 text-cyan-200 border-cyan-400/40',
  },
  verifying: {
    label: 'Verifying Owner',
    style: 'bg-amber-500/15 text-amber-200 border-amber-400/35',
  },
  recovered: {
    label: 'Recovered',
    style: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/35',
  },
  archived: {
    label: 'Archived',
    style: 'bg-slate-600/20 text-slate-300 border-slate-500/30',
  },
};

export const ItemCard: React.FC<ItemCardProps> = ({ item }) => {
  const statusInfo = STATUS_BADGE[item.status];
  const isLost = item.type === 'lost';

  return (
    <Link
      to={`/items/${item.id}`}
      className="group glass-panel glass-panel-hover flex flex-col overflow-hidden rounded-2xl"
    >
      <div className="relative h-44 w-full overflow-hidden bg-slate-950">
        <img
          src={item.images[0]}
          alt={item.itemName}
          className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#080D1B] via-transparent to-transparent opacity-85" />

        <div className="absolute top-3 left-3 flex items-center gap-2">
          <span
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
              isLost
                ? 'border-rose-400/40 bg-rose-500/20 text-rose-200'
                : 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200'
            }`}
          >
            {isLost ? 'Lost' : 'Found'}
          </span>
          <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${statusInfo.style}`}>
            {statusInfo.label}
          </span>
        </div>

        <span className="absolute bottom-2.5 left-3 font-mono text-[11px] text-slate-300">
          {item.caseCode}
        </span>

        {item.hasPrivateCluesLocked && (
          <span
            title="Finder's private identifying clues are encrypted and excluded from public search results"
            className="absolute bottom-2.5 right-3 inline-flex items-center gap-1 rounded-full border border-violet-400/35 bg-violet-950/80 px-2 py-0.5 text-[10px] font-mono text-violet-200"
          >
            <Lock className="h-2.5 w-2.5" />
            Clues Locked
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-between p-4">
        <div>
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-display text-base font-semibold text-white group-hover:text-cyan-300 transition">
              {item.itemName}
            </h3>
            <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-500 group-hover:text-cyan-300 transition" />
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {item.brand} • {item.colour} • {item.category}
          </p>
          <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-slate-300">
            {item.description}
          </p>
        </div>

        <div className="mt-4 space-y-1.5 border-t border-slate-800/80 pt-3 text-[11px] text-slate-400">
          <div className="flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
            <span className="truncate">{item.locationName}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 shrink-0 text-violet-400" />
            <span>{item.eventDateTime.replace('T', ' • ')}</span>
          </div>
        </div>
      </div>
    </Link>
  );
};
