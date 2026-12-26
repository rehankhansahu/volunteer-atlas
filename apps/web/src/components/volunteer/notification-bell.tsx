'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';
import {
  isNotificationSoundMuted,
  setNotificationSoundMuted,
  unlockNotificationAudio,
} from '@/lib/notification-sound';
import type { NotificationItem } from '@/lib/types';

function formatNotifTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
  }).format(date);
}

export function NotificationBell() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMuted(isNotificationSoundMuted());
  }, []);

  const { data } = useQuery({
    queryKey: ['notifications', 'dropdown'],
    queryFn: async () => {
      return apiFetch<{ data: NotificationItem[]; unreadCount: number }>(
        '/notifications?limit=10&page=1'
      );
    },
    staleTime: 30_000,
  });

  const items = data?.data ?? [];
  const unreadCount = data?.unreadCount ?? 0;

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.title = unreadCount > 0 ? `(${unreadCount}) Volunteer Atlas` : 'Volunteer Atlas';
    return () => {
      document.title = 'Volunteer Atlas';
    };
  }, [unreadCount]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onClickOutside);
    };
  }, [open]);

  const markReadMutation = useMutation({
    mutationFn: async (id: string) =>
      apiFetch(`/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const markAllMutation = useMutation({
    mutationFn: async () => apiFetch('/notifications/read-all', { method: 'POST' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const badgeText = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => {
          unlockNotificationAudio();
          setOpen((prev) => !prev);
        }}
        className="relative inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] text-[var(--tx)] transition-colors hover:border-[var(--ac)] hover:text-[var(--ac)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ac)]"
      >
        <i className="bi bi-bell text-[15px]" aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            data-testid="notif-badge"
            aria-hidden="true"
            className="absolute -top-1.5 -right-1.5 inline-flex min-w-[18px] items-center justify-center rounded-full bg-[var(--ac)] px-1 py-0.5 text-[10px] leading-none font-bold text-white"
          >
            {badgeText}
          </span>
        )}
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Notifications list"
          className="absolute right-0 z-50 mt-2 w-[320px] max-w-[calc(100vw-24px)] overflow-hidden rounded-[12px] border border-[var(--bd)] bg-[var(--sf)] shadow-lg"
        >
          <div className="flex items-center justify-between border-b border-[var(--bd)] px-4 py-2.5">
            <span className="text-[13.5px] font-semibold text-[var(--tx)]">Notifications</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label={muted ? 'Unmute notification sound' : 'Mute notification sound'}
                title={muted ? 'Unmute sound' : 'Mute sound'}
                onClick={() => {
                  const next = !muted;
                  setMuted(next);
                  setNotificationSoundMuted(next);
                  if (!next) unlockNotificationAudio();
                }}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[6px] border border-[var(--bd)] bg-[var(--bg)] text-[var(--mu)] hover:border-[var(--ac)] hover:text-[var(--tx)]"
              >
                <i
                  className={`bi ${muted ? 'bi-volume-mute' : 'bi-volume-up'}`}
                  aria-hidden="true"
                />
              </button>
              {unreadCount > 0 && (
                <button
                  type="button"
                  disabled={markAllMutation.isPending}
                  onClick={() => markAllMutation.mutate()}
                  className="cursor-pointer rounded-[6px] border border-[var(--bd)] bg-[var(--bg)] px-2 py-1 text-[11.5px] font-medium text-[var(--ac-text)] hover:border-[var(--ac)]"
                >
                  Mark all read
                </button>
              )}
            </div>
          </div>

          <div className="max-h-[320px] overflow-y-auto">
            {items.length === 0 ? (
              <div className="px-4 py-8 text-center text-[13px] text-[var(--mu)]">
                No notifications yet.
              </div>
            ) : (
              items.map((item) => {
                const isRead = Boolean(item.read_at);
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    onClick={async () => {
                      if (!isRead) {
                        await markReadMutation.mutateAsync(item.id).catch(() => undefined);
                      }
                      setOpen(false);
                      if (item.link) {
                        router.push(item.link);
                      }
                    }}
                    className={`flex w-full cursor-pointer items-start gap-2.5 border-b border-[var(--bd)] px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-[var(--ac-soft)] ${
                      isRead ? 'bg-[var(--sf)]' : 'bg-[var(--ac-tint)]/40'
                    }`}
                  >
                    <span
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                        isRead ? 'bg-transparent' : 'bg-[var(--ac)]'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[13px] font-semibold text-[var(--tx)]">
                          {item.title}
                        </span>
                        <span className="shrink-0 text-[11px] text-[var(--mu)]">
                          {formatNotifTime(item.created_at)}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-[12px] text-[var(--mu)]">
                        {item.body}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="border-t border-[var(--bd)] bg-[var(--bg)] px-4 py-2 text-center">
            <Link
              href="/volunteer/notifications"
              onClick={() => setOpen(false)}
              className="text-[12.5px] font-medium text-[var(--ac-text)] no-underline hover:underline"
            >
              View all notifications
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
