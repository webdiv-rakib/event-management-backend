import { createHash } from "node:crypto";
import { ticketUtils } from "../ticket/ticket.utils";
import httpStatus from "http-status";
import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { getIO } from "../../lib/socket";
import { IVerifyCheckIn } from "./checkin.interface";

const verifyAndCheckInTicket = async ({
  qrToken,
  eventId,
  checkedInById,
  assignmentId,
}: IVerifyCheckIn) => {
  // 1. Generate scanned QR hash
  const scannedCodeHash = createHash("sha256").update(qrToken).digest("hex");

  // Helper: Save scan history
  const createScanLog = async (
    tx: Prisma.TransactionClient,
    result: any,
    ticketId: string | null = null,
    note?: string,
  ) => {
    return tx.checkInLog.create({
      data: {
        eventId,
        ticketId,
        checkedInById,
        assignmentId,
        scannedCodeHash,
        result,
        note,
      },
    });
  };

  // 2. Verify QR signature
  const payload = ticketUtils.verifyQrToken(qrToken);

  if (!payload) {
    await prisma.checkInLog.create({
      data: {
        eventId,
        checkedInById,
        assignmentId,
        scannedCodeHash,
        result: "INVALID",
        note: "Invalid or tampered QR token",
      },
    });

    return {
      status: "INVALID",
      message: "Invalid or fake QR code",
    };
  }

  // 3. Find ticket using token hash
  const ticket = await prisma.ticket.findUnique({
    where: {
      qrTokenHash: scannedCodeHash,
    },
  });

  if (!ticket || ticket.id !== payload.ticketId) {
    await prisma.checkInLog.create({
      data: {
        eventId,
        checkedInById,
        assignmentId,
        scannedCodeHash,
        result: "INVALID",
        note: "Ticket not found",
      },
    });

    return {
      status: "INVALID",
      message: "Ticket not found",
    };
  }

  // 4. Check event mismatch
  if (ticket.eventId !== eventId || payload.eventId !== eventId) {
    await prisma.checkInLog.create({
      data: {
        eventId,
        ticketId: ticket.id,
        checkedInById,
        assignmentId,
        scannedCodeHash,
        result: "WRONG_EVENT",
        note: "Ticket belongs to another event",
      },
    });

    return {
      status: "WRONG_EVENT",
      message: "This ticket belongs to another event",
    };
  }

  // 5. Check cancelled ticket
  if (ticket.status === "CANCELLED") {
    await prisma.checkInLog.create({
      data: {
        eventId,
        ticketId: ticket.id,
        checkedInById,
        assignmentId,
        scannedCodeHash,
        result: "CANCELLED",
        note: "Ticket has been cancelled",
      },
    });

    return {
      status: "CANCELLED",
      message: "This ticket has been cancelled",
    };
  }

  // 6. Atomic check-in + log
  return prisma.$transaction(async (tx) => {
    const updateResult = await tx.ticket.updateMany({
      where: {
        id: ticket.id,
        eventId,
        status: "VALID",
      },
      data: {
        status: "VALID",
        usedAt: new Date(),
      },
    });

    // 7. First successful scan
    if (updateResult.count === 1) {
      const updatedTicket = await tx.ticket.findUnique({
        where: { id: ticket.id },
      });

      // Emit check-in update after successful check-in
      await emitCheckInUpdate(tx, eventId, ticket.id);

      await createScanLog(
        tx,
        "VALID",
        ticket.id,
        "Ticket successfully checked in",
      );

      return {
        status: "VALID",
        message: "Check-in successful. Entry allowed.",
        checkedInAt: updatedTicket?.usedAt,
        ticketNumber: ticket.ticketNumber,
      };
    }

    // 8. Another gate already scanned this ticket
    const latestTicket = await tx.ticket.findUnique({
      where: { id: ticket.id },
    });

    if (latestTicket?.status === "VALID") {
      await createScanLog(
        tx,
        "ALREADY_USED",
        ticket.id,
        "Ticket has already been checked in",
      );

      return {
        status: "ALREADY_USED",
        message: "This ticket has already been used",
        checkedInAt: latestTicket.usedAt,
        ticketNumber: ticket.ticketNumber,
      };
    }

    if (latestTicket?.status === "CANCELLED") {
      await createScanLog(
        tx,
        "CANCELLED",
        ticket.id,
        "Ticket has been cancelled",
      );

      return {
        status: "CANCELLED",
        message: "This ticket has been cancelled",
      };
    }

    await createScanLog(
      tx,
      "INVALID",
      ticket.id,
      "Ticket is not valid for check-in",
    );

    return {
      status: "INVALID",
      message: "Ticket cannot be checked in",
    };
  });
};

const emitCheckInUpdate = async (
    tx: Prisma.TransactionClient,
    eventId: string,
    ticketId: string,
) => {
    const io = getIO();

    const room = `event:${eventId}`;

    io.to(room).emit("checkin:update", {
        eventId,
        ticketId,
        status: "CHECKED_IN",
        checkedInAt: new Date().toISOString(),
    });
};

export const checkinService = {
  verifyAndCheckInTicket,
};
