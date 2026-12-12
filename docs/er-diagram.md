# Volunteer Atlas — Multi-Tenant Entity-Relationship Diagram

```mermaid
erDiagram
  TENANTS ||--o{ USERS : "has members"
  TENANTS ||--o{ EVENTS : "owns events"
  TENANTS ||--o{ AUDIT_LOGS : "records"
  USERS ||--o{ OAUTH_ACCOUNTS : "links"
  USERS ||--o{ REFRESH_TOKENS : "rotates"
  USERS ||--o{ EVENT_APPLICATIONS : "submits"
  EVENTS ||--o{ EVENT_APPLICATIONS : "receives"
  USERS ||--o{ ROLE_ASSIGNMENTS : "assigned"
  EVENTS ||--o{ ROLE_ASSIGNMENTS : "defines"
  USERS ||--o{ ATTENDANCE : "marked"
  EVENTS ||--o{ ATTENDANCE : "tracks"
  USERS ||--o{ CERTIFICATES : "earns"
  EVENTS ||--o{ CERTIFICATES : "issues"

  TENANTS {
    uuid id PK
    varchar name
    varchar slug UK
    varchar tagline
    boolean is_active
  }
  USERS {
    uuid id PK
    uuid tenant_id FK
    varchar role
    varchar name
    varchar username
    varchar email
    varchar phone
    varchar department
    varchar password_hash
  }
  EVENTS {
    uuid id PK
    uuid tenant_id FK
    uuid created_by FK
    varchar event_name
    date event_date
    varchar venue
    text description
    int required_volunteers
  }
  EVENT_APPLICATIONS {
    uuid id PK
    uuid tenant_id FK
    uuid volunteer_id FK
    uuid event_id FK
    varchar status
  }
  ROLE_ASSIGNMENTS {
    uuid id PK
    uuid tenant_id FK
    uuid volunteer_id FK
    uuid event_id FK
    varchar role_name
  }
  ATTENDANCE {
    uuid id PK
    uuid tenant_id FK
    uuid volunteer_id FK
    uuid event_id FK
    varchar attendance_status
  }
  CERTIFICATES {
    uuid id PK
    uuid tenant_id FK
    uuid volunteer_id FK
    uuid event_id FK
    varchar certificate_code UK
    date issue_date
    varchar pdf_status
  }
```
