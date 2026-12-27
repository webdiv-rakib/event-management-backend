import { createHash } from "node:crypto";
import { ticketUtils } from "../ticket/ticket.utils";
import httpStatus from "http-status";
import type { Prisma } from "../../../generated/prisma/client";
import { type CheckInResult, Role } from "../../../generated/prisma/enums";
import { AppError } from "../../errors/AppError";
import { prisma } from "../../lib/prisma";
import { emitToEvent } from "../../lib/socket";
import type { IVerifyCheckIn } from "./checkin.interface";

// Only admins, the event's organizer or its active staff can scan tickets.
const authorizeScanner = async (
	eventId: string,
	userId: string,
	role: Role,
): Promise<string | undefined> => {
	const event = await prisma.event.findUnique({
		where: { id: eventId },
		select: { organizerId: true },
	});

	if (!event) {
		throw new AppError(httpStatus.NOT_FOUND, "Event not found");
	}

	if (
		role === Role.ADMIN ||
		role === Role.SUPER_ADMIN ||
		event.organizerId === userId
	) {
		return undefined;
	}

	const assignment = await prisma.eventStaffAssignment.findFirst({
		where: { eventId, staffId: userId, status: "ACTIVE" },
		select: { id: true },
	});

	if (!assignment) {
		throw new AppError(
			httpStatus.FORBIDDEN,
			"You are not assigned to check in tickets for this event",
		);
	}

	return assignment.id;
};

const verifyAndCheckInTicket = async ({
	qrToken,
	eventId,
	checkedInById,
	assignmentId,
}: IVerifyCheckIn) => {
	// 1. Trim input and generate scanned code hash
	const rawCode = qrToken.trim();
	const scannedCodeHash = createHash("sha256").update(rawCode).digest("hex");

	// Helper: Save scan history
	const createScanLog = async (
		tx: Prisma.TransactionClient,
		result: CheckInResult,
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

	// 2. Verify signed QR token first; fall back to manual Ticket ID (ticketNumber)
	const payload = ticketUtils.verifyQrToken(rawCode);

	let ticket: Awaited<ReturnType<typeof prisma.ticket.findUnique>> = null;

	if (payload) {
		// 3a. Signed QR token lookup using token hash
		const matchedTicket = await prisma.ticket.findUnique({
			where: {
				qrTokenHash: scannedCodeHash,
			},
		});

		if (!matchedTicket || matchedTicket.id !== payload.ticketId) {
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

		ticket = matchedTicket;
	} else {
		// 3b. Manual Ticket ID (e.g. TKT-2026-XXXXXXXX) fallback lookup
		const manualTicket = await prisma.ticket.findUnique({
			where: {
				ticketNumber: rawCode.toUpperCase(),
			},
		});

		if (!manualTicket) {
			await prisma.checkInLog.create({
				data: {
					eventId,
					checkedInById,
					assignmentId,
					scannedCodeHash,
					result: "INVALID",
					note: "Invalid QR token or ticket number",
				},
			});

			return {
				status: "INVALID",
				message: "Invalid or fake QR code",
			};
		}

		ticket = manualTicket;
	}

	// 4. Check event mismatch
	if (ticket.eventId !== eventId || (payload && payload.eventId !== eventId)) {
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

	// 5. Check cancelled / refunded ticket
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

	if (ticket.status === "REFUNDED") {
		await prisma.checkInLog.create({
			data: {
				eventId,
				ticketId: ticket.id,
				checkedInById,
				assignmentId,
				scannedCodeHash,
				result: "REFUNDED",
				note: "Ticket has been refunded",
			},
		});

		return {
			status: "REFUNDED",
			message: "This ticket has been refunded",
		};
	}

	// 6. Atomic check-in + log
	const result = await prisma.$transaction(async (tx) => {
		const updateResult = await tx.ticket.updateMany({
			where: {
				id: ticket.id,
				eventId,
				status: "VALID",
				// No entry while a refund is pending or after it is paid.
				booking: { status: { in: ["CONFIRMED", "PARTIALLY_REFUNDED"] } },
			},
			data: {
				status: "USED",
				usedAt: new Date(),
			},
		});

		// 7. First successful scan
		if (updateResult.count === 1) {
			const updatedTicket = await tx.ticket.findUnique({
				where: { id: ticket.id },
			});

			await createScanLog(
				tx,
				"SUCCESS",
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

		if (latestTicket?.status === "USED") {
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

		if (latestTicket?.status === "REFUNDED") {
			await createScanLog(
				tx,
				"REFUNDED",
				ticket.id,
				"Ticket has been refunded",
			);

			return {
				status: "REFUNDED",
				message: "This ticket has been refunded",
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
			message:
				latestTicket?.status === "VALID"
					? "This booking has a refund request, so the ticket cannot be used"
					: "Ticket cannot be checked in",
		};
	});

	if (result.status === "VALID") {
		emitToEvent(eventId, "checkin:update", {
			eventId,
			ticketId: ticket.id,
			status: "CHECKED_IN",
			checkedInAt: result.checkedInAt,
		});
	}

	return result;
};

export const checkinService = {
	authorizeScanner,
	verifyAndCheckInTicket,
};
