import { randomUUID } from "node:crypto";
import { prisma } from "../../lib/prisma";
import { ticketUtils } from "./ticket.utils";
import { AppError } from "../../errors/AppError";
import httpStatus from "http-status";

const generateTickets = async (bookingId: string) => {
  return prisma.$transaction(
    async (tx) => {
      // 1. Find booking
      const booking = await tx.booking.findUnique({
        where: { id: bookingId },
        include: {
          items: true,
          payments: true,
          tickets: true,
        },
      });

      if (!booking) {
        throw new AppError(httpStatus.NOT_FOUND, "Booking not found");
      }

      // 2. Check booking status
      if (booking.status !== "CONFIRMED") {
        throw new AppError(httpStatus.OK, "Booking is not confirmed");
      }

      const successfulPayment = booking.payments.some(
        (payment) => payment.status === "SUCCEEDED",
      );

      if (!successfulPayment) {
        throw new AppError(httpStatus.CONFLICT, "Payment is not successful");
      }

      // 4. Calculate total seats
      const totalSeats = booking.items.reduce(
        (total, item) => total + item.quantity,
        0,
      );

      // 5. Idempotency check
      if (booking.tickets.length === totalSeats) {
        return booking.tickets;
      }

      if (booking.tickets.length > 0) {
        throw new AppError(
          httpStatus.INTERNAL_SERVER_ERROR,
          "Incomplete ticket generation detected. Manual review required.",
        );
      }

      // 6. Generate tickets
      const ticketsToCreate = [];

      for (const item of booking.items) {
        for (let i = 0; i < item.quantity; i++) {
          const ticketId = randomUUID();
          const ticketNumber = ticketUtils.generateTicketNumber();

          const { tokenHash } = ticketUtils.generateQrToken(
            ticketId,
            booking.eventId,
          );

          ticketsToCreate.push({
            id: ticketId,
            bookingId: booking.id,
            eventId: booking.eventId,
            ticketTypeId: item.ticketTypeId,
            ownerId: booking.attendeeId,
            ticketNumber,
            qrTokenHash: tokenHash,
          });
        }
      }

      // 7. Save tickets using transaction
      await tx.ticket.createMany({
        data: ticketsToCreate,
      });

      return tx.ticket.findMany({
        where: { bookingId },
        include: {
          event: true,
          ticketType: true,
        },
      });
    },
    {
      isolationLevel: "Serializable",
    },
  );
};

const getMyAllTickets = async (userId: string) => {
  const tickets = await prisma.ticket.findMany({
    where: {
      ownerId: userId,
    },
    include: {
      event: true,
      ticketType: true,
    },
    orderBy: {
      issuedAt: "desc",
    },
  });

  return tickets.map((ticket) => {
    const { token } = ticketUtils.generateQrToken(ticket.id, ticket.eventId);

    return {
      ...ticket,
      qrToken: token,
      qrTokenHash: undefined,
    };
  });
};

const getMySingleTicket = async (userId: string, ticketId: string) => {
  const ticket = await prisma.ticket.findFirst({
    where: {
      id: ticketId,
      ownerId: userId,
    },
    include: {
      event: true,
      ticketType: true,
      owner: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
  });

  if (!ticket) {
    throw new AppError(httpStatus.NOT_FOUND, "Ticket not found");
  }

  const { token } = ticketUtils.generateQrToken(ticket.id, ticket.eventId);

  return {
    ...ticket,
    qrToken: token,
    qrTokenHash: undefined,
  };
};

export const ticketService = {
  generateTickets,
  getMyAllTickets,
  getMySingleTicket,
};
