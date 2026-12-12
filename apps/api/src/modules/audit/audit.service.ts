import { buildPaginatedResult, type PaginatedResult } from '../../utils/pagination.js';
import { AuditRepository, type AuditLogFilter, type AuditLogRow } from './audit.repository.js';

function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export class AuditService {
  constructor(private readonly repo = new AuditRepository()) {}

  async listAuditLogs(
    input: AuditLogFilter & { page: number; limit: number }
  ): Promise<PaginatedResult<AuditLogRow> & { availableActions: string[] }> {
    const { rows, total, actions } = await this.repo.listInTenant(input);
    const paginated = buildPaginatedResult(rows, total, input.page, input.limit);
    return {
      ...paginated,
      availableActions: actions,
    };
  }

  async exportCsv(filter: AuditLogFilter): Promise<string> {
    const rows = await this.repo.listForExport(filter);
    const headers = [
      'Timestamp',
      'Action',
      'Entity Type',
      'Entity ID',
      'Actor Name',
      'Actor Email',
      'Actor Role',
      'Request ID',
      'Metadata',
    ];
    const lines = [headers.map(escapeCsvCell).join(',')];

    for (const row of rows) {
      lines.push(
        [
          new Date(row.created_at).toISOString(),
          row.action,
          row.entity_type,
          row.entity_id ?? '',
          row.actor_name ?? 'System',
          row.actor_email ?? '',
          row.actor_role ?? '',
          row.request_id ?? '',
          JSON.stringify(row.metadata ?? {}),
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }

    return lines.join('\r\n');
  }
}
