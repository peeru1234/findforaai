import React from 'react';
import { motion } from 'framer-motion';
import { Activity, CheckCircle2, Eye, KeyRound, MapPin, ShieldCheck, Sparkles } from 'lucide-react';
import type { AIAgentInfo } from '../types';

interface AgentActivityCardProps {
  agent: AIAgentInfo;
  compact?: boolean;
}

const STATUS_LABELS: Record<AIAgentInfo['status'], { label: string; dot: string; badge: string }> = {
  scanning: {
    label: 'Scanning',
    dot: 'bg-cyan-400',
    badge: 'bg-cyan-500/15 text-cyan-300 border-cyan-400/30',
  },
  analyzing: {
    label: 'Analyzing',
    dot: 'bg-blue-400',
    badge: 'bg-blue-500/15 text-blue-300 border-blue-400/30',
  },
  matched: {
    label: 'Aligned',
    dot: 'bg-emerald-400',
    badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
  },
  verifying: {
    label: 'Verifying',
    dot: 'bg-amber-400',
    badge: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
  },
  idle: {
    label: 'Standby',
    dot: 'bg-slate-400',
    badge: 'bg-slate-500/15 text-slate-300 border-slate-400/30',
  },
};

function getAgentIcon(id: string) {
  if (id.includes('vision')) return Eye;
  if (id.includes('semantic')) return Sparkles;
  if (id.includes('spatial')) return MapPin;
  if (id.includes('clue')) return KeyRound;
  if (id.includes('verify')) return ShieldCheck;
  return CheckCircle2;
}

export const AgentActivityCard: React.FC<AgentActivityCardProps> = ({ agent, compact = false }) => {
  const Icon = getAgentIcon(agent.id);
  const st = STATUS_LABELS[agent.status];

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="glass-panel glass-panel-hover rounded-2xl p-4 sm:p-5 relative overflow-hidden"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-500/10 border border-cyan-400/25 text-cyan-300">
            <Icon className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-display text-sm font-semibold text-white">{agent.name}</h3>
            </div>
            <span className="text-[11px] font-mono text-slate-400">{agent.codename}</span>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${st.badge}`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${st.dot} ${agent.status !== 'idle' ? 'animate-pulse' : ''}`} />
          {st.label}
        </span>
      </div>

      {!compact && <p className="mt-3 text-xs leading-relaxed text-slate-300">{agent.description}</p>}

      <div className="mt-4 rounded-xl bg-slate-950/60 border border-slate-800/80 px-3 py-2">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1 font-mono">
            <Activity className="h-3 w-3 text-cyan-400" />
            {agent.currentTask}
          </span>
          <span className="font-mono text-slate-500">{agent.lastHeartbeat}</span>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between text-xs">
        <span className="text-slate-400">Signal Weight (Demo)</span>
        <span className="font-mono font-semibold text-cyan-300">{agent.confidenceContribution}%</span>
      </div>
    </motion.div>
  );
};
