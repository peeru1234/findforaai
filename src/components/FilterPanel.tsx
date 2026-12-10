import React from 'react';
import { Filter, RotateCcw } from 'lucide-react';
import type { ItemCategory, ItemReportType, ItemStatus } from '../types';

export interface FilterState {
  type: 'all' | ItemReportType;
  category: 'all' | ItemCategory;
  status: 'all' | ItemStatus;
}

interface FilterPanelProps {
  filters: FilterState;
  onChange: (next: FilterState) => void;
}

const CATEGORIES: ItemCategory[] = [
  'Electronics',
  'Keys & Access',
  'Wallets & IDs',
  'Bags & Backpacks',
  'Audio & Wearables',
  'Academic & Books',
  'Personal Accessories',
  'Other',
];

export const FilterPanel: React.FC<FilterPanelProps> = ({ filters, onChange }) => {
  const hasActive =
    filters.type !== 'all' || filters.category !== 'all' || filters.status !== 'all';

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 mr-1">
        <Filter className="h-3.5 w-3.5 text-cyan-400" />
        Filters
      </span>

      <select
        value={filters.type}
        onChange={(e) => onChange({ ...filters, type: e.target.value as FilterState['type'] })}
        aria-label="Filter by report type"
        className="rounded-xl border border-slate-700/80 bg-slate-900/80 px-3 py-2 text-xs text-slate-200 focus:border-cyan-400/60 focus:outline-none"
      >
        <option value="all">All Types</option>
        <option value="lost">Lost Reports</option>
        <option value="found">Found Reports</option>
      </select>

      <select
        value={filters.category}
        onChange={(e) =>
          onChange({ ...filters, category: e.target.value as FilterState['category'] })
        }
        aria-label="Filter by category"
        className="rounded-xl border border-slate-700/80 bg-slate-900/80 px-3 py-2 text-xs text-slate-200 focus:border-cyan-400/60 focus:outline-none"
      >
        <option value="all">All Categories</option>
        {CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>

      <select
        value={filters.status}
        onChange={(e) => onChange({ ...filters, status: e.target.value as FilterState['status'] })}
        aria-label="Filter by status"
        className="rounded-xl border border-slate-700/80 bg-slate-900/80 px-3 py-2 text-xs text-slate-200 focus:border-cyan-400/60 focus:outline-none"
      >
        <option value="all">All Statuses</option>
        <option value="searching">Searching</option>
        <option value="match_found">Match Found</option>
        <option value="verifying">Verifying</option>
        <option value="recovered">Recovered</option>
      </select>

      {hasActive && (
        <button
          type="button"
          onClick={() => onChange({ type: 'all', category: 'all', status: 'all' })}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800/70 px-2.5 py-2 text-xs text-slate-300 hover:text-white transition"
        >
          <RotateCcw className="h-3 w-3" />
          Reset
        </button>
      )}
    </div>
  );
};
