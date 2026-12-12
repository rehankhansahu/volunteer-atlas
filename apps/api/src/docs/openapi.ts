export function buildOpenApiSpec(serverUrl = 'http://localhost:4000') {
  return {
    openapi: '3.0.3',
    info: {
      title: 'Volunteer Atlas API',
      version: '1.0.0',
      description:
        'Multi-Tenant Volunteer Management Platform REST API (v1). All tenant-scoped requests enforce JWT tenantId claims with x-tenant-id header verification.',
    },
    servers: [{ url: serverUrl, description: 'API Server' }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
      parameters: {
        TenantHeader: {
          in: 'header',
          name: 'x-tenant-id',
          required: false,
          schema: { type: 'string' },
          description: 'Organization tenant UUID or slug (e.g., comsats-welfare)',
        },
      },
      schemas: {
        ErrorResponse: {
          type: 'object',
          properties: {
            error: {
              type: 'object',
              properties: {
                code: { type: 'string' },
                message: { type: 'string' },
                requestId: { type: 'string', nullable: true },
                details: {},
              },
              required: ['code', 'message'],
            },
          },
        },
        EventInput: {
          type: 'object',
          required: ['eventName', 'eventDate', 'venue', 'description', 'requiredVolunteers'],
          properties: {
            eventName: { type: 'string', example: 'Annual Campus Hackathon' },
            eventDate: { type: 'string', format: 'date', example: '2027-02-15' },
            venue: { type: 'string', example: 'Main Auditorium' },
            description: { type: 'string' },
            requiredVolunteers: { type: 'integer', minimum: 1, example: 20 },
          },
        },
      },
    },
    paths: {
      '/healthz': {
        get: {
          tags: ['Observability'],
          summary: 'Readiness probe',
          responses: { '200': { description: 'Service ready' } },
        },
      },
      '/api/v1/tenants': {
        get: {
          tags: ['Tenants'],
          summary: 'List active organizations',
          responses: { '200': { description: 'List of active organizations' } },
        },
        post: {
          tags: ['Tenants'],
          summary: 'Create organization (SuperAdmin only)',
          security: [{ bearerAuth: [] }],
          responses: {
            '201': { description: 'Organization created' },
            '403': {
              description: 'Forbidden',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
          },
        },
      },
      '/api/v1/auth/register': {
        post: {
          tags: ['Auth'],
          summary: 'Register volunteer in organization',
          parameters: [{ $ref: '#/components/parameters/TenantHeader' }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['name', 'email', 'phone', 'department', 'password'],
                  properties: {
                    tenantSlug: { type: 'string' },
                    name: { type: 'string' },
                    email: { type: 'string', format: 'email' },
                    phone: { type: 'string' },
                    department: { type: 'string' },
                    password: { type: 'string', minLength: 6 },
                  },
                },
              },
            },
          },
          responses: { '201': { description: 'Registered with JWT + HttpOnly refresh cookie' } },
        },
      },
      '/api/v1/auth/login': {
        post: {
          tags: ['Auth'],
          summary: 'Login (Volunteer or Admin)',
          parameters: [{ $ref: '#/components/parameters/TenantHeader' }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['password'],
                  properties: {
                    tenantSlug: { type: 'string', example: 'comsats-welfare' },
                    identifier: { type: 'string', example: 'ayesha.khan@comsats-welfare.org' },
                    password: { type: 'string', example: 'AtlasVol#2026' },
                  },
                },
              },
            },
          },
          responses: {
            '200': { description: 'Authenticated' },
            '401': { description: 'Invalid credentials' },
          },
        },
      },
      '/api/v1/auth/refresh': {
        post: {
          tags: ['Auth'],
          summary: 'Rotate HttpOnly refresh cookie',
          responses: {
            '200': { description: 'Rotated access & refresh tokens' },
            '401': { description: 'Invalid or reused token' },
          },
        },
      },
      '/api/v1/auth/logout': {
        post: {
          tags: ['Auth'],
          summary: 'Revoke refresh token family and clear cookie',
          responses: { '200': { description: 'Logged out' } },
        },
      },
      '/api/v1/auth/me': {
        get: {
          tags: ['Auth'],
          summary: 'Get authenticated user profile',
          security: [{ bearerAuth: [] }],
          parameters: [{ $ref: '#/components/parameters/TenantHeader' }],
          responses: {
            '200': { description: 'Current user' },
            '403': { description: 'Cross-tenant mismatch' },
          },
        },
      },
      '/api/v1/auth/oauth/google': {
        get: {
          tags: ['Auth'],
          summary: 'Initiate Google OAuth 2.0 flow',
          parameters: [{ in: 'query', name: 'tenant', required: true, schema: { type: 'string' } }],
          responses: { '302': { description: 'Redirects to Google OAuth' } },
        },
      },
      '/api/v1/dashboard/admin': {
        get: {
          tags: ['Dashboards'],
          summary: 'Admin dashboard metrics',
          security: [{ bearerAuth: [] }],
          parameters: [{ $ref: '#/components/parameters/TenantHeader' }],
          responses: { '200': { description: 'Tenant summary stats' } },
        },
      },
      '/api/v1/dashboard/volunteer': {
        get: {
          tags: ['Dashboards'],
          summary: 'Volunteer dashboard metrics',
          security: [{ bearerAuth: [] }],
          parameters: [{ $ref: '#/components/parameters/TenantHeader' }],
          responses: { '200': { description: 'Volunteer summary stats' } },
        },
      },
      '/api/v1/users': {
        get: {
          tags: ['Users'],
          summary: 'List volunteers in organization (Admin)',
          security: [{ bearerAuth: [] }],
          parameters: [
            { $ref: '#/components/parameters/TenantHeader' },
            { in: 'query', name: 'page', schema: { type: 'integer' } },
            { in: 'query', name: 'limit', schema: { type: 'integer' } },
            { in: 'query', name: 'search', schema: { type: 'string' } },
          ],
          responses: { '200': { description: 'Paginated volunteer list' } },
        },
      },
      '/api/v1/users/{id}': {
        get: {
          tags: ['Users'],
          summary: 'Get user profile + activity (BOLA guarded)',
          security: [{ bearerAuth: [] }],
          parameters: [
            { in: 'path', name: 'id', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          responses: {
            '200': { description: 'User profile' },
            '403': { description: 'BOLA / cross-tenant denied' },
          },
        },
      },
      '/api/v1/events': {
        get: {
          tags: ['Events'],
          summary: 'List tenant events (paginated, filterable, sortable)',
          security: [{ bearerAuth: [] }],
          parameters: [
            { $ref: '#/components/parameters/TenantHeader' },
            { in: 'query', name: 'page', schema: { type: 'integer' } },
            { in: 'query', name: 'limit', schema: { type: 'integer' } },
            { in: 'query', name: 'search', schema: { type: 'string' } },
            {
              in: 'query',
              name: 'sortBy',
              schema: { type: 'string', enum: ['event_date', 'created_at', 'event_name'] },
            },
            { in: 'query', name: 'sortOrder', schema: { type: 'string', enum: ['asc', 'desc'] } },
          ],
          responses: { '200': { description: 'Paginated events' } },
        },
        post: {
          tags: ['Events'],
          summary: 'Create event (Admin)',
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/EventInput' } },
            },
          },
          responses: {
            '201': { description: 'Event created' },
            '400': { description: 'Validation error' },
          },
        },
      },
      '/api/v1/events/generate-description': {
        post: {
          tags: ['Events'],
          summary: 'Generate event description with Gemini AI (Admin)',
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['eventName'],
                  properties: { eventName: { type: 'string' } },
                },
              },
            },
          },
          responses: { '200': { description: 'AI generated description' } },
        },
      },
      '/api/v1/events/{id}': {
        get: {
          tags: ['Events'],
          summary: 'Get event details',
          security: [{ bearerAuth: [] }],
          parameters: [
            { in: 'path', name: 'id', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          responses: { '200': { description: 'Event detail' } },
        },
        patch: {
          tags: ['Events'],
          summary: 'Update event (Admin)',
          security: [{ bearerAuth: [] }],
          parameters: [
            { in: 'path', name: 'id', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          responses: { '200': { description: 'Event updated' } },
        },
        delete: {
          tags: ['Events'],
          summary: 'Delete event (Admin)',
          security: [{ bearerAuth: [] }],
          parameters: [
            { in: 'path', name: 'id', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          responses: { '200': { description: 'Event deleted' } },
        },
      },
      '/api/v1/events/{id}/volunteers': {
        get: {
          tags: ['Events'],
          summary: 'List registered volunteers for event (Admin)',
          security: [{ bearerAuth: [] }],
          parameters: [
            { in: 'path', name: 'id', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          responses: { '200': { description: 'Event volunteers' } },
        },
      },
      '/api/v1/applications': {
        get: {
          tags: ['Applications'],
          summary: 'List applications (Volunteer sees own; Admin sees all in tenant)',
          security: [{ bearerAuth: [] }],
          responses: { '200': { description: 'Paginated applications' } },
        },
        post: {
          tags: ['Applications'],
          summary: 'Apply to an event',
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['eventId'],
                  properties: { eventId: { type: 'string', format: 'uuid' } },
                },
              },
            },
          },
          responses: {
            '201': { description: 'Application submitted' },
            '409': { description: 'Already applied' },
          },
        },
      },
      '/api/v1/applications/{id}/approve': {
        patch: {
          tags: ['Applications'],
          summary: 'Approve volunteer application (Admin)',
          security: [{ bearerAuth: [] }],
          parameters: [
            { in: 'path', name: 'id', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          responses: { '200': { description: 'Application approved' } },
        },
      },
      '/api/v1/applications/{id}/reject': {
        patch: {
          tags: ['Applications'],
          summary: 'Reject volunteer application (Admin)',
          security: [{ bearerAuth: [] }],
          parameters: [
            { in: 'path', name: 'id', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          responses: { '200': { description: 'Application rejected' } },
        },
      },
      '/api/v1/roles': {
        get: {
          tags: ['Roles'],
          summary: 'List volunteer role assignments',
          security: [{ bearerAuth: [] }],
          responses: { '200': { description: 'Role assignments' } },
        },
      },
      '/api/v1/roles/events/{eventId}': {
        get: {
          tags: ['Roles'],
          summary: 'Get approved volunteers for event role assignment (Admin)',
          security: [{ bearerAuth: [] }],
          parameters: [
            {
              in: 'path',
              name: 'eventId',
              required: true,
              schema: { type: 'string', format: 'uuid' },
            },
          ],
          responses: { '200': { description: 'Event role form data' } },
        },
        put: {
          tags: ['Roles'],
          summary: 'Assign roles to approved event volunteers (Admin)',
          security: [{ bearerAuth: [] }],
          parameters: [
            {
              in: 'path',
              name: 'eventId',
              required: true,
              schema: { type: 'string', format: 'uuid' },
            },
          ],
          responses: { '200': { description: 'Roles saved' } },
        },
      },
      '/api/v1/attendance': {
        get: {
          tags: ['Attendance'],
          summary: 'List attendance records',
          security: [{ bearerAuth: [] }],
          responses: { '200': { description: 'Attendance records' } },
        },
      },
      '/api/v1/attendance/check-in': {
        post: {
          tags: ['Attendance'],
          summary: 'Volunteer QR code self check-in (marks Present + emits Socket.IO update)',
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['token'],
                  properties: { token: { type: 'string' } },
                },
              },
            },
          },
          responses: {
            '200': { description: 'Attendance marked present via QR' },
            '403': { description: 'Not approved or cross-tenant QR token' },
          },
        },
      },
      '/api/v1/attendance/events/{eventId}/qr': {
        get: {
          tags: ['Attendance'],
          summary: 'Generate signed Event QR check-in token and image data URL (Admin)',
          security: [{ bearerAuth: [] }],
          parameters: [
            {
              in: 'path',
              name: 'eventId',
              required: true,
              schema: { type: 'string', format: 'uuid' },
            },
          ],
          responses: { '200': { description: 'Signed check-in QR payload' } },
        },
      },
      '/api/v1/attendance/events/{eventId}': {
        get: {
          tags: ['Attendance'],
          summary: 'Get approved volunteers for event attendance (Admin)',
          security: [{ bearerAuth: [] }],
          parameters: [
            {
              in: 'path',
              name: 'eventId',
              required: true,
              schema: { type: 'string', format: 'uuid' },
            },
          ],
          responses: { '200': { description: 'Attendance form data' } },
        },
        put: {
          tags: ['Attendance'],
          summary: 'Save event attendance records (Admin)',
          security: [{ bearerAuth: [] }],
          parameters: [
            {
              in: 'path',
              name: 'eventId',
              required: true,
              schema: { type: 'string', format: 'uuid' },
            },
          ],
          responses: { '200': { description: 'Attendance saved' } },
        },
      },
      '/api/v1/certificates': {
        get: {
          tags: ['Certificates'],
          summary: 'List certificates',
          security: [{ bearerAuth: [] }],
          responses: { '200': { description: 'Paginated certificates' } },
        },
      },
      '/api/v1/certificates/verify/{code}': {
        get: {
          tags: ['Certificates'],
          summary: 'Publicly verify a certificate by code (no authentication required)',
          parameters: [{ in: 'path', name: 'code', required: true, schema: { type: 'string' } }],
          responses: {
            '200': { description: 'Verified certificate metadata' },
            '404': { description: 'Certificate code not found' },
          },
        },
      },
      '/api/v1/tenants/manage': {
        get: {
          tags: ['Tenants'],
          summary: 'List all organizations with tenant statistics (SUPER_ADMIN only)',
          security: [{ bearerAuth: [] }],
          responses: { '200': { description: 'All tenants with statistics' } },
        },
      },
      '/api/v1/tenants/{id}': {
        patch: {
          tags: ['Tenants'],
          summary: 'Update organization metadata or active status (SUPER_ADMIN only)',
          security: [{ bearerAuth: [] }],
          parameters: [
            { in: 'path', name: 'id', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          responses: { '200': { description: 'Tenant updated' } },
        },
      },
      '/api/v1/audit-logs': {
        get: {
          tags: ['Audit'],
          summary: 'List tenant-scoped security and activity audit logs (Admin)',
          security: [{ bearerAuth: [] }],
          parameters: [{ $ref: '#/components/parameters/TenantHeader' }],
          responses: { '200': { description: 'Paginated audit logs' } },
        },
      },
      '/api/v1/audit-logs/export': {
        get: {
          tags: ['Audit'],
          summary: 'Export filtered tenant audit logs as CSV (Admin)',
          security: [{ bearerAuth: [] }],
          parameters: [{ $ref: '#/components/parameters/TenantHeader' }],
          responses: {
            '200': { description: 'CSV export', content: { 'text/csv': {} } },
          },
        },
      },
      '/api/v1/certificates/events/{eventId}/generate': {
        post: {
          tags: ['Certificates'],
          summary: 'Generate certificates for present volunteers (Admin)',
          security: [{ bearerAuth: [] }],
          parameters: [
            {
              in: 'path',
              name: 'eventId',
              required: true,
              schema: { type: 'string', format: 'uuid' },
            },
          ],
          responses: { '201': { description: 'Certificates generated' } },
        },
      },
      '/api/v1/certificates/{id}/download': {
        get: {
          tags: ['Certificates'],
          summary: 'Download A4 landscape certificate PDF (BOLA guarded)',
          security: [{ bearerAuth: [] }],
          parameters: [
            { in: 'path', name: 'id', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          responses: {
            '200': { description: 'PDF binary stream', content: { 'application/pdf': {} } },
            '403': { description: 'BOLA / cross-tenant denied' },
          },
        },
      },
      '/api/v1/rpc': {
        post: {
          tags: ['JSON-RPC 2.0'],
          summary: 'Execute JSON-RPC 2.0 batch/action procedures (Admin)',
          description:
            'Supported methods: approveApplication, bulkMarkAttendance, generateEventCertificates. Supports single or array batch JSON-RPC 2.0 payloads.',
          security: [{ bearerAuth: [] }],
          parameters: [{ $ref: '#/components/parameters/TenantHeader' }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['jsonrpc', 'method'],
                  properties: {
                    jsonrpc: { type: 'string', enum: ['2.0'] },
                    id: { type: 'string', example: '1' },
                    method: {
                      type: 'string',
                      enum: [
                        'approveApplication',
                        'bulkMarkAttendance',
                        'generateEventCertificates',
                      ],
                    },
                    params: { type: 'object' },
                  },
                },
              },
            },
          },
          responses: {
            '200': { description: 'JSON-RPC 2.0 response or batch array' },
            '403': { description: 'RBAC or cross-tenant denied' },
          },
        },
      },
    },
  };
}
