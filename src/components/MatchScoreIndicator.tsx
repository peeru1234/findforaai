import React from 'react';

interface MatchScoreIndicatorProps {
  score: number;
  variant?: 'ring' | 'bar';
  size?: 'sm' | 'md' | 'lg';
  label?: string;
}

export const MatchScoreIndicator: React.FC<MatchScoreIndicatorProps> = ({
  score,
  variant = 'ring',
  size = 'md',
  label = 'Match Confidence',
}) => {
  const clamped = Math.max(0, Math.min(100, score));
  const colorClass =
    clamped >= 85
      ? 'text-cyan-300 stroke-cyan-400'
      : clamped >= 65
        ? 'text-blue-300 stroke-blue-400'
        : 'text-amber-300 stroke-amber-400';

  if (variant === 'bar') {
    return (
      <div className="w-full">
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <span className="text-slate-300">{label}</span>
          <span className="font-mono font-semibold text-cyan-300">{clamped}%</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800/90">
          <div
            className="h-full rounded-full bg-gradient-to-r from-blue-500 via-cyan-400 to-violet-400 transition-all duration-500"
            style={{ width: `${clamped}%` }}
          />
        </div>
      </div>
    );
  }

  const dim = size === 'sm' ? 56 : size === 'lg' ? 104 : 76;
  const strokeWidth = size === 'sm' ? 5 : 7;
  const radius = (dim - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="inline-flex flex-col items-center gap-1.5">
      <div className="relative flex items-center justify-center" style={{ width: dim, height: dim }}>
        <svg width={dim} height={dim} className="-rotate-90">
          <circle
            cx={dim / 2}
            cy={dim / 2}
            r={radius}
            strokeWidth={strokeWidth}
            className="fill-none stroke-slate-800"
          />
          <circle
            cx={dim / 2}
            cy={dim / 2}
            r={radius}
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            className={`fill-none transition-all duration-700 ${colorClass}`}
          />
        </svg>
        <span
          className={`absolute font-mono font-bold ${
            size === 'sm' ? 'text-xs' : size === 'lg' ? 'text-xl' : 'text-sm'
          } text-white`}
        >
          {clamped}%
        </span>
      </div>
      {label && <span className="text-[11px] font-medium text-slate-400">{label}</span>}
    </div>
  );
};
