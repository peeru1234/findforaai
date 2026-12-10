import React from 'react';
import { motion } from 'framer-motion';
import type { LucideIcon } from 'lucide-react';

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: LucideIcon;
  trend?: string;
  accent?: 'cyan' | 'blue' | 'violet' | 'emerald' | 'amber';
  isDemo?: boolean;
}

const ACCENT_MAP = {
  cyan: 'from-cyan-500/20 to-cyan-500/5 border-cyan-400/25 text-cyan-300',
  blue: 'from-blue-500/20 to-blue-500/5 border-blue-400/25 text-blue-300',
  violet: 'from-violet-500/20 to-violet-500/5 border-violet-400/25 text-violet-300',
  emerald: 'from-emerald-500/20 to-emerald-500/5 border-emerald-400/25 text-emerald-300',
  amber: 'from-amber-500/20 to-amber-500/5 border-amber-400/25 text-amber-300',
};

export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  subtitle,
  icon: Icon,
  trend,
  accent = 'cyan',
  isDemo = true,
}) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="glass-panel glass-panel-hover rounded-2xl p-5 relative overflow-hidden"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">{title}</p>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span className="font-display text-3xl font-bold text-white">{value}</span>
            {trend && (
              <span className="rounded-md bg-cyan-500/10 border border-cyan-400/20 px-1.5 py-0.5 text-[11px] font-mono text-cyan-300">
                {trend}
              </span>
            )}
          </div>
          {subtitle && <p className="mt-1.5 text-xs text-slate-400">{subtitle}</p>}
        </div>
        <div
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br border ${ACCENT_MAP[accent]}`}
        >
          <Icon className="h-5 w-5" />
        </div>
      </div>
      {isDemo && (
        <span className="mt-3 inline-block text-[10px] font-mono uppercase tracking-widest text-slate-500">
          Demo metric
        </span>
      )}
    </motion.div>
  );
};
