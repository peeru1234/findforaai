import React from 'react';
import { Sparkles } from 'lucide-react';

interface DemoBadgeProps {
  label?: string;
  className?: string;
}

export const DemoBadge: React.FC<DemoBadgeProps> = ({
  label = 'Simulated Demo Data',
  className = '',
}) => {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border border-violet-400/30 bg-violet-500/10 px-2.5 py-0.5 text-[11px] font-mono font-medium text-violet-200 ${className}`}
      title="Phase 1 Frontend Preview — simulated data until backend AI & Supabase pipelines are connected"
    >
      <Sparkles className="h-3 w-3 text-violet-300" />
      {label}
    </span>
  );
};
