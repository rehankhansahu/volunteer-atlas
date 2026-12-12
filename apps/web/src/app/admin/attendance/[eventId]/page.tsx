'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AdminShell } from '@/components/layouts/admin-shell';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Select } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch, callRpc } from '@/lib/api';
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

  const { data, isLoading } = useQuery({
    queryKey: ['attendance', 'form', eventId],
    queryFn: async () => {
      const res = await apiFetch<{ data: AttendanceFormResponse }>(`/attendance/events/${eventId}`);
      return res.data;
    },
  });

  useEffect(() => {
    if (data?.volunteers) {
      const initial: Record<string, 'present' | 'absent'> = {};
      for (const v of data.volunteers) {
        initial[v.volunteer_id] = v.attendance_status ?? 'present';
      }
      setStatusMap(initial);
    }
  }, [data]);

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

  return (
    <AdminShell title="Mark Attendance">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h5 className="m-0 text-[19px] font-semibold text-[var(--text-primary)]">
            Mark Attendance
          </h5>
          {data?.event && (
            <small className="text-[var(--text-muted)]">
              {data.event.event_name} &mdash; {formatDate(data.event.event_date)}
            </small>
          )}
        </div>
        <Link
          href="/admin/attendance"
          className="inline-flex items-center rounded-[7px] border border-[var(--border)] px-3 py-1.5 text-[12.5px] text-[var(--text-sub)] no-underline"
        >
          <i className="bi bi-arrow-left mr-1.5" />
          Back
        </Link>
      </div>

      {isLoading ? (
        <Skeleton className="h-44 w-full" />
      ) : !data || data.volunteers.length === 0 ? (
        <div className="rounded-[8px] border border-[#eab308]/25 bg-[#eab308]/10 px-4 py-3.5 text-[14px] text-[#eab308]">
          No approved volunteers for this event yet.
        </div>
      ) : (
        <Card>
          <CardBody>
            <div className="mb-4 overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--table-border)] bg-[var(--table-head)] text-[13px] font-semibold text-[var(--text-sub)]">
                    <th className="px-4 py-3">Volunteer</th>
                    <th className="px-4 py-3">Department</th>
                    <th className="px-4 py-3">Attendance *</th>
                  </tr>
                </thead>
                <tbody>
                  {data.volunteers.map((v) => (
                    <tr
                      key={v.volunteer_id}
                      className="border-b border-[var(--table-border)] text-[13.5px] last:border-b-0"
                    >
                      <td className="px-4 py-3 font-medium">{v.volunteer_name}</td>
                      <td className="px-4 py-3 text-[var(--text-sub)]">
                        {v.volunteer_department ?? '-'}
                      </td>
                      <td className="px-4 py-3">
                        <Select
                          value={statusMap[v.volunteer_id] ?? 'present'}
                          onChange={(e) =>
                            setStatusMap((prev) => ({
                              ...prev,
                              [v.volunteer_id]: e.target.value as 'present' | 'absent',
                            }))
                          }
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
