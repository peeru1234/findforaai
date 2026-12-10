import React from 'react';
import { motion } from 'framer-motion';

export interface BarChartDatum {
  label: string;
  value: number;
  sublabel?: string;
}

interface AnalyticsBarChartProps {
  title: string;
  data: BarChartDatum[];
  accent?: 'cyan' | 'rose' | 'emerald' | 'violet';
  emptyLabel?: string;
}

const BAR_GRADIENT = {
  cyan: 'from-cyan-400 to-blue-500',
  rose: 'from-rose-400 to-pink-500',
  emerald: 'from-emerald-400 to-cyan-500',
  violet: 'from-violet-400 to-indigo-500',
};

export const AnalyticsBarChart: React.FC<AnalyticsBarChartProps> = ({
  title,
  data,
  accent = 'cyan',
  emptyLabel = 'No records yet.',
}) => {
  const maxVal = Math.max(1, ...data.map((d) => d.value));

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
      <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-300">
        {title}
      </h3>
      {data.length === 0 ? (
        <p className="text-xs text-slate-500">{emptyLabel}</p>
      ) : (
        <div className="space-y-2.5">
          {data.map((item) => {
            const pct = Math.max(6, Math.round((item.value / maxVal) * 100));
            return (
              <div key={item.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="truncate text-slate-200">{item.label}</span>
                  <span className="font-mono text-[11px] text-cyan-300">
                    {item.value}
                    {item.sublabel ? ` (${item.sublabel})` : ''}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800/90">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${pct}%` }}
                    transition={{ duration: 0.45 }}
                    className={`h-full rounded-full bg-gradient-to-r ${BAR_GRADIENT[accent]}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
