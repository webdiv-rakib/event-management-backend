import { Prisma } from "../../../generated/prisma/client";
import { TicketStatus } from "../../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../errors/AppError";
import type { IAuthUser } from "../auth/auth.interface";
import type {
  Event,
  Booking,
  Ticket,
  TicketType,
  Payment,
  CheckInLog,
  User,
} from "../../../generated/prisma/client";

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;

function parsePagination(query: { page: number; limit: number }) {
  const page = Math.max(Number(query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(query.limit) || 10, 1), 100);
  const skip = (page - 1) * limit;
  return { page, limit, skip };
}

/**
 * Get event organizer from event ID, checking authorization
 */
async function getEventOrganizer(eventId: string, authUser: IAuthUser) {
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: {
      id: true,
      organizerId: true,
      title: true,
    },
  });

  if (!event) {
    throw new AppError(404, "Event not found");
  }

  // Admins and super admins can access any event
  if (authUser.role !== "SUPER_ADMIN" && authUser.role !== "ADMIN") {
    if (event.organizerId !== authUser.userId) {
      throw new AppError(403, "You are not authorized to access this event");
    }
  }

  return event;
}

/**
 * Get successful payments for an event (excluding expired and cancelled unpaid bookings)
 */
async function getSuccessfulPayments(eventId: string) {
  return prisma.payment.findMany({
    where: {
      booking: {
        eventId,
        status: "CONFIRMED",
      },
      status: "SUCCEEDED" as const,
    },
    include: {
      booking: {
        select: {
          id: true,
          status: true,
          reservedUntil: true,
          createdAt: true,
        },
      },
    },
  });
}

/**
 * Get all bookings for an event, excluding expired and cancelled unpaid
 */
async function getEventBookings(eventId: string) {
  return prisma.booking.findMany({
    where: {
      eventId,
      status: "CONFIRMED",
    },
    include: {
      items: true,
      payments: {
        where: { status: "SUCCEEDED" as const },
        take: 1,
        orderBy: { createdAt: "desc" },
      },
    },
    orderBy: { createdAt: "desc" },
  });
}

/**
 * Get all tickets for an event
 */
async function getEventTickets(eventId: string) {
  return prisma.ticket.findMany({
    where: { eventId },
    include: {
      ticketType: true,
      booking: {
        select: {
          status: true,
          attendee: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      },
    },
  });
}

/**
 * Get check-in logs for an event
 */
async function getEventCheckInLogs(eventId: string) {
  return prisma.checkInLog.findMany({
    where: { eventId },
    select: {
      ticketId: true,
      result: true,
      scannedAt: true,
    },
    orderBy: { scannedAt: "desc" },
  });
}

/**
 * Get ticket types for an event
 */
async function getEventTicketTypes(eventId: string) {
  return prisma.ticketType.findMany({
    where: { eventId, status: "ACTIVE" },
    select: {
      id: true,
      name: true,
      description: true,
      price: true,
      totalQuantity: true,
      soldQuantity: true,
      reservedQuantity: true,
      status: true,
    },
  });
}

/**
 * Calculate revenue from successful payments for an event
 */
async function calculateEventRevenue(eventId: string) {
  const payments = await getSuccessfulPayments(eventId);

  let totalRevenue = 0;
  const uniqueBookingIds = new Set<string>();

  for (const payment of payments) {
    totalRevenue += Number(payment.amount);
    uniqueBookingIds.add(payment.bookingId);
  }

  // Calculate total tickets sold from booking items
  let ticketCount = 0;
  for (const bookingId of uniqueBookingIds) {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      select: { items: { select: { quantity: true } } },
    });
    if (booking?.items) {
      ticketCount += booking.items.reduce(
        (sum: number, item: { quantity: number }) => sum + item.quantity,
        0,
      );
    }
  }

  return {
    totalRevenue,
    ticketCount,
    bookingCount: uniqueBookingIds.size,
  };
}

/**
 * Calculate check-in rate for an event
 */
async function calculateCheckInRate(eventId: string) {
  const tickets = await getEventTickets(eventId);
  const checkInLogs = await getEventCheckInLogs(eventId);

  const totalTickets = tickets.length;
  if (totalTickets === 0) return 0;

  // Collect all ticket IDs that have been checked in
  const checkedInTicketIds = new Set<string>();
  for (const log of checkInLogs) {
    if (log.ticketId && log.result === "SUCCESS") {
      checkedInTicketIds.add(String(log.ticketId));
    }
  }

  // Count tickets that were checked in at least once
  const checkedInCount = tickets.filter(
    (ticket) => checkedInTicketIds.has(ticket.id),
  ).length;

  return (checkedInCount / totalTickets) * 100;
}

/**
 * Calculate remaining capacity for an event
 */
async function calculateRemainingCapacity(eventId: string) {
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: { capacity: true },
  });

  if (!event?.capacity) return 0;

  const ticketTypes = await getEventTicketTypes(eventId);
  const totalSold = ticketTypes.reduce(
    (sum: number, tt: { soldQuantity: number }) => sum + (tt.soldQuantity || 0),
    0,
  );

  return Math.max(0, (event.capacity || 0) - totalSold);
}

/**
 * Calculate daily sales breakdown
 */
async function calculateDailySales(eventId: string) {
  const bookings = await prisma.booking.findMany({
    where: {
      eventId,
      status: "CONFIRMED" as const,
    },
    include: {
      items: true,
      payments: {
        where: { status: "SUCCEEDED" as const },
        take: 1,
        orderBy: { createdAt: "desc" },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  // Group by date string
  const dailyMap = new Map<string, { tickets: number; revenue: number }>();

  for (const booking of bookings) {
    if (!booking.createdAt) continue;

    const dateKey = booking.createdAt.toISOString().split("T")[0];

    const ticketQuantity = booking.items.reduce(
      (sum: number, item: { quantity: number }) => sum + item.quantity,
      0,
    );

    const payment = booking.payments[0];
    const revenue = payment?.status === "SUCCEEDED" ? Number(payment.amount) : 0;

    const existing = dailyMap.get(dateKey) || { tickets: 0, revenue: 0 };
    dailyMap.set(dateKey, {
      tickets: existing.tickets + ticketQuantity,
      revenue: existing.revenue + revenue,
    });
  }

  // Sort by date and format for Recharts
  const dailyArray = Array.from(dailyMap.entries()).sort(
    (a, b) => a[0].localeCompare(b[0]),
  );

  return dailyArray.map(([date, data]) => ({
    date,
    tickets: data.tickets,
    revenue: Number(data.revenue.toFixed(2)),
  }));
}

/**
 * Calculate hourly sales breakdown (0-23 hours)
 */
async function calculateHourlySales(eventId: string) {
  const bookings = await prisma.booking.findMany({
    where: {
      eventId,
      status: "CONFIRMED" as const,
    },
    include: {
      items: true,
      payments: {
        where: { status: "SUCCEEDED" as const },
        take: 1,
      },
    },
    orderBy: { createdAt: "desc" },
  });

  // Group by hour of the day (0-23)
  const hourlyMap = new Map<number, { tickets: number; revenue: number }>();

  for (const booking of bookings) {
    if (!booking.createdAt) continue;

    const hour = booking.createdAt.getHours();
    const ticketQuantity = booking.items.reduce(
      (sum: number, item: { quantity: number }) => sum + item.quantity,
      0,
    );

    const payment = booking.payments[0];
    const revenue = payment?.status === "SUCCEEDED" ? Number(payment.amount) : 0;

    const existing = hourlyMap.get(hour) || { tickets: 0, revenue: 0 };
    hourlyMap.set(hour, {
      tickets: existing.tickets + ticketQuantity,
      revenue: (existing.revenue || 0) + revenue,
    });
  }

  // Format for Recharts - ensure all 24 hours are present
  const result: Array<{ hour: number; tickets: number; revenue: number }> = [];
  for (let h = 0; h < 24; h++) {
    const data = hourlyMap.get(h) || { tickets: 0, revenue: 0 };
    result.push({
      hour: h,
      tickets: data.tickets,
      revenue: Number((data.revenue || 0).toFixed(2)),
    });
  }

  return result;
}

export const analyticsService = {
  /**
   * Get event overview:
   * - Total revenue
   * - Tickets sold
   * - Remaining capacity
   * - Check-in rate
   */
  getEventOverview: async (eventId: string, authUser: IAuthUser) => {
    const event = await getEventOrganizer(eventId, authUser);

    // Calculate revenue
    const { totalRevenue, ticketCount } = await calculateEventRevenue(eventId);

    // Calculate remaining capacity
    const remainingCapacity = await calculateRemainingCapacity(eventId);

    // Calculate check-in rate
    const checkInRate = await calculateCheckInRate(eventId);

    return {
      totalRevenue,
      ticketsSold: ticketCount,
      remainingCapacity,
      checkInRate: Number(checkInRate.toFixed(2)),
      eventTitle: event.title,
    };
  },

  /**
   * Get event sales data:
   * - Daily and hourly ticket sales and revenue
   * - Chart-friendly time-series data for Recharts
   */
  getEventSales: async (eventId: string, authUser: IAuthUser) => {
    await getEventOrganizer(eventId, authUser);

    const [dailySales, hourlySales] = await Promise.all([
      calculateDailySales(eventId),
      calculateHourlySales(eventId),
    ]);

    return {
      daily: dailySales,
      hourly: hourlySales,
    };
  },

  /**
   * Get ticket breakdown by type:
   * - TicketType-wise tickets sold, revenue, and remaining quantity
   * - Support VIP, Premium, Regular, and any custom ticket types
   */
  getTicketBreakdown: async (eventId: string, authUser: IAuthUser) => {
    await getEventOrganizer(eventId, authUser);

    const ticketTypes = await getEventTicketTypes(eventId);

    const breakdown = ticketTypes.map((tt) => {
      // Calculate revenue: price * soldQuantity
      let revenue = 0;
      if (tt.price && tt.soldQuantity > 0) {
        const priceNum = Number(tt.price);
        if (!isNaN(priceNum)) {
          revenue = parseFloat((priceNum * tt.soldQuantity).toFixed(2));
        }
      }
      // Fallback if price conversion fails
      if (isNaN(Number(revenue))) {
        revenue = parseFloat(
          (Number(tt.price || 0) * tt.soldQuantity).toFixed(2),
        );
      }

      const remainingQuantity =
        tt.totalQuantity - (tt.soldQuantity || 0) - (tt.reservedQuantity || 0);

      return {
        ticketTypeId: tt.id,
        ticketTypeName: tt.name || "Unknown",
        ticketTypeDescription: tt.description || "",
        price: tt.price?.toString() || "0",
        ticketsSold: tt.soldQuantity || 0,
        revenue,
        remainingQuantity: Math.max(0, remainingQuantity),
        isActive: tt.status === "ACTIVE",
      };
    });

    // Calculate total
    const totalSold = breakdown.reduce(
      (sum: number, item: { ticketsSold: number }) => sum + item.ticketsSold,
      0,
    );
    const totalRevenue = breakdown.reduce(
      (sum: number, item: { revenue: number }) => sum + item.revenue,
      0,
    );

    return {
      ticketTypes: breakdown,
      summary: {
        totalTicketTypes: breakdown.length,
        totalSold,
        totalRevenue,
        averagePrice:
          totalSold > 0
            ? (totalRevenue / totalSold).toFixed(2)
            : "0.00",
      },
    };
  },

  /**
   * Get event attendees list:
   * - Attendee name, email, booking information, ticket type, ticket status, check-in info
   * - Support search, filters, pagination, and sorting
   */
  getEventAttendees: async (
    eventId: string,
    authUser: IAuthUser,
    query: {
      page?: number;
      limit?: number;
      search?: string;
      ticketTypeId?: string;
      ticketStatus?: string;
      checkInStatus?: string;
      sortBy?: "createdAt" | "name" | "email" | "ticketType";
      sortOrder?: "asc" | "desc";
    },
  ) => {
    await getEventOrganizer(eventId, authUser);

    const { limit = 20, search, ticketTypeId, ticketStatus } = query;
    const { page, skip, limit: pageLimit } = parsePagination({
      page: query.page ?? 1,
      limit,
    });
    const sortOrder = query.sortOrder === "asc" ? "asc" : "desc";
    const sortFields: Record<string, Prisma.TicketOrderByWithRelationInput> = {
      createdAt: { createdAt: sortOrder },
      name: { owner: { name: sortOrder } },
      email: { owner: { email: sortOrder } },
      ticketType: { ticketType: { name: sortOrder } },
    };

    // Build where conditions for tickets
    const where: Prisma.TicketWhereInput = { eventId };

    // Filter by ticket type
    if (ticketTypeId) {
      where.ticketTypeId = ticketTypeId;
    }

    // Filter by ticket status
    if (ticketStatus) {
      if (!Object.hasOwn(TicketStatus, ticketStatus)) {
        throw new AppError(400, "Invalid ticket status");
      }
      where.status = ticketStatus as TicketStatus;
    }

    // Search by name or email (via booking/attendee)
    if (search) {
      where.OR = [
        {
          booking: {
            attendee: {
              OR: [
                { name: { contains: search, mode: "insensitive" } },
                { email: { contains: search, mode: "insensitive" } },
              ],
            },
          },
        },
      ];
    }

    // Get tickets with attendee and booking info
    const [tickets, total] = await Promise.all([
      prisma.ticket.findMany({
        where,
        skip,
        take: pageLimit,
        include: {
          ticketType: {
            select: { name: true, price: true },
          },
          booking: {
            select: {
              id: true,
              status: true,
              createdAt: true,
              attendee: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                },
              },
            },
          },
        },
        orderBy: sortFields[query.sortBy ?? "createdAt"] ?? sortFields.createdAt,
      }),
      prisma.ticket.count({ where }),
    ]);

    // Transform to attendee data
    const attendees = tickets.map((ticket) => {
      const booking = ticket.booking;
      const attendee = booking?.attendee;

      return {
        ticketId: ticket.id,
        ticketNumber: ticket.ticketNumber,
        ticketType: ticket.ticketType?.name,
        ticketStatus: ticket.status,
        attendeeId: attendee?.id,
        attendeeName: attendee?.name,
        attendeeEmail: attendee?.email,
        bookingId: booking?.id,
        bookingStatus: booking?.status,
        bookingCreatedAt: booking?.createdAt,
        price: ticket.ticketType?.price?.toString() || "0",
        eventId,
      };
    });

    return {
      data: attendees,
      pagination: {
        page,
        limit: pageLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageLimit)),
      },
    };
  },
};