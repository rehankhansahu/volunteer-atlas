const PKT_TIMEZONE = 'Asia/Karachi';

export type DerivedEventStatus = 'UPCOMING' | 'ONGOING' | 'COMPLETED';

function toDate(value?: string | Date | null): Date | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatEventTimeRangePkt(
  startAt?: string | Date | null,
  endAt?: string | Date | null,
  fallbackDate?: string | null
): string {
  const start = toDate(startAt);
  const end = toDate(endAt);

  if (!start || !end) {
    if (!fallbackDate) return 'Schedule TBA';
    const d = toDate(fallbackDate);
    if (!d) return fallbackDate;
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: PKT_TIMEZONE,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(d);
  }

  const dateFmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: PKT_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timeFmt = new Intl.DateTimeFormat('en-US', {
    timeZone: PKT_TIMEZONE,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });

  const startDate = dateFmt.format(start);
  const endDate = dateFmt.format(end);
  const startTime = timeFmt.format(start);
  const endTime = timeFmt.format(end);

  if (startDate === endDate) {
    return `${startDate}, ${startTime} - ${endTime} PKT`;
  }
  return `${startDate}, ${startTime} - ${endDate}, ${endTime} PKT`;
}

export function utcToPktInputValue(
  value?: string | Date | null,
  fallbackDate?: string | null,
  fallbackTime = '09:00'
): string {
  const d = toDate(value);
  if (!d) {
    if (!fallbackDate) return '';
    const datePart = fallbackDate.slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(datePart) ? `${datePart}T${fallbackTime}` : '';
  }

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: PKT_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '00';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')}T${hour}:${get('minute')}`;
}

export function pktInputToIso(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    const d = new Date(`${trimmed}:00+05:00`);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const d = new Date(trimmed);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function validateEventWindowClient(
  startInput: string,
  endInput: string,
  requireFuture = false
): string | null {
  const startIso = pktInputToIso(startInput);
  const endIso = pktInputToIso(endInput);
  if (!startIso || !endIso) return 'Please select valid start and end date/time values.';
  const startMs = new Date(startIso).getTime();
  const endMs = new Date(endIso).getTime();
  if (endMs <= startMs) return 'End date & time must be after start date & time.';
  const durationMinutes = (endMs - startMs) / 60_000;
  if (durationMinutes < 15) return 'Event duration must be at least 15 minutes.';
  if (durationMinutes > 14 * 24 * 60) return 'Event duration cannot exceed 14 days.';
  if (requireFuture && startMs < Date.now()) {
    return 'Event start time must be in the future.';
  }
  return null;
}

export function deriveEventStatus(
  startAt?: string | Date | null,
  endAt?: string | Date | null,
  fallbackStatus?: string | null
): DerivedEventStatus {
  if (fallbackStatus?.toUpperCase() === 'COMPLETED') return 'COMPLETED';
  const start = toDate(startAt);
  const end = toDate(endAt);
  if (!start || !end) return 'UPCOMING';
  const now = Date.now();
  if (now < start.getTime()) return 'UPCOMING';
  if (now <= end.getTime()) return 'ONGOING';
  return 'COMPLETED';
}

export function eventStatusBadgeVariant(
  status?: DerivedEventStatus | string | null
): 'accent' | 'success' | 'muted' {
  switch (status?.toUpperCase()) {
    case 'ONGOING':
      return 'success';
    case 'COMPLETED':
      return 'muted';
    default:
      return 'accent';
  }
}

export function eventsOverlap(
  aStart?: string | Date | null,
  aEnd?: string | Date | null,
  bStart?: string | Date | null,
  bEnd?: string | Date | null
): boolean {
  const as = toDate(aStart)?.getTime();
  const ae = toDate(aEnd)?.getTime();
  const bs = toDate(bStart)?.getTime();
  const be = toDate(bEnd)?.getTime();
  if (!as || !ae || !bs || !be) return false;
  return as < be && bs < ae;
}
