'use client';

import { useQuery } from '@tanstack/react-query';
import { EmptyState } from '@/components/clean-pro';
import { VolunteerShell } from '@/components/layouts/volunteer-shell';
import { useAuth } from '@/components/providers';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/api';
import type { AttendanceItem } from '@/lib/types';
import { formatDate } from '@/lib/utils';

export default function VolunteerAttendancePage() {
  const { user } = useAuth();

  const { data: records = [], isLoading } = useQuery({
    queryKey: ['attendance', 'mine'],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await apiFetch<{ data: AttendanceItem[] }>('/attendance');
      return res.data;
    },
  });

  return (
    <VolunteerShell>
      <h5 className="mb-4 text-[20px] font-bold text-[var(--tx)]">My Attendance Records</h5>

      {isLoading ? (
        <Card className="p-5">
          <Skeleton className="h-32 w-full" />
        </Card>
      ) : records.length === 0 ? (
        <EmptyState
          icon="bi-check2-square"
          title="No attendance records found"
          description="Attendance is recorded via QR check-in or by the admin after events."
        />
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--bd)] bg-[var(--bg)] text-[12.5px] font-semibold text-[var(--mu)]">
                  <th className="px-4 py-3">#</th>
                  <th className="px-4 py-3">Event Name</th>
                  <th className="px-4 py-3">Event Date</th>
                  <th className="px-4 py-3">Venue</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {records.map((att, i) => (
                  <tr
                    key={att.id}
                    className="border-b border-[var(--bd)] text-[13.5px] last:border-b-0 hover:bg-[var(--ac-soft)]"
                  >
                    <td className="px-4 py-3 text-[var(--mu)]">{i + 1}</td>
                    <td className="px-4 py-3 font-medium text-[var(--tx)]">{att.event_name}</td>
                    <td className="px-4 py-3 text-[var(--mu)]">
                      {att.event_date ? formatDate(att.event_date) : '-'}
                    </td>
                    <td className="px-4 py-3 text-[var(--mu)]">{att.venue}</td>
                    <td className="px-4 py-3">
                      <Badge variant={att.attendance_status === 'present' ? 'success' : 'danger'}>
                        {att.attendance_status === 'present' ? 'Present' : 'Absent'}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </VolunteerShell>
  );
}
