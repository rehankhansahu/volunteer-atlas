import { z } from 'zod';
import { ATTENDANCE_STATUSES } from '../domain/constants.js';
import type { JwtAccessPayload, TenantContext } from '../domain/types.js';
import { ApplicationsService } from '../modules/applications/applications.service.js';
import { AttendanceService } from '../modules/attendance/attendance.service.js';
import { CertificatesService } from '../modules/certificates/certificates.service.js';
import { ProgressService } from '../modules/progress/progress.service.js';
import { AppError } from '../utils/errors.js';
import { RPC_ERROR, type JsonRpcResponse, type RpcId } from './rpc.types.js';

const approveParamsSchema = z.object({
  applicationId: z.string().uuid(),
});

const bulkAttendanceParamsSchema = z.object({
  eventId: z.string().uuid(),
  records: z
    .array(
      z.object({
        volunteerId: z.string().uuid(),
        status: z.enum(ATTENDANCE_STATUSES),
      })
    )
    .min(1),
});

const generateCertificatesParamsSchema = z.object({
  eventId: z.string().uuid(),
});

const bulkProgressParamsSchema = z.object({
  eventId: z.string().uuid(),
  records: z
    .array(
      z.object({
        volunteerId: z.string().uuid(),
        status: z.enum(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED']),
        hoursContributed: z.coerce.number().min(0).max(1000).nullable().optional(),
        adminNote: z.string().trim().max(1000).nullable().optional(),
      })
    )
    .min(1),
});

const rpcEnvelopeSchema = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.string(), z.number(), z.null()]).optional(),
  method: z.string().min(1),
  params: z.unknown().optional(),
});

export interface RpcExecutionContext {
  user: JwtAccessPayload;
  tenant: TenantContext;
}

const applicationsService = new ApplicationsService();
const attendanceService = new AttendanceService();
const certificatesService = new CertificatesService();
const progressService = new ProgressService();

function mapErrorToRpc(id: RpcId, err: unknown): JsonRpcResponse {
  if (err instanceof z.ZodError) {
    return {
      jsonrpc: '2.0',
      id,
      error: {
        code: RPC_ERROR.INVALID_PARAMS,
        message: 'Invalid method parameters',
        data: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      },
    };
  }
  if (err instanceof AppError) {
    const code =
      err.statusCode === 403
        ? RPC_ERROR.FORBIDDEN
        : err.statusCode === 404
          ? RPC_ERROR.NOT_FOUND
          : err.statusCode === 400
            ? RPC_ERROR.INVALID_PARAMS
            : RPC_ERROR.INTERNAL_ERROR;
    return {
      jsonrpc: '2.0',
      id,
      error: {
        code,
        message: err.message,
      },
    };
  }
  return {
    jsonrpc: '2.0',
    id,
    error: {
      code: RPC_ERROR.INTERNAL_ERROR,
      message: 'Internal JSON-RPC execution error',
    },
  };
}

export async function executeRpcCall(
  rawCall: unknown,
  ctx: RpcExecutionContext
): Promise<JsonRpcResponse | null> {
  const parsedEnvelope = rpcEnvelopeSchema.safeParse(rawCall);
  if (!parsedEnvelope.success) {
    const candidateId =
      rawCall && typeof rawCall === 'object' && 'id' in rawCall
        ? ((rawCall as { id?: RpcId }).id ?? null)
        : null;
    return {
      jsonrpc: '2.0',
      id: candidateId,
      error: {
        code: RPC_ERROR.INVALID_REQUEST,
        message: 'Invalid JSON-RPC 2.0 request object',
      },
    };
  }

  const req = parsedEnvelope.data;
  const isNotification = req.id === undefined;
  const responseId: RpcId = req.id ?? null;

  try {
    let result: unknown;

    switch (req.method) {
      case 'approveApplication': {
        const params = approveParamsSchema.parse(req.params ?? {});
        result = await applicationsService.reviewApplication({
          id: params.applicationId,
          tenantId: ctx.tenant.id,
          status: 'approved',
          reviewedBy: ctx.user.sub,
        });
        break;
      }

      case 'bulkMarkAttendance': {
        const params = bulkAttendanceParamsSchema.parse(req.params ?? {});
        result = await attendanceService.saveEventAttendance({
          tenantId: ctx.tenant.id,
          eventId: params.eventId,
          markedBy: ctx.user.sub,
          records: params.records,
        });
        break;
      }

      case 'bulkUpdateProgress': {
        const params = bulkProgressParamsSchema.parse(req.params ?? {});
        result = await progressService.bulkUpdateProgress({
          tenantId: ctx.tenant.id,
          eventId: params.eventId,
          actorUserId: ctx.user.sub,
          records: params.records,
        });
        break;
      }

      case 'generateEventCertificates': {
        const params = generateCertificatesParamsSchema.parse(req.params ?? {});
        result = await certificatesService.generateForEvent({
          tenantId: ctx.tenant.id,
          tenantSlug: ctx.tenant.slug,
          eventId: params.eventId,
        });
        break;
      }

      default:
        return isNotification
          ? null
          : {
              jsonrpc: '2.0',
              id: responseId,
              error: {
                code: RPC_ERROR.METHOD_NOT_FOUND,
                message: `Method '${req.method}' not found`,
              },
            };
    }

    return isNotification ? null : { jsonrpc: '2.0', id: responseId, result };
  } catch (err) {
    return isNotification ? null : mapErrorToRpc(responseId, err);
  }
}
