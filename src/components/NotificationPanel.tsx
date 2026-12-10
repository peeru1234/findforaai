import React from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, Shield, Sparkles, PackageCheck, ArrowRight } from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import type { NotificationItem } from '../types';

interface NotificationPanelProps {
  onClose?: () => void;
  maxItems?: number;
}

function getNotifIcon(type: NotificationItem['type']) {
  switch (type) {
    case 'match':
      return Sparkles;
    case 'verification':
      return Shield;
    case 'recovery':
      return PackageCheck;
    default:
      return Bell;
  }
}

export const NotificationPanel: React.FC<NotificationPanelProps> = ({
  onClose,
  maxItems = 5,
}) => {
  const { notifications, unreadCount, markNotificationRead, markAllNotificationsRead } =
    useAppData();

  const items = notifications.slice(0, maxItems);

  return (
    <div className="glass-panel w-80 sm:w-96 rounded-2xl p-4 shadow-2xl">
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <span className="font-display text-sm font-semibold text-white">Notifications</span>
          {unreadCount > 0 && (
            <span className="rounded-full bg-cyan-500/20 border border-cyan-400/30 px-2 py-0.5 text-[11px] font-mono text-cyan-300">
              {unreadCount} new
            </span>
          )}
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={markAllNotificationsRead}
            className="inline-flex items-center gap-1 text-xs text-cyan-300 hover:text-cyan-200"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            Mark all read
          </button>
        )}
      </div>

      <div className="mt-3 space-y-2 max-h-80 overflow-y-auto pr-1">
        {items.map((n) => {
          const Icon = getNotifIcon(n.type);
          return (
            <Link
              key={n.id}
              to={n.actionUrl || '/notifications'}
              onClick={() => {
                markNotificationRead(n.id);
                onClose?.();
              }}
              className={`block rounded-xl border p-3 transition ${
                n.read
                  ? 'border-slate-800/80 bg-slate-900/40 hover:border-slate-700'
                  : 'border-cyan-400/30 bg-cyan-500/10 hover:border-cyan-300/50'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5 rounded-lg bg-slate-900/90 p-1.5 text-cyan-300">
                  <Icon className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-xs font-semibold text-white">{n.title}</p>
                    <span className="shrink-0 text-[10px] font-mono text-slate-400">
                      {n.timestamp}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-300">{n.message}</p>
                </div>
              </div>
            </Link>
          );
        })}
      </div>

      <Link
        to="/notifications"
        onClick={onClose}
        className="mt-3 flex items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/60 py-2 text-xs font-medium text-cyan-300 hover:border-cyan-400/40 transition"
      >
        View all notifications
        <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
};
