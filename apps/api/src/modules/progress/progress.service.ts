import { query } from '../../config/database.js';
import { publishAuditEvent } from '../../kafka/kafka.producer.js';
import { emitProgressUpdated } from '../../sockets/socket.emitter.js';
import { badRequest, forbidden, notFound } from '../../utils/errors.js';
import { createNotification } from '../notifications/notifications.service.js';

export type ProgressStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';

export interface EventTaskRow {
  id: string;
  tenant_id: string;
  event_id: string;
  title: string;
  description: string | null;
  weight: number;
  sort_order: number;
  created_at: Date;
}

export interface ProgressRecordRow {
  id: string;
  tenant_id: string;
  event_id: string;
  volunteer_id: string;
  status: ProgressStatus;
  progress_percent: number;
  hours_contributed: number | null;
  admin_note: string | null;
  updated_by: string | null;
  updated_at: Date;
}

export class ProgressService {
  private async ensureEventExists(eventId: string, tenantId: string) {
    const res = await query<{
      id: string;
      event_name: string;
      event_date: Date;
      start_at: Date | null;
      end_at: Date | null;
      venue: string;
      status: string;
    }>(
      `SELECT id, event_name, event_date, start_at, end_at, venue, status
       FROM events
       WHERE id = $1 AND tenant_id = $2
       LIMIT 1`,
      [eventId, tenantId]
    );
    const ev = res.rows[0];
    if (!ev) throw notFound('Event not found in this organization');
    return ev;
  }

  private async ensureVolunteerApproved(eventId: string, volunteerId: string, tenantId: string) {
    const res = await query<{ id: string }>(
      `SELECT id FROM event_applications
       WHERE tenant_id = $1 AND event_id = $2 AND volunteer_id = $3 AND status = 'approved'
       LIMIT 1`,
      [tenantId, eventId, volunteerId]
    );
    if (!res.rows[0]) {
      throw forbidden(
        'Progress tracking is only available for approved volunteers on this event',
        'NOT_APPROVED_FOR_EVENT'
      );
    }
  }

  private async ensureProgressRow(
    tenantId: string,
    eventId: string,
    volunteerId: string,
    actorId: string
  ): Promise<ProgressRecordRow> {
    const res = await query<ProgressRecordRow>(
      `INSERT INTO volunteer_event_progress (tenant_id, event_id, volunteer_id, updated_by)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (event_id, volunteer_id) DO UPDATE SET updated_at = volunteer_event_progress.updated_at
       RETURNING *`,
      [tenantId, eventId, volunteerId, actorId]
    );
    return res.rows[0];
  }

  private async recalculateProgress(
    progressId: string,
    tenantId: string,
    eventId: string,
    actorId: string
  ): Promise<ProgressRecordRow> {
    const tasksRes = await query<{ id: string; weight: number }>(
      `SELECT id, weight FROM event_tasks WHERE tenant_id = $1 AND event_id = $2`,
      [tenantId, eventId]
    );
    const tasks = tasksRes.rows;

    if (tasks.length === 0) {
      // No tasks defined: keep manual status/percent untouched
      const existing = await query<ProgressRecordRow>(
        `SELECT * FROM volunteer_event_progress WHERE id = $1 LIMIT 1`,
        [progressId]
      );
      return existing.rows[0];
    }

    const totalWeight = tasks.reduce((sum, t) => sum + Number(t.weight), 0);
    const compRes = await query<{ task_id: string; verified_by_admin: boolean }>(
      `SELECT task_id, verified_by_admin FROM volunteer_task_completions WHERE progress_id = $1`,
      [progressId]
    );
    const compMap = new Map(compRes.rows.map((c) => [c.task_id, c.verified_by_admin]));

    let doneWeight = 0;
    let verifiedWeight = 0;
    for (const t of tasks) {
      if (compMap.has(t.id)) {
        doneWeight += Number(t.weight);
        if (compMap.get(t.id)) {
          verifiedWeight += Number(t.weight);
        }
      }
    }

    const percent =
      totalWeight > 0 ? Math.min(100, Math.round((doneWeight / totalWeight) * 100)) : 0;
    let nextStatus: ProgressStatus = 'NOT_STARTED';
    if (verifiedWeight >= totalWeight && totalWeight > 0) {
      nextStatus = 'COMPLETED';
    } else if (doneWeight > 0) {
      nextStatus = 'IN_PROGRESS';
    }

    const updatedRes = await query<ProgressRecordRow>(
      `UPDATE volunteer_event_progress
       SET progress_percent = $1,
           status = $2,
           updated_by = $3,
           updated_at = NOW()
       WHERE id = $4 AND tenant_id = $5
       RETURNING *`,
      [percent, nextStatus, actorId, progressId, tenantId]
    );
    return updatedRes.rows[0];
  }

  async listEventTasks(eventId: string, tenantId: string): Promise<EventTaskRow[]> {
    await this.ensureEventExists(eventId, tenantId);
    const res = await query<EventTaskRow>(
      `SELECT * FROM event_tasks
       WHERE tenant_id = $1 AND event_id = $2
       ORDER BY sort_order ASC, created_at ASC`,
      [tenantId, eventId]
    );
    return res.rows;
  }

  async createEventTask(input: {
    tenantId: string;
    eventId: string;
    title: string;
    description?: string | null;
    weight?: number;
    sortOrder?: number;
    actorUserId: string;
  }): Promise<EventTaskRow> {
    await this.ensureEventExists(input.eventId, input.tenantId);
    const res = await query<EventTaskRow>(
      `INSERT INTO event_tasks (tenant_id, event_id, title, description, weight, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        input.tenantId,
        input.eventId,
        input.title.trim(),
        input.description?.trim() || null,
        input.weight ?? 1,
        input.sortOrder ?? 0,
      ]
    );
    void publishAuditEvent({
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      action: 'EVENT_TASKS_UPDATED',
      entityType: 'event_task',
      entityId: res.rows[0].id,
      metadata: { eventId: input.eventId, op: 'created' },
      timestamp: new Date().toISOString(),
    });
    return res.rows[0];
  }

  async updateEventTask(input: {
    tenantId: string;
    eventId: string;
    taskId: string;
    title?: string;
    description?: string | null;
    weight?: number;
    sortOrder?: number;
    actorUserId: string;
  }): Promise<EventTaskRow> {
    await this.ensureEventExists(input.eventId, input.tenantId);
    const existing = await query<EventTaskRow>(
      `SELECT * FROM event_tasks WHERE id = $1 AND event_id = $2 AND tenant_id = $3 LIMIT 1`,
      [input.taskId, input.eventId, input.tenantId]
    );
    if (!existing.rows[0]) throw notFound('Task not found in this event');

    const cur = existing.rows[0];
    const res = await query<EventTaskRow>(
      `UPDATE event_tasks
       SET title = $1, description = $2, weight = $3, sort_order = $4
       WHERE id = $5 AND tenant_id = $6
       RETURNING *`,
      [
        input.title?.trim() ?? cur.title,
        input.description !== undefined ? input.description?.trim() || null : cur.description,
        input.weight ?? cur.weight,
        input.sortOrder ?? cur.sort_order,
        input.taskId,
        input.tenantId,
      ]
    );

    void publishAuditEvent({
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      action: 'EVENT_TASKS_UPDATED',
      entityType: 'event_task',
      entityId: input.taskId,
      metadata: { eventId: input.eventId, op: 'updated' },
      timestamp: new Date().toISOString(),
    });
    return res.rows[0];
  }

  async deleteEventTask(input: {
    tenantId: string;
    eventId: string;
    taskId: string;
    actorUserId: string;
  }): Promise<void> {
    await this.ensureEventExists(input.eventId, input.tenantId);
    const res = await query(
      `DELETE FROM event_tasks WHERE id = $1 AND event_id = $2 AND tenant_id = $3`,
      [input.taskId, input.eventId, input.tenantId]
    );
    if (!res.rowCount) throw notFound('Task not found in this event');

    void publishAuditEvent({
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      action: 'EVENT_TASKS_UPDATED',
      entityType: 'event_task',
      entityId: input.taskId,
      metadata: { eventId: input.eventId, op: 'deleted' },
      timestamp: new Date().toISOString(),
    });
  }

  async listAdminEventsOverview(tenantId: string) {
    const res = await query<{
      id: string;
      event_name: string;
      event_date: Date;
      start_at: Date | null;
      end_at: Date | null;
      venue: string;
      status: string;
      approved_volunteers: number;
      tasks_count: number;
      completed_count: number;
      avg_progress: number;
    }>(
      `SELECT
         e.id, e.event_name, e.event_date, e.start_at, e.end_at, e.venue, e.status,
         COUNT(DISTINCT ea.volunteer_id) FILTER (WHERE ea.status = 'approved')::int AS approved_volunteers,
         (SELECT COUNT(*)::int FROM event_tasks t WHERE t.event_id = e.id AND t.tenant_id = e.tenant_id) AS tasks_count,
         (SELECT COUNT(*)::int FROM volunteer_event_progress p WHERE p.event_id = e.id AND p.tenant_id = e.tenant_id AND p.status = 'COMPLETED') AS completed_count,
         COALESCE((SELECT ROUND(AVG(p.progress_percent))::int FROM volunteer_event_progress p WHERE p.event_id = e.id AND p.tenant_id = e.tenant_id), 0) AS avg_progress
       FROM events e
       LEFT JOIN event_applications ea ON ea.event_id = e.id AND ea.tenant_id = e.tenant_id
       WHERE e.tenant_id = $1
       GROUP BY e.id
       ORDER BY COALESCE(e.start_at, e.created_at) DESC`,
      [tenantId]
    );
    return res.rows;
  }

  async getAdminEventProgress(eventId: string, tenantId: string) {
    const event = await this.ensureEventExists(eventId, tenantId);
    const tasks = await this.listEventTasks(eventId, tenantId);

    const volunteersRes = await query<{
      volunteer_id: string;
      volunteer_name: string;
      volunteer_email: string;
      department: string | null;
      attendance_status: string | null;
      progress_id: string | null;
      status: ProgressStatus;
      progress_percent: number;
      hours_contributed: string | null;
      admin_note: string | null;
      updated_at: Date | null;
    }>(
      `SELECT
         u.id AS volunteer_id,
         u.name AS volunteer_name,
         u.email AS volunteer_email,
         u.department,
         att.attendance_status,
         p.id AS progress_id,
         COALESCE(p.status, 'NOT_STARTED') AS status,
         COALESCE(p.progress_percent, 0)::int AS progress_percent,
         p.hours_contributed,
         p.admin_note,
         p.updated_at
       FROM event_applications ea
       JOIN users u ON u.id = ea.volunteer_id
       LEFT JOIN attendance att
         ON att.tenant_id = ea.tenant_id AND att.event_id = ea.event_id AND att.volunteer_id = ea.volunteer_id
       LEFT JOIN volunteer_event_progress p
         ON p.tenant_id = ea.tenant_id AND p.event_id = ea.event_id AND p.volunteer_id = ea.volunteer_id
       WHERE ea.tenant_id = $1 AND ea.event_id = $2 AND ea.status = 'approved'
       ORDER BY u.name ASC`,
      [tenantId, eventId]
    );

    const progressIds = volunteersRes.rows
      .map((r) => r.progress_id)
      .filter((id): id is string => Boolean(id));
    let completions: Array<{
      progress_id: string;
      task_id: string;
      completed_by: string;
      verified_by_admin: boolean;
      completed_at: Date;
    }> = [];
    if (progressIds.length > 0) {
      const compRes = await query<{
        progress_id: string;
        task_id: string;
        completed_by: string;
        verified_by_admin: boolean;
        completed_at: Date;
      }>(
        `SELECT progress_id, task_id, completed_by, verified_by_admin, completed_at
         FROM volunteer_task_completions
         WHERE progress_id = ANY($1::uuid[])`,
        [progressIds]
      );
      completions = compRes.rows;
    }

    const compByProgress = new Map<string, typeof completions>();
    for (const c of completions) {
      const list = compByProgress.get(c.progress_id) ?? [];
      list.push(c);
      compByProgress.set(c.progress_id, list);
    }

    return {
      event,
      tasks,
      volunteers: volunteersRes.rows.map((v) => ({
        ...v,
        hours_contributed: v.hours_contributed !== null ? Number(v.hours_contributed) : null,
        completions: v.progress_id ? (compByProgress.get(v.progress_id) ?? []) : [],
      })),
    };
  }

  async getVolunteerProgress(volunteerId: string, tenantId: string) {
    const eventsRes = await query<{
      event_id: string;
      event_name: string;
      event_date: Date;
      start_at: Date | null;
      end_at: Date | null;
      venue: string;
      event_status: string;
      progress_id: string | null;
      status: ProgressStatus;
      progress_percent: number;
      hours_contributed: string | null;
      admin_note: string | null;
    }>(
      `SELECT
         e.id AS event_id,
         e.event_name,
         e.event_date,
         e.start_at,
         e.end_at,
         e.venue,
         e.status AS event_status,
         p.id AS progress_id,
         COALESCE(p.status, 'NOT_STARTED') AS status,
         COALESCE(p.progress_percent, 0)::int AS progress_percent,
         p.hours_contributed,
         p.admin_note
       FROM event_applications ea
       JOIN events e ON e.id = ea.event_id
       LEFT JOIN volunteer_event_progress p
         ON p.tenant_id = ea.tenant_id AND p.event_id = ea.event_id AND p.volunteer_id = ea.volunteer_id
       WHERE ea.tenant_id = $1 AND ea.volunteer_id = $2 AND ea.status = 'approved'
       ORDER BY COALESCE(e.start_at, e.created_at) DESC`,
      [tenantId, volunteerId]
    );

    const eventIds = eventsRes.rows.map((e) => e.event_id);
    const tasksByEvent = new Map<string, EventTaskRow[]>();
    if (eventIds.length > 0) {
      const tRes = await query<EventTaskRow>(
        `SELECT * FROM event_tasks
         WHERE tenant_id = $1 AND event_id = ANY($2::uuid[])
         ORDER BY sort_order ASC, created_at ASC`,
        [tenantId, eventIds]
      );
      for (const t of tRes.rows) {
        const list = tasksByEvent.get(t.event_id) ?? [];
        list.push(t);
        tasksByEvent.set(t.event_id, list);
      }
    }

    const progressIds = eventsRes.rows
      .map((e) => e.progress_id)
      .filter((id): id is string => Boolean(id));
    const compMap = new Map<
      string,
      Map<string, { completed_by: string; verified_by_admin: boolean }>
    >();
    if (progressIds.length > 0) {
      const cRes = await query<{
        progress_id: string;
        task_id: string;
        completed_by: string;
        verified_by_admin: boolean;
      }>(
        `SELECT progress_id, task_id, completed_by, verified_by_admin
         FROM volunteer_task_completions
         WHERE progress_id = ANY($1::uuid[])`,
        [progressIds]
      );
      for (const c of cRes.rows) {
        const m = compMap.get(c.progress_id) ?? new Map();
        m.set(c.task_id, {
          completed_by: c.completed_by,
          verified_by_admin: c.verified_by_admin,
        });
        compMap.set(c.progress_id, m);
      }
    }

    const items = eventsRes.rows.map((row) => {
      const tasks = (tasksByEvent.get(row.event_id) ?? []).map((t) => {
        const comp = row.progress_id ? compMap.get(row.progress_id)?.get(t.id) : undefined;
        return {
          ...t,
          completed: Boolean(comp),
          completed_by: comp?.completed_by ?? null,
          verified_by_admin: comp?.verified_by_admin ?? false,
        };
      });
      return {
        ...row,
        hours_contributed: row.hours_contributed !== null ? Number(row.hours_contributed) : null,
        tasks,
      };
    });

    const completedEvents = items.filter((i) => i.status === 'COMPLETED').length;
    const totalHours = Number(
      items.reduce((sum, i) => sum + (i.hours_contributed ?? 0), 0).toFixed(2)
    );
    const averageProgress =
      items.length > 0
        ? Math.round(items.reduce((sum, i) => sum + i.progress_percent, 0) / items.length)
        : 0;

    return {
      summary: {
        totalEvents: items.length,
        completedEvents,
        totalHours,
        averageProgress,
      },
      items,
    };
  }

  async volunteerToggleTask(input: {
    tenantId: string;
    eventId: string;
    taskId: string;
    volunteerId: string;
    completed: boolean;
  }): Promise<ProgressRecordRow> {
    await this.ensureEventExists(input.eventId, input.tenantId);
    await this.ensureVolunteerApproved(input.eventId, input.volunteerId, input.tenantId);

    const taskRes = await query<EventTaskRow>(
      `SELECT * FROM event_tasks WHERE id = $1 AND event_id = $2 AND tenant_id = $3 LIMIT 1`,
      [input.taskId, input.eventId, input.tenantId]
    );
    if (!taskRes.rows[0]) {
      throw notFound('Task not found for this event');
    }

    const row = await this.ensureProgressRow(
      input.tenantId,
      input.eventId,
      input.volunteerId,
      input.volunteerId
    );

    if (input.completed) {
      await query(
        `INSERT INTO volunteer_task_completions (progress_id, task_id, completed_by, verified_by_admin)
         VALUES ($1, $2, 'VOLUNTEER', FALSE)
         ON CONFLICT (progress_id, task_id) DO NOTHING`,
        [row.id, input.taskId]
      );
    } else {
      // Do not allow volunteer to uncheck an admin-verified task
      const existing = await query<{ verified_by_admin: boolean }>(
        `SELECT verified_by_admin FROM volunteer_task_completions WHERE progress_id = $1 AND task_id = $2`,
        [row.id, input.taskId]
      );
      if (existing.rows[0]?.verified_by_admin) {
        throw forbidden('Cannot uncheck a task already verified by an admin');
      }
      await query(
        `DELETE FROM volunteer_task_completions WHERE progress_id = $1 AND task_id = $2`,
        [row.id, input.taskId]
      );
    }

    const updated = await this.recalculateProgress(
      row.id,
      input.tenantId,
      input.eventId,
      input.volunteerId
    );

    emitProgressUpdated({
      tenantId: input.tenantId,
      eventId: input.eventId,
      volunteerId: input.volunteerId,
      status: updated.status,
      progressPercent: updated.progress_percent,
      hoursContributed:
        updated.hours_contributed !== null ? Number(updated.hours_contributed) : null,
      updatedAt: new Date(updated.updated_at).toISOString(),
    });

    void publishAuditEvent({
      tenantId: input.tenantId,
      actorUserId: input.volunteerId,
      action: 'PROGRESS_TASK_COMPLETED',
      entityType: 'volunteer_event_progress',
      entityId: updated.id,
      metadata: { eventId: input.eventId, taskId: input.taskId, completed: input.completed },
      timestamp: new Date().toISOString(),
    });

    return updated;
  }

  async adminUpdateProgress(input: {
    tenantId: string;
    eventId: string;
    volunteerId: string;
    actorUserId: string;
    status?: ProgressStatus;
    hoursContributed?: number | null;
    adminNote?: string | null;
    verifyTaskIds?: string[];
    unverifyTaskIds?: string[];
  }): Promise<ProgressRecordRow> {
    const event = await this.ensureEventExists(input.eventId, input.tenantId);
    await this.ensureVolunteerApproved(input.eventId, input.volunteerId, input.tenantId);

    const row = await this.ensureProgressRow(
      input.tenantId,
      input.eventId,
      input.volunteerId,
      input.actorUserId
    );
    const prevStatus = row.status;

    let taskVerified = false;
    if (input.verifyTaskIds && input.verifyTaskIds.length > 0) {
      for (const taskId of input.verifyTaskIds) {
        const validTask = await query<{ id: string }>(
          `SELECT id FROM event_tasks WHERE id = $1 AND event_id = $2 AND tenant_id = $3 LIMIT 1`,
          [taskId, input.eventId, input.tenantId]
        );
        if (!validTask.rows[0]) continue;
        await query(
          `INSERT INTO volunteer_task_completions (progress_id, task_id, completed_by, verified_by_admin)
           VALUES ($1, $2, 'ADMIN', TRUE)
           ON CONFLICT (progress_id, task_id) DO UPDATE SET verified_by_admin = TRUE`,
          [row.id, taskId]
        );
        taskVerified = true;
      }
    }

    if (input.unverifyTaskIds && input.unverifyTaskIds.length > 0) {
      await query(
        `DELETE FROM volunteer_task_completions
         WHERE progress_id = $1 AND task_id = ANY($2::uuid[])`,
        [row.id, input.unverifyTaskIds]
      );
    }

    let updated =
      input.verifyTaskIds?.length || input.unverifyTaskIds?.length
        ? await this.recalculateProgress(row.id, input.tenantId, input.eventId, input.actorUserId)
        : row;

    const nextStatus = input.status ?? updated.status;
    const nextPercent =
      input.status === 'COMPLETED' && updated.progress_percent < 100
        ? 100
        : input.status === 'NOT_STARTED'
          ? 0
          : updated.progress_percent;
    const nextHours =
      input.hoursContributed !== undefined
        ? input.hoursContributed
        : updated.hours_contributed !== null
          ? Number(updated.hours_contributed)
          : null;
    const nextNote =
      input.adminNote !== undefined ? input.adminNote?.trim() || null : updated.admin_note;

    const saveRes = await query<ProgressRecordRow>(
      `UPDATE volunteer_event_progress
       SET status = $1,
           progress_percent = $2,
           hours_contributed = $3,
           admin_note = $4,
           updated_by = $5,
           updated_at = NOW()
       WHERE id = $6 AND tenant_id = $7
       RETURNING *`,
      [nextStatus, nextPercent, nextHours, nextNote, input.actorUserId, row.id, input.tenantId]
    );
    updated = saveRes.rows[0];

    emitProgressUpdated({
      tenantId: input.tenantId,
      eventId: input.eventId,
      volunteerId: input.volunteerId,
      status: updated.status,
      progressPercent: updated.progress_percent,
      hoursContributed:
        updated.hours_contributed !== null ? Number(updated.hours_contributed) : null,
      updatedAt: new Date(updated.updated_at).toISOString(),
    });

    if (taskVerified) {
      void publishAuditEvent({
        tenantId: input.tenantId,
        actorUserId: input.actorUserId,
        action: 'PROGRESS_TASK_VERIFIED',
        entityType: 'volunteer_event_progress',
        entityId: updated.id,
        metadata: { eventId: input.eventId, verifiedCount: input.verifyTaskIds?.length ?? 0 },
        timestamp: new Date().toISOString(),
      });
    } else {
      void publishAuditEvent({
        tenantId: input.tenantId,
        actorUserId: input.actorUserId,
        action: 'PROGRESS_UPDATED_BY_ADMIN',
        entityType: 'volunteer_event_progress',
        entityId: updated.id,
        metadata: { eventId: input.eventId, status: updated.status },
        timestamp: new Date().toISOString(),
      });
    }

    if (updated.status === 'COMPLETED' && prevStatus !== 'COMPLETED') {
      void createNotification({
        tenantId: input.tenantId,
        userId: input.volunteerId,
        type: 'PROGRESS_COMPLETED',
        title: 'Event Progress Completed',
        body: `Your progress for "${event.event_name}" has been marked Completed.`,
        link: '/volunteer/progress',
      });
    } else if (taskVerified) {
      void createNotification({
        tenantId: input.tenantId,
        userId: input.volunteerId,
        type: 'PROGRESS_TASK_VERIFIED',
        title: 'Task Verified by Admin',
        body: `An admin verified your task progress for "${event.event_name}".`,
        link: '/volunteer/progress',
      });
    }

    return updated;
  }

  async bulkUpdateProgress(input: {
    tenantId: string;
    eventId: string;
    actorUserId: string;
    records: Array<{
      volunteerId: string;
      status: ProgressStatus;
      hoursContributed?: number | null;
      adminNote?: string | null;
    }>;
  }): Promise<{ updatedCount: number; records: ProgressRecordRow[] }> {
    if (input.records.length === 0) {
      throw badRequest('At least one progress record is required');
    }
    const results: ProgressRecordRow[] = [];
    for (const rec of input.records) {
      const updated = await this.adminUpdateProgress({
        tenantId: input.tenantId,
        eventId: input.eventId,
        volunteerId: rec.volunteerId,
        actorUserId: input.actorUserId,
        status: rec.status,
        hoursContributed: rec.hoursContributed,
        adminNote: rec.adminNote,
      });
      results.push(updated);
    }
    return { updatedCount: results.length, records: results };
  }
}
