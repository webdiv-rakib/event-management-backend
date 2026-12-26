import { randomUUID } from "node:crypto";
import httpStatus from "http-status";
import { AppError } from "../../errors/AppError";
import { prisma } from "../../lib/prisma";
import { sendEmail } from "../../utils/sendEmail";
import type { ITicketPdfResult } from "./ticket.interface";
import {
	formatEventDateRange,
	formatEventVenue,
	generateTicketsPdfBuffer,
} from "./ticket.pdf";
import { ticketUtils } from "./ticket.utils";

const ticketPdfInclude = {
	event: true,
	ticketType: true,
	booking: {
		select: {
			bookingNumber: true,
			currency: true,
		},
	},
	owner: {
		select: {
			id: true,
			name: true,
			email: true,
		},
	},
} as const;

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
				throw new Error(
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

const getMyTicketsPdf = async (
	userId: string,
	ticketId: string,
): Promise<ITicketPdfResult> => {
	const ticket = await prisma.ticket.findUnique({
		where: {
			id: ticketId,
		},
		include: ticketPdfInclude,
	});

	if (!ticket) {
		throw new AppError(httpStatus.NOT_FOUND, "Ticket not found");
	}

	if (ticket.ownerId !== userId) {
		throw new AppError(
			httpStatus.FORBIDDEN,
			"You are not allowed to download this ticket",
		);
	}

	if (ticket.status === "CANCELLED" || ticket.status === "REFUNDED") {
		throw new AppError(
			httpStatus.BAD_REQUEST,
			`Cannot download PDF for a ${ticket.status.toLowerCase()} ticket`,
		);
	}

	const buffer = await generateTicketsPdfBuffer([ticket]);

	return {
		buffer,
		fileName: `ticket-${ticket.ticketNumber}.pdf`,
	};
};

const sendBookingTicketsEmail = async (bookingId: string): Promise<void> => {
	try {
		const booking = await prisma.booking.findUnique({
			where: { id: bookingId },
			include: {
				attendee: {
					select: {
						id: true,
						name: true,
						email: true,
					},
				},
				event: true,
				tickets: {
					include: ticketPdfInclude,
					orderBy: {
						createdAt: "asc",
					},
				},
			},
		});

		if (
			booking?.status !== "CONFIRMED" ||
			!booking.tickets.length ||
			!booking.attendee.email
		) {
			return;
		}

		const pdfBuffer = await generateTicketsPdfBuffer(booking.tickets);
		const eventDateTime = formatEventDateRange(
			booking.event.startAt,
			booking.event.endAt,
			booking.event.timezone,
		);
		const eventVenue = formatEventVenue(booking.event);

		await sendEmail({
			to: booking.attendee.email,
			subject: `Your Tickets for ${booking.event.title} (${booking.bookingNumber})`,
			templateName: "ticket-confirmation",
			templateData: {
				attendeeName: booking.attendee.name,
				bookingNumber: booking.bookingNumber,
				eventTitle: booking.event.title,
				eventDateTime,
				eventVenue,
				totalPaid: `${booking.currency} ${booking.totalAmount.toString()}`,
				tickets: booking.tickets.map((ticket) => ({
					ticketNumber: ticket.ticketNumber,
					ticketTypeName: ticket.ticketType.name,
				})),
			},
			attachments: [
				{
					filename: `tickets-${booking.bookingNumber}.pdf`,
					content: pdfBuffer,
					contentType: "application/pdf",
				},
			],
			silent: true,
		});
	} catch (error) {
		console.error(
			`Failed to prepare or send ticket email for booking ${bookingId}:`,
			error,
		);
	}
};

export const ticketService = {
	generateTickets,
	getMyAllTickets,
	getMySingleTicket,
	getMyTicketsPdf,
	sendBookingTicketsEmail,
};
