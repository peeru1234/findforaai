import React, { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import type { PublicItemReport } from '../../types';

interface ForensicImageCompareProps {
  lostItem: PublicItemReport;
  foundItem: PublicItemReport;
}

export const ForensicImageCompare: React.FC<ForensicImageCompareProps> = ({
  lostItem,
  foundItem,
}) => {
  const [compareSplit, setCompareSplit] = useState(50);
  const [compareMode, setCompareMode] = useState<'split' | 'side'>('split');

  return (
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
              compareMode === 'split' ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400'
            }`}
          >
            <SlidersHorizontal className="h-3 w-3" />
            Overlay Slider
          </button>
          <button
            type="button"
            onClick={() => setCompareMode('side')}
            className={`rounded-lg px-2.5 py-1 text-xs ${
              compareMode === 'side' ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400'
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
              loading="lazy"
              className="absolute inset-0 h-full w-full object-cover"
            />
            <div
              className="absolute inset-0 overflow-hidden"
              style={{ clipPath: `inset(0 ${100 - compareSplit}% 0 0)` }}
            >
              <img
                src={lostItem.images[0]}
                alt={lostItem.itemName}
                loading="lazy"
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
              loading="lazy"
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
              loading="lazy"
              className="h-48 w-full object-cover"
            />
            <p className="p-2 font-mono text-[11px] text-violet-300">
              FOUND: {foundItem.caseCode}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
