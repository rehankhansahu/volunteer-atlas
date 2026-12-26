export const PKT_OFFSET_MS = 5 * 60 * 60 * 1000; // Asia/Karachi UTC+5 (no DST)
export const MIN_EVENT_DURATION_MS = 15 * 60 * 1000;
export const MAX_EVENT_DURATION_MS = 14 * 24 * 60 * 60 * 1000;
export const QR_WINDOW_BEFORE_START_MS = 30 * 60 * 1000;

export type DerivedEventStatus = 'UPCOMING' | 'ONGOING' | 'COMPLETED';

/**
 * Convert a datetime-local string entered in Asia/Karachi (PKT) (e.g. "2027-01-10T09:00")
 * or an ISO string with explicit timezone offset into a UTC Date.
 */
export function parsePktOrIsoToUtc(raw: string): Date | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Date-only fallback: treat as 09:00 PKT
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const d = new Date(`${trimmed}T09:00:00+05:00`);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // datetime-local without timezone: interpret explicitly as Asia/Karachi (+05:00)
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(trimmed)) {
    const withSec = trimmed.length === 16 ? `${trimmed}:00` : trimmed;
    const d = new Date(`${withSec}+05:00`);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const d = new Date(trimmed);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function deriveEventWindowFromDate(eventDate: string): { startAt: Date; endAt: Date } {
  const startAt = new Date(`${eventDate}T09:00:00+05:00`);
  const endAt = new Date(`${eventDate}T17:00:00+05:00`);
  return { startAt, endAt };
}

export function validateEventWindow(
  startAt: Date,
  endAt: Date,
  opts: { requireFutureStart?: boolean; now?: Date } = {}
): string | null {
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
    return 'Valid start and end date/time are required';
  }
  if (endAt.getTime() <= startAt.getTime()) {
    return 'End time must be after start time';
  }
  const duration = endAt.getTime() - startAt.getTime();
  if (duration < MIN_EVENT_DURATION_MS) {
    return 'Event duration must be at least 15 minutes';
  }
  if (duration > MAX_EVENT_DURATION_MS) {
    return 'Event duration cannot exceed 14 days';
  }
  if (opts.requireFutureStart) {
    const now = opts.now ?? new Date();
    if (startAt.getTime() <= now.getTime()) {
      return 'Start time must be in the future';
    }
  }
  return null;
}

export function deriveEventStatus(
  startAt: Date | string | null | undefined,
  endAt: Date | string | null | undefined,
  storedStatus?: string | null,
  now: Date = new Date()
): DerivedEventStatus {
  if (storedStatus === 'COMPLETED') return 'COMPLETED';
  if (!startAt || !endAt) {
    return storedStatus === 'COMPLETED' ? 'COMPLETED' : 'UPCOMING';
  }
  const startMs = new Date(startAt).getTime();
  const endMs = new Date(endAt).getTime();
  const nowMs = now.getTime();
  if (nowMs > endMs) return 'COMPLETED';
  if (nowMs >= startMs) return 'ONGOING';
  return 'UPCOMING';
}

export function isWithinQrCheckInWindow(
  startAt: Date | string | null | undefined,
  endAt: Date | string | null | undefined,
  now: Date = new Date()
): { allowed: boolean; reason?: string } {
  if (!startAt || !endAt) {
    return { allowed: true };
  }
  const startMs = new Date(startAt).getTime();
  const endMs = new Date(endAt).getTime();
  const openMs = startMs - QR_WINDOW_BEFORE_START_MS;
  const nowMs = now.getTime();

  if (nowMs < openMs) {
    return {
      allowed: false,
      reason: `QR check-in opens 30 minutes before the event starts (${formatEventTimeRangePkt(startAt, endAt)}).`,
    };
  }
  if (nowMs > endMs) {
    return {
      allowed: false,
      reason: `QR check-in window has closed because the event ended (${formatEventTimeRangePkt(startAt, endAt)}).`,
    };
  }
  return { allowed: true };
}

export function toPktDateKey(value: Date | string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(value));
  const y = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

export function formatEventTimeRangePkt(
  startAt: Date | string | null | undefined,
  endAt?: Date | string | null | undefined
): string {
  if (!startAt) return 'TBD';
  const start = new Date(startAt);
  if (Number.isNaN(start.getTime())) return 'TBD';

  const dateFmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Karachi',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timeFmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Karachi',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });

  if (!endAt) {
    return `${dateFmt.format(start)}, ${timeFmt.format(start)} PKT`;
  }
  const end = new Date(endAt);
  if (Number.isNaN(end.getTime())) {
    return `${dateFmt.format(start)}, ${timeFmt.format(start)} PKT`;
  }

  const sameDay = toPktDateKey(start) === toPktDateKey(end);
  if (sameDay) {
    return `${dateFmt.format(start)}, ${timeFmt.format(start)} - ${timeFmt.format(end)} PKT`;
  }
  return `${dateFmt.format(start)}, ${timeFmt.format(start)} - ${dateFmt.format(end)}, ${timeFmt.format(end)} PKT`;
}
