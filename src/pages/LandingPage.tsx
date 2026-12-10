import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Compass,
  Database,
  EyeOff,
  FilePlus2,
  Fingerprint,
  Lock,
  Radar,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { BrandLogo } from '../components/BrandLogo';
import { DemoBadge } from '../components/DemoBadge';
import { AgentActivityCard } from '../components/AgentActivityCard';
import { PLATFORM_DEMO_STATS, SIX_AI_AGENTS } from '../data/demoData';

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Report With Rich Forensic Context',
    description:
      'Owners log lost items with photos and public characteristics. Finders log found items with private identifying clues kept strictly off public search.',
    icon: FilePlus2,
  },
  {
    step: '02',
    title: 'Six-Agent Investigation Pipeline',
    description:
      'Specialized vision, semantic, spatial-temporal, and clue cross-check agents score candidate matches across campus zones and event venues.',
    icon: Radar,
  },
  {
    step: '03',
    title: 'Zero-Leakage Ownership Challenge',
    description:
      'Claimants answer verification questions derived from hidden finder clues without ever exposing sensitive details to unverified browsers.',
    icon: Fingerprint,
  },
  {
    step: '04',
    title: 'Verified Smart Locker & Desk Recovery',
    description:
      'Once verified, FINDORA coordinates a safe campus security desk or smart-locker handoff with a full chain-of-custody audit trail.',
    icon: ShieldCheck,
  },
];

export const LandingPage: React.FC = () => {
  return (
    <div className="min-h-screen flex flex-col bg-[#080D1B] text-slate-100">
      <Navbar />

      {/* Hero Section */}
      <section className="relative overflow-hidden cyber-grid border-b border-slate-800/70">
        <div className="pointer-events-none absolute -top-24 left-1/2 h-96 w-[48rem] -translate-x-1/2 rounded-full bg-gradient-to-r from-cyan-500/20 via-blue-600/20 to-violet-600/20 blur-3xl" />

        <div className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:py-24">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55 }}
              className="lg:col-span-7 space-y-6"
            >
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-2 rounded-full border border-cyan-400/35 bg-cyan-500/10 px-3.5 py-1 text-xs font-mono text-cyan-200">
                  <span className="h-2 w-2 rounded-full bg-cyan-400 animate-pulse" />
                  FINDORA AI • Phase 1 Frontend Interface
                </span>
                <DemoBadge label="Demo Data Simulation" />
              </div>

              <h1 className="font-display text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-6xl leading-[1.08]">
                FINDORA AI —{' '}
                <span className="glow-text">The Lost &amp; Found Detective</span>
              </h1>

              <p className="text-lg sm:text-xl font-medium text-cyan-200/95">
                Every lost item has a story. AI finds its way home.
              </p>

              <p className="max-w-2xl text-sm sm:text-base leading-relaxed text-slate-300">
                An intelligent investigation platform built for universities, colleges, campuses,
                public spaces, and large events. Report lost or found belongings, inspect
                multi-agent forensic correlations, verify true ownership privately, and coordinate
                secure handoffs.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link
                  to="/dashboard"
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 via-blue-600 to-violet-600 px-6 py-3.5 text-sm font-semibold text-white shadow-[0_0_28px_rgba(34,211,238,0.28)] hover:brightness-110 transition"
                >
                  Get Started
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/report/lost"
                  className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/40 bg-cyan-500/10 px-5 py-3.5 text-sm font-semibold text-cyan-200 hover:bg-cyan-500/20 transition"
                >
                  <FilePlus2 className="h-4 w-4" />
                  Report Lost Item
                </Link>
                <Link
                  to="/report/found"
                  className="inline-flex items-center gap-2 rounded-xl border border-violet-400/40 bg-violet-500/10 px-5 py-3.5 text-sm font-semibold text-violet-200 hover:bg-violet-500/20 transition"
                >
                  <Compass className="h-4 w-4" />
                  Report Found Item
                </Link>
              </div>
            </motion.div>

            {/* Animated AI Investigation Preview Console */}
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.6, delay: 0.1 }}
              className="lg:col-span-5"
            >
              <div className="glass-panel relative overflow-hidden rounded-3xl p-5 sm:p-6">
                <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-cyan-400/15 to-transparent animate-scanline" />

                <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                  <div className="flex items-center gap-2.5">
                    <Radar className="h-5 w-5 text-cyan-400 animate-spin" style={{ animationDuration: '8s' }} />
                    <div>
                      <p className="font-display text-sm font-semibold text-white">
                        Live Investigation Preview
                      </p>
                      <p className="text-[11px] font-mono text-slate-400">
                        CASE-FA-901 • Simulated Telemetry
                      </p>
                    </div>
                  </div>
                  <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[11px] text-emerald-300">
                    96% Match
                  </span>
                </div>

                <div className="mt-4 space-y-3">
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono text-cyan-300">IRIS-V4 Vision Forensic</span>
                      <span className="font-mono text-slate-400">97% similarity</span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div className="h-full w-[97%] rounded-full bg-gradient-to-r from-cyan-400 to-blue-500" />
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono text-violet-300">CHRONO-G7 Spatial-Temporal</span>
                      <span className="font-mono text-slate-400">42m • 35m delta</span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div className="h-full w-[98%] rounded-full bg-gradient-to-r from-violet-400 to-cyan-400" />
                    </div>
                  </div>

                  <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/5 p-3.5 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <Lock className="h-4 w-4 text-emerald-300" />
                      <div>
                        <p className="text-xs font-semibold text-white">Private Clues Shielded</p>
                        <p className="text-[11px] text-slate-400">
                          3 hidden clues staged for owner challenge
                        </p>
                      </div>
                    </div>
                    <Link
                      to="/investigation"
                      className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-cyan-300 hover:border-cyan-400/50 transition"
                    >
                      Inspect
                    </Link>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Platform Statistics (Clearly Labelled Demo Data) */}
      <section className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-white">
              Platform Benchmarks
            </h2>
            <p className="text-xs text-slate-400">
              Illustrative pilot targets and simulated demo figures — not live production telemetry.
            </p>
          </div>
          <DemoBadge label="Clearly Labelled Demo Data" />
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PLATFORM_DEMO_STATS.map((stat) => (
            <div key={stat.label} className="glass-panel rounded-2xl p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                {stat.label}
              </p>
              <p className="mt-2 font-display text-3xl font-bold text-cyan-300">{stat.value}</p>
              <p className="mt-1.5 text-xs text-slate-400">{stat.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6">
        <div className="max-w-2xl">
          <span className="font-mono text-xs uppercase tracking-widest text-cyan-400">
            Investigation Workflow
          </span>
          <h2 className="mt-2 font-display text-3xl font-bold text-white">
            How FINDORA AI Resolves Every Case
          </h2>
          <p className="mt-2 text-sm text-slate-300">
            From intake to verified locker handoff, every stage is engineered to maximize match
            precision while protecting finder privacy and preventing fraudulent claims.
          </p>
        </div>

        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {HOW_IT_WORKS.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.step} className="glass-panel glass-panel-hover rounded-2xl p-5">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-400/25 bg-cyan-500/10 text-cyan-300">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="font-mono text-xs font-bold text-slate-500">STEP {item.step}</span>
                </div>
                <h3 className="mt-4 font-display text-base font-semibold text-white">
                  {item.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-300">{item.description}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Six AI Agents Introduction */}
      <section id="ai-agents" className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-widest text-violet-300">
              <Sparkles className="h-3.5 w-3.5" />
              Multi-Agent Architecture (Simulated Preview)
            </span>
            <h2 className="mt-2 font-display text-3xl font-bold text-white">
              Meet the Six Specialized AI Detective Agents
            </h2>
            <p className="mt-2 text-sm text-slate-300">
              Each agent inspects a distinct forensic dimension. Live backend inference connects in
              Phase 2; current activity cards demonstrate the investigation room interface.
            </p>
          </div>
          <Link
            to="/investigation"
            className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-4 py-2.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20 transition"
          >
            Open AI Investigation Room
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {SIX_AI_AGENTS.map((agent) => (
            <AgentActivityCard key={agent.id} agent={agent} />
          ))}
        </div>
      </section>

      {/* Security and Privacy Section */}
      <section id="security" className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6">
        <div className="glass-panel rounded-3xl p-6 sm:p-10">
          <div className="grid gap-8 lg:grid-cols-12 items-center">
            <div className="lg:col-span-6 space-y-4">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-xs font-mono text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                Privacy-First Investigation Architecture
              </span>
              <h2 className="font-display text-3xl font-bold text-white">
                Built for Zero-Leakage Verification &amp; Institutional Security
              </h2>
              <p className="text-sm leading-relaxed text-slate-300">
                Lost &amp; Found platforms fail when bad actors browse public descriptions to claim
                valuable electronics. FINDORA AI separates public traits from encrypted private clues
                and enforces strict server-side authorization boundaries.
              </p>
            </div>

            <div className="lg:col-span-6 grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
                <EyeOff className="h-5 w-5 text-cyan-300" />
                <h3 className="mt-3 font-display text-sm font-semibold text-white">
                  Private Clues Never Public
                </h3>
                <p className="mt-1.5 text-xs text-slate-400">
                  Finder-entered private clues (serial fragments, lockscreen details, pouch contents)
                  are stripped from all public search projections.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
                <Database className="h-5 w-5 text-violet-300" />
                <h3 className="mt-3 font-display text-sm font-semibold text-white">
                  Supabase RLS Ready
                </h3>
                <p className="mt-1.5 text-xs text-slate-400">
                  Auth flows are prepared for Supabase Auth &amp; PostgreSQL Row-Level Security.
                  Admin authorization is never trusted to frontend-only flags.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto border-t border-slate-800/80 bg-[#050914]">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div>
            <BrandLogo size="sm" showTagline />
            <p className="mt-2 text-xs text-slate-400">
              Every lost item has a story. AI finds its way home.
            </p>
          </div>
          <div className="flex flex-wrap gap-5 text-xs text-slate-400">
            <Link to="/dashboard" className="hover:text-cyan-300">
              Dashboard
            </Link>
            <Link to="/investigation" className="hover:text-cyan-300">
              Investigation Room
            </Link>
            <Link to="/map" className="hover:text-cyan-300">
              Campus Map
            </Link>
            <Link to="/report/lost" className="hover:text-cyan-300">
              Report Lost
            </Link>
            <Link to="/report/found" className="hover:text-cyan-300">
              Report Found
            </Link>
            <Link to="/login" className="hover:text-cyan-300">
              Sign In
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
};
