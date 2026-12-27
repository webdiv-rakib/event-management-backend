# EventSphere Backend API Contract


Express 5, TypeScript, Prisma 7, PostgreSQL, Redis, Zod, and optional integrations for EventSphere.

> **Contract status:** This document distinguishes currently implemented HTTP APIs from planned APIs. Planned paths are proposed resource contracts based on the Prisma domain model and the BE-03 scope. The repository does not contain BE-02 or BE-04 through BE-20 documents, so those proposed paths and fields require team confirmation.

## Table of Contents

- [Project and API Configuration](#project-and-api-configuration)
- [Implementation Status](#implementation-status)
- [Authentication and Authorization](#authentication-and-authorization)
- [Role and Permission Matrix](#role-and-permission-matrix)
- [Standard Response Contract](#standard-response-contract)
- [Pagination, Filtering, and Sorting](#pagination-filtering-and-sorting)
- [Implemented Authentication Endpoints](#implemented-authentication-endpoints)
- [Implemented User Administration Endpoints](#implemented-user-administration-endpoints)
- [Implemented Event Category Endpoints](#implemented-event-category-endpoints)
- [Planned API Inventory](#planned-api-inventory)
- [Domain and Business Contracts](#domain-and-business-contracts)
- [HTTP Status Reference](#http-status-reference)
- [Frontend Integration](#frontend-integration)
- [Missing Requirements and Decisions](#missing-requirements-and-decisions)
- [Verification and Quality Checks](#verification-and-quality-checks)
- [Postman Collection](#postman-collection)
- [Setup](#setup)

## Project and API Configuration

| Setting | Current value |
|---|---|
| Development base URL | `http://localhost:5000` |
| API base URL | `http://localhost:5000/api/v1` |
| Production base URL | Not configured; use the deployment provider's URL |
| API prefix | `/api/v1` |
| Health | `GET /health` |
| Root | `GET /` |
| Request/response | JSON; `multipart/form-data` only for uploads |
| CORS | Allows `FRONTEND_URL` and comma-separated `ALLOWED_ORIGINS` |
| Cross-origin credentials | Enabled; frontend must send `credentials: "include"` |

The configured backend URL is `BACKEND_URL` (default `http://localhost:5000`). `FRONTEND_URL` defaults to `http://localhost:3000`. Production values must be supplied through environment variables.

## Implementation Status

| Status | Meaning |
|---|---|
| **Implemented** | Mounted in `src/app/routes/index.ts` and backed by current controller/service code |
| **Planned** | Domain model exists or task scope requires it, but no HTTP module is mounted |
| **Needs decision** | No reliable repository requirement or implementation evidence exists |

Mounted API modules include authentication, user administration, events, event
categories, ticket types, bookings, payments, refunds, tickets, check-in,
analytics, reviews, promotions, and admin operations. Other Prisma domain
models may not yet have HTTP endpoints.

## Authentication and Authorization

### Access and refresh tokens

- Access and refresh tokens are JWTs.
- Protected routes accept `Authorization: Bearer <accessToken>`.
- Protected routes prefer the `accessToken` HTTP-only cookie if present.
- Login, Google login, and email verification set both `accessToken` and `refreshToken` cookies.
- Refresh can read `refreshToken` from the HTTP-only cookie or, when the cookie is unavailable, an optional JSON body field.
- Password reset and registration OTPs are Redis-backed and expire after 5 minutes.
- Access token and refresh token lifetimes come from `JWT_ACCESS_EXPIRES_IN` and `JWT_REFRESH_EXPIRES_IN`; `.env.example` uses `1d` and `7d`.
- Refresh tokens are currently stateless JWTs and cannot be individually revoked.
- Logout clears both cookies but does not revoke already-issued stateless JWTs.

Cookie configuration:

| Cookie | `HttpOnly` | `Secure` | `SameSite` | Path | Configured lifetime |
|---|---|---|---|---|---|
| `accessToken` | Yes | Production only | `none` in production, `lax` in development | Default `/` | `JWT_ACCESS_EXPIRES_IN` |
| `refreshToken` | Yes | Production only | `none` in production, `lax` in development | Default `/` | `JWT_REFRESH_EXPIRES_IN` |

Tokens are delivered only through HTTP-only cookies by the authentication controllers. Ordinary clients should rely on cookies and must not log, persist, or read refresh tokens in JavaScript. Bearer access-token support remains available for explicitly approved non-browser clients.

### Authentication lifecycle

1. **Register:** `POST /api/v1/auth/register` stores a password-hash and OTP session in Redis, then emails an OTP.
2. **Resend registration OTP:** `POST /api/v1/auth/resend-otp`.
3. **Verify email:** `POST /api/v1/auth/verify-email` creates the user, sets cookies, and returns the user.
4. **Login:** `POST /api/v1/auth/login` validates credentials and sets cookies.
5. **Refresh:** `POST /api/v1/auth/refresh-token` validates the refresh token, rotates both cookies, and returns user data.
6. **Logout:** `POST /api/v1/auth/logout` clears cookies.
7. **Current user:** `GET /api/v1/auth/profile` or `/me`.
8. **Forgot/reset:** `POST /api/v1/auth/forgot-password`, then `POST /api/v1/auth/reset-password`.
9. **Google:** `POST /api/v1/auth/google-login` accepts a Google ID token.

### Password and account rules

Passwords require 8-32 characters and at least one uppercase letter, lowercase letter, number, and special character. Registration name is 2-100 characters. Phone is 6-20 characters when supplied. Google-only accounts cannot log in with a local password or use local password change.

### Global roles

The implemented global roles are:

- `SUPER_ADMIN`
- `ADMIN`
- `ORGANIZER`
- `ATTENDEE`
- `EVENT_STAFF`

Organization membership is separate: `OWNER`, `MANAGER`, or `STAFF` in `OrganizationMember`. Event staff authorization must come from an active event assignment and must not be inferred from a global role or organization role.

## Role and Permission Matrix

| Resource/operation | Public | ATTENDEE | ORGANIZER | EVENT_STAFF | ADMIN | SUPER_ADMIN |
|---|---:|---:|---:|---:|---:|---:|
| Register/login/forgot/reset | Yes | Yes | Yes | Yes | Yes | Yes |
| Own profile | - | Yes | Yes | Yes | Yes | Yes |
| Browse public events | Yes | Yes | Yes | Yes | Yes | Yes |
| Create/manage organization events | - | - | Organizer + organization OWNER/MANAGER | - | Planned moderation/admin scope | Planned moderation/admin scope |
| Check in assigned event | - | - | - | Active event assignment | Planned | Planned |
| Own bookings/tickets/refunds | - | Yes | Yes | Yes | - | - |
| List/get/update user administration | - | - | - | - | List/get/status | All user operations |
| Set global role | - | - | - | - | - | Yes |
| Soft-delete user | - | - | - | - | - | Yes |

The matrix combines confirmed current behavior and planned authorization. No organization, event, booking, payment, or review route is currently mounted, so planned cells are not implementation guarantees.

## Standard Response Contract

### Actual success envelope

```json
{
  "success": true,
  "statusCode": 200,
  "message": "Resource fetched successfully",
  "data": {},
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1
  }
}
```

`meta` is present only for paginated endpoints. `data` may be an object, array, or `null`. A new resource normally uses `201`; no-content operations, if introduced, should use `204` with no JSON body.

### Actual error envelope

```json
{
  "success": false,
  "statusCode": 404,
  "name": "NotFound",
  "message": "User not found"
}
```

Zod validation errors use:

```json
{
  "success": false,
  "statusCode": 400,
  "name": "ValidationError",
  "message": "Name must be at least 2 characters long",
  "errorSources": [
    {
      "path": "name",
      "message": "Name must be at least 2 characters long"
    }
  ]
}
```

Use the actual `success`, `statusCode`, `name`, `message`, and optional `errorSources` fields. Do not introduce a second frontend parser for planned modules. Nullable fields must be represented as `null`, not omitted. Production responses must not expose a 500-level stack.

## Pagination, Filtering, and Sorting

The current pagination implementation applies to `GET /api/v1/users`:

| Parameter | Type | Default | Rules |
|---|---|---|---|
| `page` | integer | `1` | Minimum 1 |
| `limit` | integer | `10` | Minimum 1; maximum 100 |
| `search` | string | none | Module-specific text search |
| `sortBy` | string | none | Not implemented yet; no current endpoint accepts it |
| `sortOrder` | `asc`/`desc` | none | Not implemented yet; no current endpoint accepts it |

All future list endpoints should follow this response shape:

```json
{
  "success": true,
  "statusCode": 200,
  "message": "Resources fetched successfully",
  "data": [],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 0,
    "totalPages": 1
  }
}
```

Any cursor-based pagination or module-specific sorting requires a separately documented exception.

## Implemented Authentication Endpoints

All paths are relative to `http://localhost:5000/api/v1`.

| Endpoint | Method | Status | Auth | Body/query |
|---|---|---|---|---|
| `/auth/register` | POST | Implemented | Public | `{ name, email, password, phone? }` |
| `/auth/resend-otp` | POST | Implemented | Public | `{ email }` |
| `/auth/verify-email` | POST | Implemented | Public | `{ email, otp }` |
| `/auth/login` | POST | Implemented | Public | `{ email, password }` |
| `/auth/logout` | POST | Implemented | Public | No body |
| `/auth/profile` | GET | Implemented | Any active global role | No body |
| `/auth/me` | GET | Implemented | Any active global role | Alias for profile |
| `/auth/profile` | PATCH | Implemented | Any active global role | `{ name?, phone? }` |
| `/auth/refresh-token` | POST | Implemented | Refresh cookie/body | `{ refreshToken? }` |
| `/auth/google-login` | POST | Implemented | Public | `{ idToken }` |
| `/auth/forgot-password` | POST | Implemented | Public | `{ email }` |
| `/auth/reset-password` | POST | Implemented | Public | `{ email, newPassword, otp }` |
| `/auth/change-password` | PATCH | Implemented | Any active global role | `{ currentPassword, newPassword }` |
| `/auth/profile-image` | PATCH | Implemented | Any active global role | `multipart/form-data`: `profileImage` |

Profile image upload accepts JPEG, JPG, PNG, WEBP, and AVIF, uses memory storage, and has a 10 MB limit. Cloudinary must be configured.

### Authentication examples

**Register — `201 Created`**

```json
{
  "success": true,
  "statusCode": 201,
  "message": "Verification OTP sent to your email",
  "data": null
}
```

**Verify email/login success — `201` for verify; `200` for login**

```json
{
  "success": true,
  "statusCode": 200,
  "message": "User logged in successfully",
  "data": {
    "user": {
      "id": "01900000-0000-7000-8000-000000000000",
      "name": "John Doe",
      "email": "john@example.com",
      "role": "ATTENDEE",
      "imageUrl": null
    }
  }
}
```

Do not expose refresh tokens to JavaScript when cookie authentication is used. Current login, Google login, email-verification, and refresh responses return user data only; access and refresh tokens are delivered through HTTP-only cookies.

### Authentication errors

Common status codes:

- `400` invalid Zod input, expired/invalid OTP, no uploaded file, or Google-only password-change issue.
- `401` missing/invalid/expired access or refresh token, invalid credentials.
- `403` deleted, inactive, suspended, or forbidden account/role.
- `409` duplicate email or already-verified email.
- `422` not currently emitted by the global handler; validate with `400`/Zod in the current implementation.

## Implemented User Administration Endpoints

| Endpoint | Method | Status | Auth | Query/body |
|---|---|---|---|---|
| `/users?page=1&limit=10&search=&role=&status=` | GET | Implemented | `ADMIN` or `SUPER_ADMIN` | Optional `page`, `limit`, `search`, `role`, `status` |
| `/users/:id` | GET | Implemented | `ADMIN` or `SUPER_ADMIN` | Path `id` |
| `/users/:id/status` | PATCH | Implemented | `ADMIN` or `SUPER_ADMIN` | `{ status: UserStatus }` |
| `/users/:id/role` | PATCH | Implemented | `SUPER_ADMIN` | `{ role: Role }` |
| `/users/:id` | DELETE | Implemented | `SUPER_ADMIN` | Sets deleted status and deletedAt |

`Role` values are `SUPER_ADMIN`, `ADMIN`, `ORGANIZER`, `ATTENDEE`, `EVENT_STAFF`. `UserStatus` values are `ACTIVE`, `INACTIVE`, `SUSPENDED`, `DELETED`.

Paginated user response example:

```json
{
  "success": true,
  "statusCode": 200,
  "message": "Users fetched successfully",
  "data": [],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 0,
    "totalPages": 1
  }
}
```

## Implemented Event Management Endpoints

All event routes use `/api/v1/events`.

| Method | Endpoint | Purpose | Authentication |
|---|---|---|---|
| `POST` | `/events` | Create an event | `ORGANIZER`, `ADMIN`, or `SUPER_ADMIN` |
| `PATCH` | `/events/:id` | Update an event | Event owner or `ADMIN`/`SUPER_ADMIN` |
| `DELETE` | `/events/:id` | Delete an eligible event | Event owner or `ADMIN`/`SUPER_ADMIN` |
| `GET` | `/events/my` | List organizer events | `ORGANIZER`, `ADMIN`, or `SUPER_ADMIN` |
| `GET` | `/events` | Discover public upcoming events | Public |
| `GET` | `/events/:id` | Get public event details | Public |

### Event create and update rules

- Create payload fields: `title`, `categoryId`, `format`, `startAt`, `endAt`, optional `shortDescription`, `description`, `organizationId`, `visibility`, `venueName`, `address`, `city`, `country`, `onlineUrl`, `timezone`, `bannerUrl`, `capacity`, and `status`.
- `organizerId` is never accepted from the request body.
- Public creation supports only `DRAFT` and `PUBLISHED`.
- Physical and hybrid events require `venueName`; online events require `onlineUrl`.
- `startAt` must be before `endAt`.
- Category references must exist and be active.
- Organization references require an active organization and either organization ownership or an active `OWNER`/`MANAGER` membership for organizers.
- `PATCH` payloads must contain at least one field and reject unknown fields.
- A published event may only transition to `CANCELLED` through the organizer/API lifecycle.
- Existing additional administrative statuses remain available in the Prisma model for approved moderation workflows, but are not accepted by public create/update payloads.

### Event list query

`GET /api/v1/events` returns only public, published upcoming events whose
category, organizer, and organization are active. It defaults to `page=1`,
`limit=10`, and `sort=date`; search, category, date range, ticket price/type,
and sorting filters are also supported. Event responses include active ticket
types and available quantities.

`GET /api/v1/events/my` accepts:

- `page` from `1` to `100000`, default `1`
- `limit` from `1` to `100`, default `10`
- `status`
- `search`
- `sortBy`: `title`, `startAt`, `createdAt`, or `updatedAt`
- `sortOrder`: `asc` or `desc`

### Public event response

Public event details include category, organization, a minimal public organizer profile, and active ticket types. Ticket tier responses include available quantity but do not include booking or payment internals. Draft and cancelled events are not returned publicly. The event must be `PUBLISHED` and have `visibility=PUBLIC`.

### Event deletion

Deletion is blocked with `409 Conflict` when bookings or issued tickets exist. Use cancellation for events that have transactional history; do not hard-delete financial or ticket history.

## Implemented Event Category Endpoints

All category routes use `/api/v1/categories`.

| Method | Endpoint | Purpose | Authentication |
|---|---|---|---|
| `GET` | `/categories` | List active categories | Public |
| `GET` | `/categories/:slug` | Get an active category by slug | Public |
| `POST` | `/categories` | Create a category | `ADMIN` or `SUPER_ADMIN` |
| `PATCH` | `/categories/:id` | Update category fields | `ADMIN` or `SUPER_ADMIN` |
| `PATCH` | `/categories/:id/status` | Activate or deactivate a category | `ADMIN` or `SUPER_ADMIN` |
| `DELETE` | `/categories/:id` | Delete an unreferenced category | `ADMIN` or `SUPER_ADMIN` |

### Public category list and detail

`GET /api/v1/categories` accepts `page` (default `1`), `limit` (default `10`,
maximum `100`), `search` (category name), and `sort` (`sortOrder_asc`,
`sortOrder_desc`, `name_asc`, `name_desc`, `createdAt_asc`, or
`createdAt_desc`; default `sortOrder_asc`). Only active categories are
returned. Each category includes `id`, `name`, `slug`, `description`,
`imageUrl`, `sortOrder`, and `publishedEventCount`. Paginated responses use
the standard `meta` object. The count includes only publicly visible published
events owned by active organizers and organizations.

`GET /api/v1/categories/:slug` returns the same category details for an active
slug. Missing and inactive categories return `404`.

Example list response:

```json
{
  "success": true,
  "statusCode": 200,
  "message": "Categories retrieved successfully",
  "data": [
    {
      "id": "0194a7dc-4b6e-7c5e-8f6a-123456789abc",
      "name": "Technology",
      "slug": "technology",
      "description": "Technology, software and innovation events.",
      "imageUrl": null,
      "sortOrder": 1,
      "publishedEventCount": 4
    }
  ],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1
  }
}
```

### Admin category management

Create categories with `POST /api/v1/categories`:

```json
{
  "name": "Arts & Culture",
  "description": "Arts, culture and creative events.",
  "imageUrl": "https://example.com/categories/arts.jpg",
  "sortOrder": 7
}
```

The slug is generated from the name when omitted. An optional explicit slug
must be URL-friendly and unique; generated slugs receive a numeric suffix when
needed. Duplicate names return `409 Conflict`.

`PATCH /api/v1/categories/:id` accepts any non-empty subset of `name`, `slug`,
`description`, `imageUrl`, and `sortOrder`. Changing the name also updates the
slug unless an explicit slug is supplied. Send `null` for `description` or
`imageUrl` to clear either field.

`PATCH /api/v1/categories/:id/status` accepts:

```json
{ "isActive": false }
```

Inactive categories are hidden from category listing/detail and public event
discovery, including event detail lookup. Events cannot be assigned to an
inactive category.

`DELETE /api/v1/categories/:id` returns `409 Conflict` if any event references
the category. Deactivate referenced categories instead; the database relation
uses `ON DELETE RESTRICT` to preserve event history.

## Planned API Inventory

The following paths are **proposed contracts**, not implemented routes. They intentionally mirror REST resource names and the Prisma domain. Final endpoint names and behavior require BE-04 through BE-20 approval.

### Organizations and categories

| Endpoint | Method | Proposed auth/authorization | Request |
|---|---|---|---|
| `/organizations` | POST | Authenticated `ORGANIZER` applicant | name, description?, logoUrl?, websiteUrl?, contactEmail?, contactPhone? |
| `/organizations` | GET | Public | page, limit, search, status? |
| `/organizations/:id` | GET | Public for active; owner/admin otherwise | none |
| `/organizations/:id` | PATCH | Organization OWNER/MANAGER | organization fields |
| `/organizations/:id/members` | GET | Organization OWNER/MANAGER | page, limit |
| `/organizations/:id/members` | POST | Organization OWNER/MANAGER | userId, membershipRole |
| `/organizations/:id/members/:memberId` | PATCH | Organization OWNER/MANAGER | membershipRole?, status? |
| `/organizations/:id/members/:memberId` | DELETE | Organization OWNER/MANAGER | remove membership |
| `/organizations/:id/status` | PATCH | ADMIN/SUPER_ADMIN | status, approval/rejection data |
### Events

| Endpoint | Method | Proposed auth/authorization | Request |
|---|---|---|---|
| `/events` | GET | Public for public events | page, limit, search, categoryId, format, visibility, city, status, startAtFrom, startAtTo, sortBy, sortOrder |
| `/events/:id` | GET | Public/private rules TBD | none |
| `/events/slug/:slug` | GET | Public/private rules TBD | none |
| `/events` | POST | ORGANIZER + organization OWNER/MANAGER | organizerId? service-owned, organizationId?, categoryId, title, description, format, visibility, venue/address/city/country/onlineUrl, startAt, endAt, timezone, capacity? |
| `/events/:id` | PATCH | ORGANIZER or organization OWNER/MANAGER | mutable event fields |
| `/events/:id/publish` | POST | Organization OWNER/MANAGER or admin approval workflow TBD | no body |
| `/events/:id/cancel` | POST | Organization OWNER/MANAGER or ADMIN | reason? |
| `/events/:id/status` | PATCH | ADMIN/SUPER_ADMIN | status, rejectionReason? |
| `/events/:id/banner` | PATCH | Organization OWNER/MANAGER | `multipart/form-data`: banner |
| `/events/:id/staff` | GET | Organization OWNER/MANAGER | page, limit |
| `/events/:id/staff` | POST | Organization OWNER/MANAGER | userId |
| `/events/:id/staff/:assignmentId` | PATCH | Organization OWNER/MANAGER | status |
| `/events/:id/staff/:assignmentId` | DELETE | Organization OWNER/MANAGER | revoke assignment |

Event fields and lifecycle come from Prisma:

- `format`: `IN_PERSON`, `ONLINE`, `HYBRID`
- `visibility`: `PUBLIC`, `PRIVATE`, `UNLISTED`
- `status`: `DRAFT`, `PENDING_APPROVAL`, `PUBLISHED`, `REJECTED`, `CANCELLED`, `COMPLETED`

### Ticket types

| Endpoint | Method | Proposed auth/authorization | Request |
|---|---|---|---|
| `/events/:eventId/ticket-types` | GET | Public for published events; organization owner for drafts | page, limit |
| `/events/:eventId/ticket-types` | POST | Organization OWNER/MANAGER | name, description?, price, totalQuantity, saleStartsAt?, saleEndsAt?, minPerBooking, maxPerBooking, status? |
| `/ticket-types/:id` | GET | Public or authorized organizer | none |
| `/ticket-types/:id` | PATCH | Organization OWNER/MANAGER | mutable ticket fields |
| `/ticket-types/:id` | DELETE | Organization OWNER/MANAGER | only if unused, rules TBD |

### Reservations and bookings

| Endpoint | Method | Proposed auth/authorization | Request |
|---|---|---|---|
| `/bookings` | POST | Authenticated attendee | `{ eventId, items: [{ ticketTypeId, quantity }], promoCode?, attendeeNote?, idempotencyKey? }` |
| `/bookings` | GET | Authenticated; own bookings | page, limit, eventId?, status?, from?, to? |
| `/bookings/:id` | GET | Booking owner; authorized organizer/admin rules TBD | none |
| `/bookings/:id/cancel` | POST | Booking owner or authorized organizer | reason? |
| `/bookings/:id/release` | POST | Internal worker/admin | no body |
| `/bookings/:id/confirm` | POST | Payment service/internal only | paymentId and verified provider result |

Statuses: `PENDING`, `CONFIRMED`, `EXPIRED`, `CANCELLED`, `REFUND_REQUESTED`, `PARTIALLY_REFUNDED`, `REFUNDED`.

### Promotions

| Endpoint | Method | Proposed auth/authorization | Request |
|---|---|---|---|
| `/promo-codes/validate` | POST | Authenticated attendee | `{ code, eventId, subtotal }` |
| `/organizations/:organizationId/promo-codes` | GET | Organization OWNER/MANAGER | page, limit, status, eventId |
| `/organizations/:organizationId/promo-codes` | POST | Organization OWNER/MANAGER | code, eventId?, description?, discountType, discountValue, minOrderAmount?, maxDiscountAmount?, usageLimit?, perUserLimit?, startsAt?, expiresAt?, status? |
| `/promo-codes/:id` | GET | Organization OWNER/MANAGER | none |
| `/promo-codes/:id` | PATCH | Organization OWNER/MANAGER | mutable promo fields |
| `/promo-codes/:id/status` | PATCH | Organization OWNER/MANAGER | `{ status }` |

Promotion discount types are `PERCENTAGE` or `FIXED`; statuses are `ACTIVE`, `INACTIVE`, `EXPIRED`.

### Payments and refunds

| Endpoint | Method | Proposed auth/authorization | Request |
|---|---|---|---|
| `/payments/initiate` | POST | Booking owner | `{ bookingId, provider, idempotencyKey }` |
| `/payments/:id` | GET | Booking owner/admin | none |
| `/payments/verify/:providerRef` | POST | Booking owner/service callback rules TBD | provider-specific |
| `/payments/webhooks/sslcommerz` | POST | Public webhook; provider signature required | provider payload |
| `/refunds` | POST | Booking owner or authorized admin/organizer | `{ bookingId, paymentId?, amount, reason, idempotencyKey? }` |
| `/refunds` | GET | Owner; organization/admin scope TBD | page, limit, status |
| `/refunds/:id` | GET | Requester/admin/authorized organizer | none |
| `/refunds/:id/status` | PATCH | ADMIN/SUPER_ADMIN or authorized refund reviewer | `{ status, adminNote? }` |

Payment providers currently have only `SSLCOMMERZ` in Prisma. Payment statuses are `INITIATED`, `PENDING`, `SUCCEEDED`, `FAILED`, `CANCELLED`, `PARTIALLY_REFUNDED`, `REFUNDED`. Refund statuses are `REQUESTED`, `APPROVED`, `REJECTED`, `PROCESSING`, `COMPLETED`, `FAILED`.

### Tickets and check-in

| Endpoint | Method | Proposed auth/authorization | Request |
|---|---|---|---|
| `/tickets` | GET | Authenticated attendee | Own tickets; page, limit, eventId?, status? |
| `/tickets/:id` | GET | Ticket owner/admin/authorized organizer | none |
| `/tickets/:id/download` | GET | Ticket owner | none |
| `/check-in/scan` | POST | Active event staff assignment | `{ eventId, qrToken }` |
| `/events/:eventId/check-in-log` | GET | Organization OWNER/MANAGER or assigned staff? | page, limit, ticketId?, result? |

The API must return QR content rather than `qrTokenHash`. The database stores only `qrTokenHash` and QR tokens must be validated as secrets. Ticket statuses are `VALID`, `USED`, `CANCELLED`, `REFUNDED`. Check-in results are `SUCCESS`, `ALREADY_USED`, `INVALID`, `WRONG_EVENT`, `CANCELLED`, `REFUNDED`.

### Analytics

| Endpoint | Method | Proposed auth/authorization | Request |
|---|---|---|---|
| `/organizations/:id/analytics` | GET | Organization OWNER/MANAGER | from?, to? |
| `/events/:id/analytics` | GET | Organization OWNER/MANAGER/admin | from?, to? |
| `/events/:id/sales` | GET | Organization OWNER/MANAGER/admin | page, limit, from?, to? |
| `/events/:id/revenue` | GET | Organization OWNER/MANAGER/admin | from?, to?, groupBy? |
| `/admin/analytics/overview` | GET | ADMIN/SUPER_ADMIN | from?, to? |

The exact analytics response shape is TBD. It must be confirmed against BE-04 through BE-20.

### Administration

| Endpoint | Method | Proposed auth/authorization | Request |
|---|---|---|---|
| `/admin/users` | GET | ADMIN/SUPER_ADMIN | page, limit, search, role, status |
| `/admin/organizer-applications` | GET | ADMIN/SUPER_ADMIN | page, limit, status |
| `/admin/organizer-applications/:id/status` | PATCH | ADMIN/SUPER_ADMIN | `{ status, adminNote? }` |
| `/admin/events` | GET | ADMIN/SUPER_ADMIN | page, limit, status, search |
| `/admin/events/:id/status` | PATCH | ADMIN/SUPER_ADMIN | `{ status, rejectionReason? }` |
| `/admin/bookings` | GET | ADMIN/SUPER_ADMIN | page, limit, status, search |
| `/admin/payments` | GET | ADMIN/SUPER_ADMIN | page, limit, provider, status |
| `/admin/refunds` | GET | ADMIN/SUPER_ADMIN | page, limit, status |
| `/admin/reviews` | GET | ADMIN/SUPER_ADMIN | page, limit, status |
| `/admin/audit-logs` | GET | SUPER_ADMIN | page, limit, actorId?, action?, from?, to? |

### Reviews and AI

| Endpoint | Method | Proposed auth/authorization | Request |
|---|---|---|---|
| `/events/:eventId/reviews` | GET | Public for approved reviews | page, limit, rating? |
| `/events/:eventId/reviews` | POST | Authenticated attendee with eligible used ticket | `{ ticketId, rating, comment? }` |
| `/reviews/:id` | PATCH | Review owner before approval? | `{ rating?, comment? }` |
| `/admin/reviews/:id/status` | PATCH | ADMIN/SUPER_ADMIN | `{ status, moderationNote? }` |
| `/ai/events/:eventId/description` | POST | Organization OWNER/MANAGER | prompt/context fields, TBD |
| `/ai/events/:eventId/feedback-summary` | POST | Organization OWNER/MANAGER | from?, to? |

Rating constraints (for example, integer 1-5) and AI provider/request/response formats are not established in the repository.

### Notifications

| Endpoint | Method | Proposed auth/authorization | Request |
|---|---|---|---|
| `/notifications` | GET | Authenticated | page, limit, isRead?, type? |
| `/notifications/:id/read` | PATCH | Notification owner | no body |
| `/notifications/read-all` | PATCH | Authenticated | no body |

## Domain and Business Contracts

### Event lifecycle

The Prisma lifecycle is `DRAFT -> PENDING_APPROVAL -> PUBLISHED`, with `REJECTED` and `CANCELLED` as terminal/special states and `COMPLETED` after the event period. Exact transition permissions and whether draft-to-publish is direct are not implemented or documented and need approval.

### Inventory consistency

Ticket inventory must not become negative. A booking reservation should atomically increment `reservedQuantity` and a confirmation should move quantity from reserved to sold. Expired reservations must restore reserved capacity. Overselling and concurrent booking behavior require transactional database/Redis logic.

### Reservations and payments

- A pending booking is not confirmed until a verified payment succeeds.
- Booking and payment transitions must be valid and persisted atomically.
- `reservedUntil` must control expiration.
- `idempotencyKey` is the approved shape for avoiding duplicate booking/payment/refund operations.
- The frontend success redirect is not payment success evidence.
- Webhook signatures must be verified and webhook delivery must be processed idempotently.
- Only redacted, non-sensitive gateway fields may be stored.

### Refunds

Refund amounts must not exceed the refundable payment/booking amount. Refund transitions are `REQUESTED -> APPROVED -> PROCESSING -> COMPLETED` or `REJECTED/FAILED` as applicable. The project has no implementation defining partial refund eligibility, cutoff periods, or whether organizer approval is allowed.

### Reviews

Prisma requires an eligible ticket, permits only one review per user per event, stores rating and comment, and uses `PENDING`, `APPROVED`, or `REJECTED` moderation. The exact eligibility check (used ticket, ticket owner, event completion) is not implemented and is a team decision.

### QR and check-in

Only a QR-token hash is stored. A scan must validate assignment to the event, ticket status, event, and duplicate use atomically. `ALREADY_USED` must not downgrade or reprocess a ticket.

## HTTP Status Reference

| Code | Current/proposed use |
|---|---|
| `200 OK` | Successful fetch/update/action |
| `201 Created` | Created user, account verification, or future resource creation |
| `202 Accepted` | Proposed asynchronous AI, moderation, or payment operations |
| `204 No Content` | Proposed for operations that intentionally return no body; not currently used |
| `400 Bad Request` | Zod, malformed request, invalid OTP/action state, file validation |
| `401 Unauthorized` | Missing, invalid, or expired authentication |
| `403 Forbidden` | Valid authentication but forbidden account/role/resource |
| `404 Not Found` | Missing user or resource |
| `409 Conflict` | Duplicate email/resource or invalid conflict state |
| `422 Unprocessable Entity` | Proposed team convention; current implementation uses `400` |
| `429 Too Many Requests` | Proposed only after rate limiting is implemented |
| `500 Internal Server Error` | Unexpected server/database failure |
| `502 Bad Gateway` | Proposed provider/API gateway failure |
| `503 Service Unavailable` | Database/Redis/provider unavailable |

## Frontend Integration

### Axios/Fetch configuration

- Use `http://localhost:5000/api/v1` in development.
- Send `Content-Type: application/json` for JSON requests.
- Set `credentials: "include"` for login, refresh, logout, and protected cookie-authenticated requests.
- Send `Authorization: Bearer <accessToken>` only when using a bearer token instead of cookies.
- Configure CORS origins in `FRONTEND_URL` or `ALLOWED_ORIGINS`.
- Parse `response.success`, `response.statusCode`, `response.message`, and `response.data`.
- Parse validation failures from `errorSources` using `path` and `message`.
- Read pagination metadata from `meta`.
- Use `multipart/form-data` with the field name `profileImage` for profile-image uploads.
- Upload limits are currently 10 MB and image MIME types are JPEG, JPG, PNG, WEBP, and AVIF.

### Protected-route behavior

1. Attempt protected requests with the cookie.
2. On `401`, call `/auth/refresh-token`.
3. The refresh endpoint can use the HTTP-only cookie and should not require a refresh token in the body.
4. Retry the original request once; redirect to login if refresh fails.
5. Never expose or rely on refresh-token JavaScript state.
6. On `403`, show insufficient permission; do not treat it as expired authentication.

### Payment and booking state handling

- `PENDING` booking: wait for payment initiation.
- `SUCCEEDED` payment and webhook confirmation: only then treat a booking as confirmed.
- `FAILED`/`CANCELLED`: allow retry if the approved retry policy permits it.
- Refunding states must be handled from server polling/webhooks, not payment redirect state.

## Missing Requirements and Decisions

1. BE-02 and BE-04 through BE-20 documents are absent; proposed endpoints cannot yet be considered approved.
2. Production `BACKEND_URL`/domain is not configured.
3. Socket.IO usage is described in project context but no implementation is documented.
4. Redis is not used by modules other than OTP/registration state in current code.
5. Stripe support is absent; only SSLCommerz exists in Prisma.
6. Planned reservation expiration duration and worker behavior are not defined.
7. Event lifecycle transition permissions and publish/approval rules are not defined.
8. Organization application/approval workflow fields and routes are not defined.
9. Staff assignment scope and check-in log visibility need confirmation.
10. Review eligibility and rating constraints need confirmation.
11. AI provider, prompt limits, response status, and failure behavior are not defined.
12. Notification delivery, Socket.IO events, and payloads are not defined.
13. Analytics dimensions and response schemas are not defined.
14. Whether non-browser clients need a JSON bearer-token response requires security-team approval.
15. `422`, `429`, `502`, and cursor pagination are proposals; the current handler does not implement them.

## Verification and Quality Checks

Verified from repository source:

- API is mounted at `/api/v1`.
- Mounted route modules include auth, users, events, categories, ticket types,
  bookings, promo codes, payments, refunds, tickets, check-in, analytics,
  reviews, admin, and AI.
- Current success and error envelopes.
- Zod request fields.
- JWT and cookie configuration.
- Prisma enums and domain models.
- Profile upload MIME types and 10 MB limit.
- Pagination parser and meta format.
- CORS credential behavior.

Validation commands:

```sh
npm run typecheck
npm run lint:check
npm run format:check
npx prisma validate --schema prisma/schema
```

The public event discovery endpoint was runtime-tested after seeding, including
default pagination, search, category and ticket-price filtering, sorting, and
event details with ticket types. The category API was also exercised against
the configured database with Newman: all seven requests in the Categories
folder succeeded, including create/update, status changes, and deletion.

No BE-02 or BE-04 through BE-20 requirements were available for comparison.

## Postman Collection

Import [`postman_collection.json`](./postman_collection.json) into Postman and
set `baseUrl` to the backend origin (default `http://localhost:5000`). The
collection's **Categories** folder contains public list/detail requests and
admin create/update/activate/deactivate/delete requests.

For a Postman run:

1. Sign in with an active `ADMIN` or `SUPER_ADMIN` account. Keep Postman's
   cookie jar enabled so the HTTP-only access cookie is sent with protected
   requests. If an environment is selected, the Login test saves the cookie
   values there for bearer authentication.
2. Run **List Active Categories** first to populate `categoryId` and
   `categorySlug`.
3. Run **Get Category by Slug**, or run **Create Category**, **Update
   Category**, **Deactivate Category**, **Reactivate Category**, and **Delete
   Category** in order. The create request uses a unique name; delete succeeds
   only while no event references that category.

The category folder can also be run with Newman:

```sh
npx newman run postman_collection.json --folder Categories \
  --env-var "accessToken=<ADMIN_ACCESS_TOKEN>"
```

Do not save real access tokens in the collection file.

## Setup

1. Install Node.js and PostgreSQL, then copy `.env.example` to `.env`.
2. Set `DATABASE_URL`, `JWT_ACCESS_SECRET`, and `JWT_REFRESH_SECRET`.
3. Configure Redis for OTP flows and SMTP for email flows.
4. Configure Cloudinary for profile image uploads.
5. Configure Google OAuth only if Google login is needed.
6. Install dependencies with `npm install`.
7. Apply migrations with `npm run prisma:migrate`.
8. Seed the demo organizer, organization, categories, and 10 upcoming published
   events with ticket types using `npm run seed:demo`. If `ORGANIZER_EMAIL` is
   unset, the seed creates a demo-only organizer account without login credentials;
   configure `ORGANIZER_EMAIL` and `ORGANIZER_PASSWORD` to use a login-enabled
   organizer instead.
9. Start with `npm run dev`.

For an existing database, apply committed migrations with `npm run prisma:deploy` before starting the server. This includes `fix_user_image_fields_nullable`, which makes the `users.image_url` and `users.image_public_id` columns nullable and sets `image_public_id` to `VARCHAR(255)`, matching the Prisma schema. Do not use `migrate dev` against production.
