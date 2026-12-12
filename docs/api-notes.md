# Volunteer Atlas — API & Protocol Notes

## 1. Versioned REST API (`/api/v1`)

- Interactive OpenAPI/Swagger UI: `/api/docs` (spec JSON at `/api/docs.json`)
- Readiness Probe: `GET /healthz` (verifies PostgreSQL, Redis, and Kafka connectivity)
- Auth & Tenants:
  - `GET /api/v1/tenants` (public organization list, cached + `ETag`)
  - `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me`
  - `GET /api/v1/auth/oauth/google`, `GET /api/v1/auth/oauth/google/callback`, `POST /api/v1/auth/oauth/exchange`
- Dashboards & Users:
  - `GET /api/v1/dashboard/admin`, `GET /api/v1/dashboard/volunteer`
  - `GET /api/v1/users`, `GET /api/v1/users/:id` (BOLA-guarded)
- Events:
  - `GET /api/v1/events/public`, `GET /api/v1/events`, `GET /api/v1/events/:id`
  - `POST /api/v1/events`, `PATCH /api/v1/events/:id`, `DELETE /api/v1/events/:id`
  - `GET /api/v1/events/:id/volunteers`, `POST /api/v1/events/generate-description`
- Applications, Roles, Attendance, Certificates:
  - `GET/POST /api/v1/applications`, `PATCH /api/v1/applications/:id/approve|reject`
  - `GET /api/v1/roles`, `GET/PUT /api/v1/roles/events/:eventId`
  - `GET /api/v1/attendance`, `GET/PUT /api/v1/attendance/events/:eventId`
  - `GET /api/v1/certificates`, `POST /api/v1/certificates/events/:eventId/generate`, `GET /api/v1/certificates/:id/download`

## 2. JSON-RPC 2.0 (`POST /api/v1/rpc`)

Authenticated (`TENANT_ADMIN` / `SUPER_ADMIN`) single or batch JSON-RPC 2.0 calls:

- `approveApplication` (`{ applicationId }`)
- `bulkMarkAttendance` (`{ eventId, records: [{ volunteerId, status }] }`)
- `generateEventCertificates` (`{ eventId }`)

## 3. Socket.IO Real-Time Rooms

- Rooms: `tenant:{tenantId}`, `tenant:{tenantId}:admins`, `tenant:{tenantId}:user:{userId}`, `tenant:{tenantId}:event:{eventId}`
- Events: `application:updated`, `attendance:updated`, `role:assigned`, `certificate:ready`
