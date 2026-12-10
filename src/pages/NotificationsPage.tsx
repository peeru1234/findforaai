import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, PackageCheck, Shield, Sparkles } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { DemoBadge } from '../components/DemoBadge';
import { EmptyState } from '../components/EmptyState';
import { useAppData } from '../context/AppDataContext';
import type { NotificationItem } from '../types';

export const NotificationsPage: React.FC = () => {
  const { notifications, unreadCount, markNotificationRead, markAllNotificationsRead } =
    useAppData();
  const [filter, setFilter] = useState<'all' | NotificationItem['type']>('all');

  const filtered = useMemo(
    () => notifications.filter((n) => (filter === 'all' ? true : n.type === filter)),
    [notifications, filter]
  );

  return (
    <AppShell>
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Bell className="h-6 w-6 text-cyan-300" />
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                Notifications
              </h1>
              <DemoBadge label="Demo Feed" />
            </div>
            <p className="mt-1 text-sm text-slate-400">
              {unreadCount} unread alerts across matches, verifications, and recovery handoffs.
            </p>
          </div>

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllNotificationsRead}
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-4 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20 transition"
            >
              <CheckCheck className="h-4 w-4" />
              Mark All Read
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {(['all', 'match', 'verification', 'recovery', 'reminder', 'security', 'system'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setFilter(t)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-medium capitalize transition ${
                filter === t
                  ? 'border-cyan-400 bg-cyan-500/15 text-cyan-200'
                  : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={Bell}
            title="No notifications in this category"
            description="Switch filters above to see other alerts."
            actionLabel="Show All"
            onAction={() => setFilter('all')}
          />
        ) : (
          <div className="space-y-3">
            {filtered.map((n) => {
              const Icon =
                n.type === 'match'
                  ? Sparkles
                  : n.type === 'verification' || n.type === 'security'
                    ? Shield
                    : n.type === 'recovery'
                      ? PackageCheck
                      : Bell;
              return (
                <div
                  key={n.id}
                  className={`glass-panel rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    !n.read ? 'border-cyan-400/40 bg-cyan-500/5' : ''
                  }`}
                >
                  <div className="flex items-start gap-3.5">
                    <div className="rounded-xl border border-slate-700 bg-slate-900 p-2.5 text-cyan-300">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-display text-sm font-semibold text-white">{n.title}</p>
                        {!n.read && (
                          <span className="rounded-full bg-cyan-400 px-2 py-0.5 text-[10px] font-bold text-slate-950">
                            NEW
                          </span>
                        )}
                        <span className="font-mono text-[11px] text-slate-500">{n.timestamp}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-300">{n.message}</p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {!n.read && (
                      <button
                        type="button"
                        onClick={() => markNotificationRead(n.id)}
                        className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:text-white"
                      >
                        Mark Read
                      </button>
                    )}
                    {n.actionUrl && (
                      <Link
                        to={n.actionUrl}
                        onClick={() => markNotificationRead(n.id)}
                        className="rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20"
                      >
                        Open
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
};
