# Socket.IO Real-Time Backend Integration (BE-17)

## Overview

This module provides real-time notification functionality using Socket.IO for the Event Management & Ticketing Platform. It enables backend systems to broadcast inventory updates and check-in status changes to connected frontend clients.

## CORS Configuration

Socket.IO CORS is configured using the same settings as the REST API:

- **Allowed origins**: Defined in `config.frontend_url` and `config.allowed_origins`
- **Methods**: `GET`, `POST`
- **Credentials**: Supported

The CORS origin check uses the same normalization logic as the Express CORS middleware (trailing slashes are stripped).

## Supported Socket Events

### Room Management

#### `join:event`

Joins a client to an event-specific room.

**Payload:**
```json
{
  "eventId": "string"  // The UUID of the event
}
```

**Behavior:**
- Validates that `eventId` is provided and is a string
- Checks if the event exists in the database
- Verifies the event status is "PUBLISHED"
- Joins the client to the room `event:<eventId>`
- Emits an `error` event if validation fails

#### `leave:event`

Leaves a client from an event-specific room.

**Payload:**
```json
{
  "eventId": "string"  // The UUID of the event
}
```

**Behavior:**
- Validates that `eventId` is provided and is a string
- Checks if the event exists in the database
- Leaves the client from the room `event:<eventId>`

### Inventory Updates

#### `inventory:update`

Broadcasts real-time inventory updates when ticket stock changes.

**Payload:**
```json
{
  "eventId": "string",          // The UUID of the event
  "ticketTypeId": "uuid",       // The UUID of the ticket type
  "availableQuantity": number,  // Available (unsold, unreserved) tickets
  "reservedQuantity": number,   // Currently reserved tickets
  "soldQuantity": number,       // Total sold tickets
  "updatedAt": "string"         // ISO timestamp of the update
}
```

**Emission Triggers:**
- After a booking reserves ticket inventory (via `createBooking`)
- After a booking is cancelled (via `cancelBooking`)
- After bookings expire through the expiry worker (via `expirePendingBookings`)
- After a booking is confirmed following successful payment (via `processGatewayCallback`)

**Room:** `event:<eventId>`

### Check-in Updates

#### `checkin:update`

Broadcasts real-time check-in status when a ticket is successfully checked in.

**Payload:**
```json
{
  "eventId": "string",      // The UUID of the event
  "ticketId": "uuid",       // The UUID of the ticket
  "status": "CHECKED_IN",   // Always "CHECKED_IN"
  "checkedInAt": "string"   // ISO timestamp of check-in
}
```

**Emission Triggers:**
- After a successful QR code check-in (via `verifyAndCheckInTicket`)

**Room:** `event:<eventId>`

**Important:** No broadcast is emitted for:
- Invalid or tampered QR tokens
- Tickets belonging to a different event
- Cancelled tickets
- Already-used tickets

## Room Naming Convention

All event-specific rooms follow the pattern:

```
event:<eventId>
```

Where `<eventId>` is the UUID of the event. Clients should subscribe to the room matching their event of interest to receive relevant updates.

## Implementation Details

### Getting the Socket.IO Instance

Use the `getIO()` function to access the Socket.IO server instance:

```typescript
import { getIO } from "@/app/lib/socket";
const io = getIO();
```

### Emitting Events

The following helper functions are available for emitting events:

- `emitInventoryUpdate(tx, eventId, items)` - Emits inventory:update events
- `emitCheckInUpdate(tx, eventId, ticketId)` - Emits checkin:update events

Both functions are exported from their respective modules and should be called after successful database transactions.

### Error Handling

- Invalid payloads emit an `error` event with a descriptive message
- Non-existent events emit an `error` event with "Event not found"
- Non-published events emit an `error` event with "Event is not available for booking"
- Connection errors are handled via the `connect_error` event

### Graceful Shutdown

The server handles graceful shutdown through the `shutdown` function in `server.ts`, which:
- Stops the booking expiry worker
- Closes the HTTP server
- Disconnects from PostgreSQL and Redis
- Exits the process cleanly on SIGINT/SIGTERM