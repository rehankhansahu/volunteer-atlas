'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Image from 'next/image';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AlertBanner } from '@/components/clean-pro';
import { AdminShell } from '@/components/layouts/admin-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Select } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch, callRpc } from '@/lib/api';
import type { EventCheckInQrPayload } from '@/lib/types';
import { formatDate } from '@/lib/utils';

interface AttendanceFormResponse {
  event: { id: string; event_name: string; event_date: string };
  volunteers: Array<{
    volunteer_id: string;
    volunteer_name: string;
    volunteer_department: string | null;
    attendance_status: 'present' | 'absent' | null;
  }>;
}

export default function AdminManageAttendancePage() {
  const { eventId } = useParams<{ eventId: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [statusMap, setStatusMap] = useState<Record<string, 'present' | 'absent'>>({});
  const [dirtyMap, setDirtyMap] = useState<Record<string, boolean>>({});
  const [showQr, setShowQr] = useState(false);
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['attendance', 'form', eventId],
    queryFn: async () => {
      const res = await apiFetch<{ data: AttendanceFormResponse }>(`/attendance/events/${eventId}`);
      return res.data;
    },
  });

  const {
    data: qrData,
    isFetching: qrLoading,
    refetch: refetchQr,
  } = useQuery({
    queryKey: ['attendance', 'qr', eventId],
    enabled: showQr,
    queryFn: async () => {
      const res = await apiFetch<{ data: EventCheckInQrPayload }>(
        `/attendance/events/${eventId}/qr`
      );
      return res.data;
    },
  });

  useEffect(() => {
    if (data?.volunteers) {
      setStatusMap((prev) => {
        const next: Record<string, 'present' | 'absent'> = { ...prev };
        for (const v of data.volunteers) {
          if (!dirtyMap[v.volunteer_id]) {
            next[v.volunteer_id] = v.attendance_status ?? 'present';
          }
        }
        return next;
      });
    }
  }, [data, dirtyMap]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const records = Object.entries(statusMap).map(([volunteerId, status]) => ({
        volunteerId,
        status,
      }));
      return callRpc('bulkMarkAttendance', { eventId, records });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['attendance'] });
      router.push('/admin/attendance');
    },
  });

  const copyValue = async (label: string, text: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      setCopiedLabel(label);
      setTimeout(() => setCopiedLabel(null), 2000);
    }
  };

  return (
    <AdminShell title="Mark Attendance">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h5 className="m-0 text-[20px] font-bold text-[var(--tx)]">Mark Attendance</h5>
          {data?.event && (
            <small className="text-[var(--mu)]">
              {data.event.event_name} &mdash; {formatDate(data.event.event_date)}
            </small>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setShowQr((prev) => !prev)}>
            <i className="bi bi-qr-code" />
            {showQr ? 'Hide Check-In QR' : 'Show Check-In QR'}
          </Button>
          <Link
            href="/admin/attendance"
            className="inline-flex items-center rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--tx)] no-underline hover:border-[var(--ac)] hover:text-[var(--ac)]"
          >
            <i className="bi bi-arrow-left mr-1.5" />
            Back
          </Link>
        </div>
      </div>

      {showQr && (
        <Card className="mb-5 border-[var(--ac-border)]">
          <CardBody className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
            {qrLoading || !qrData ? (
              <Skeleton className="h-[190px] w-[190px]" />
            ) : (
              <>
                <div className="shrink-0 overflow-hidden rounded-[10px] border border-[var(--bd)] bg-[var(--bg)] p-1.5">
                  <Image
                    src={qrData.qrDataUrl}
                    alt={`Check-In QR for ${qrData.eventName}`}
                    width={180}
                    height={180}
                    unoptimized
                    className="rounded-[6px]"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <Badge variant="success">Live Socket.IO Enabled</Badge>
                    <span className="text-[12px] text-[var(--mu)]">
                      Valid {qrData.expiresInHours}h
                    </span>
                  </div>
                  <h6 className="m-0 text-[15px] font-bold text-[var(--tx)]">
                    Volunteer Self Check-In QR
                  </h6>
                  <p className="m-0 text-[13px] text-[var(--mu)]">
                    Approved volunteers can scan this QR code or paste the check-in URL/token at{' '}
                    <code className="text-[12px] text-[var(--ac)]">/volunteer/check-in</code>. This
                    table updates automatically in real time as volunteers check in.
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void copyValue('url', qrData.checkinUrl)}
                    >
                      <i className="bi bi-link-45deg" />
                      {copiedLabel === 'url' ? 'Copied URL!' : 'Copy Check-In URL'}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void copyValue('token', qrData.token)}
                    >
                      <i className="bi bi-key" />
                      {copiedLabel === 'token' ? 'Copied Token!' : 'Copy Token'}
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => void refetchQr()}>
                      <i className="bi bi-arrow-clockwise" />
                      Refresh QR
                    </Button>
                  </div>
                </div>
              </>
            )}
          </CardBody>
        </Card>
      )}

      {isLoading ? (
        <Skeleton className="h-44 w-full" />
      ) : !data || data.volunteers.length === 0 ? (
        <AlertBanner tone="warning" icon="bi-exclamation-circle">
          No approved volunteers for this event yet.
        </AlertBanner>
      ) : (
        <Card>
          <CardBody>
            <div className="mb-4 overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--bd)] bg-[var(--bg)] text-[12.5px] font-semibold text-[var(--mu)]">
                    <th className="px-4 py-3">Volunteer</th>
                    <th className="px-4 py-3">Department</th>
                    <th className="px-4 py-3">Live DB Status</th>
                    <th className="px-4 py-3">Attendance *</th>
                  </tr>
                </thead>
                <tbody>
                  {data.volunteers.map((v) => (
                    <tr
                      key={v.volunteer_id}
                      className="border-b border-[var(--bd)] text-[13.5px] last:border-b-0"
                    >
                      <td className="px-4 py-3 font-medium text-[var(--tx)]">{v.volunteer_name}</td>
                      <td className="px-4 py-3 text-[var(--mu)]">
                        {v.volunteer_department ?? '-'}
                      </td>
                      <td className="px-4 py-3">
                        {v.attendance_status === 'present' ? (
                          <Badge variant="success">Present</Badge>
                        ) : v.attendance_status === 'absent' ? (
                          <Badge variant="danger">Absent</Badge>
                        ) : (
                          <Badge variant="neutral">Not Marked</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Select
                          aria-label={`Attendance status for ${v.volunteer_name}`}
                          value={statusMap[v.volunteer_id] ?? 'present'}
                          onChange={(e) => {
                            const val = e.target.value as 'present' | 'absent';
                            setDirtyMap((prev) => ({ ...prev, [v.volunteer_id]: true }));
                            setStatusMap((prev) => ({
                              ...prev,
                              [v.volunteer_id]: val,
                            }));
                          }}
                          className="max-w-[180px] py-1.5 text-[13px]"
                        >
                          <option value="present">Present</option>
                          <option value="absent">Absent</option>
                        </Select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Button disabled={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
              <i className="bi bi-save" />
              {saveMutation.isPending ? 'Saving...' : 'Save Attendance'}
            </Button>
          </CardBody>
        </Card>
      )}
    </AdminShell>
  );
}
