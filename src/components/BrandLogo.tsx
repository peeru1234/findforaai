import React from 'react';
import { Link } from 'react-router-dom';

interface BrandLogoProps {
  to?: string;
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  to = '/',
  size = 'md',
  showTagline = false,
}) => {
  const iconDim = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-12 w-12' : 'h-10 w-10';
  const titleSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';

  return (
    <Link to={to} className="inline-flex items-center gap-3 group focus:outline-none">
      <div
        className={`relative flex ${iconDim} items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500/20 via-blue-600/20 to-violet-600/25 border border-cyan-400/35 shadow-[0_0_24px_rgba(34,211,238,0.22)] group-hover:border-cyan-300/60 transition-all`}
      >
        <svg viewBox="0 0 36 36" className="w-6 h-6 text-cyan-300" fill="none">
          <circle cx="16" cy="16" r="9.5" stroke="currentColor" strokeWidth="2.2" />
          <circle cx="16" cy="16" r="4" stroke="#A78BFA" strokeWidth="1.8" strokeDasharray="3 2" />
          <circle cx="16" cy="16" r="1.8" fill="#22D3EE" />
          <path
            d="M23 23L30.5 30.5"
            stroke="url(#findora-grad)"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <defs>
            <linearGradient id="findora-grad" x1="23" y1="23" x2="31" y2="31">
              <stop stopColor="#22D3EE" />
              <stop offset="1" stopColor="#8B5CF6" />
            </linearGradient>
          </defs>
        </svg>
        <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-cyan-400 animate-ping opacity-75" />
        <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-cyan-400" />
      </div>
      <div className="flex flex-col">
        <div className="flex items-center gap-1.5">
          <span className={`font-display font-bold tracking-tight text-white ${titleSize}`}>
            FINDORA <span className="text-cyan-400">AI</span>
          </span>
        </div>
        {showTagline && (
          <span className="text-[11px] font-mono uppercase tracking-widest text-slate-400">
            The Lost &amp; Found Detective
          </span>
        )}
      </div>
    </Link>
  );
};
