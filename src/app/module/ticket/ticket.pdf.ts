import httpStatus from "http-status";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import config from "../../config";
import { AppError } from "../../errors/AppError";
import type { ITicketPdfData, ITicketPdfEvent } from "./ticket.interface";
import { ticketUtils } from "./ticket.utils";

const formatDateTime = (date: Date, timezone: string): string => {
	try {
		return new Intl.DateTimeFormat("en-US", {
			dateStyle: "medium",
			timeStyle: "short",
			timeZone: timezone || "UTC",
		}).format(date);
	} catch {
		return new Intl.DateTimeFormat("en-US", {
			dateStyle: "medium",
			timeStyle: "short",
			timeZone: "UTC",
		}).format(date);
	}
};

export const formatEventDateRange = (
	startAt: Date,
	endAt: Date,
	timezone: string,
): string => {
	const tz = timezone || "UTC";
	return `${formatDateTime(startAt, tz)} - ${formatDateTime(endAt, tz)} (${tz})`;
};

export const formatEventVenue = (event: ITicketPdfEvent): string => {
	if (event.format === "ONLINE") {
		return event.onlineUrl ? `Online (${event.onlineUrl})` : "Online Event";
	}

	const physicalParts = [
		event.venueName,
		event.address,
		event.city,
		event.country,
	]
		.map((part) => part?.trim())
		.filter(Boolean);

	const physicalLocation =
		physicalParts.length > 0 ? physicalParts.join(", ") : "Venue TBA";

	if (event.format === "HYBRID" && event.onlineUrl) {
		return `${physicalLocation} | Online: ${event.onlineUrl}`;
	}

	return physicalLocation;
};

const drawField = (
	doc: PDFKit.PDFDocument,
	label: string,
	value: string,
	x: number,
	y: number,
	width: number,
	maxHeight = 42,
): number => {
	doc
		.font("Helvetica-Bold")
		.fontSize(8.5)
		.fillColor("#71717a")
		.text(label.toUpperCase(), x, y, { width, lineBreak: false });

	const valueY = doc.y + 2;
	doc
		.font("Helvetica")
		.fontSize(10.5)
		.fillColor("#18181b")
		.text(value, x, valueY, {
			width,
			height: maxHeight,
			ellipsis: true,
		});

	return Math.min(doc.y + 10, valueY + maxHeight + 8);
};

export const generateTicketsPdfBuffer = async (
	tickets: ITicketPdfData[],
): Promise<Buffer> => {
	if (!tickets.length) {
		throw new AppError(
			httpStatus.BAD_REQUEST,
			"No tickets provided for PDF generation",
		);
	}

	const qrBuffers = await Promise.all(
		tickets.map(async (ticket) => {
			const { token } = ticketUtils.generateQrToken(ticket.id, ticket.eventId);
			return QRCode.toBuffer(token, {
				type: "png",
				width: 240,
				margin: 1,
				errorCorrectionLevel: "M",
			});
		}),
	);

	return new Promise<Buffer>((resolve, reject) => {
		const doc = new PDFDocument({
			size: "A4",
			margin: 48,
			autoFirstPage: false,
			info: {
				Title:
					tickets.length === 1
						? `Ticket ${tickets[0].ticketNumber}`
						: `Event Tickets (${tickets[0].booking.bookingNumber})`,
				Author: config.app_name,
			},
		});

		const chunks: Buffer[] = [];
		doc.on("data", (chunk: Buffer) => chunks.push(chunk));
		doc.on("end", () => resolve(Buffer.concat(chunks)));
		doc.on("error", reject);

		const pageWidth = 595.28;
		const margin = 48;
		const contentWidth = pageWidth - margin * 2;

		tickets.forEach((ticket, index) => {
			doc.addPage();

			// Outer card border
			doc
				.roundedRect(margin, 44, contentWidth, 720, 12)
				.lineWidth(1)
				.strokeColor("#e4e4e7")
				.stroke();

			// Header banner
			doc
				.save()
				.roundedRect(margin, 44, contentWidth, 88, 12)
				.clip()
				.rect(margin, 44, contentWidth, 88)
				.fill("#18181b")
				.restore();

			doc
				.font("Helvetica-Bold")
				.fontSize(18)
				.fillColor("#fafafa")
				.text(config.app_name.toUpperCase(), margin + 24, 66, {
					width: contentWidth - 160,
				});

			doc
				.font("Helvetica")
				.fontSize(10)
				.fillColor("#a1a1aa")
				.text("OFFICIAL EVENT E-TICKET", margin + 24, 92);

			// Status badge
			const statusColor =
				ticket.status === "VALID"
					? "#16a34a"
					: ticket.status === "USED"
						? "#2563eb"
						: "#dc2626";
			doc
				.roundedRect(pageWidth - margin - 116, 70, 92, 26, 6)
				.fill(statusColor);
			doc
				.font("Helvetica-Bold")
				.fontSize(10)
				.fillColor("#ffffff")
				.text(ticket.status, pageWidth - margin - 116, 78, {
					width: 92,
					align: "center",
				});

			// Event Title (bounded to 2 lines to preserve layout)
			let cursorY = 150;
			doc
				.font("Helvetica-Bold")
				.fontSize(19)
				.fillColor("#18181b")
				.text(ticket.event.title, margin + 24, cursorY, {
					width: contentWidth - 48,
					height: 48,
					ellipsis: true,
				});

			cursorY = Math.min(doc.y + 6, 204);
			doc
				.font("Helvetica")
				.fontSize(10)
				.fillColor("#71717a")
				.text(
					`Booking Reference: ${ticket.booking.bookingNumber}`,
					margin + 24,
					cursorY,
					{ width: contentWidth - 48, lineBreak: false },
				);

			cursorY = doc.y + 14;
			doc
				.moveTo(margin + 24, cursorY)
				.lineTo(pageWidth - margin - 24, cursorY)
				.lineWidth(1)
				.strokeColor("#e4e4e7")
				.stroke();

			cursorY += 16;

			// Two-column ticket details
			const colGap = 24;
			const colWidth = (contentWidth - 48 - colGap) / 2;
			const leftX = margin + 24;
			const rightX = leftX + colWidth + colGap;

			const dateRange = formatEventDateRange(
				ticket.event.startAt,
				ticket.event.endAt,
				ticket.event.timezone,
			);
			const venue = formatEventVenue(ticket.event);
			const priceText = `${ticket.booking.currency} ${ticket.ticketType.price.toString()}`;

			let leftY = cursorY;
			leftY = drawField(
				doc,
				"Date & Time",
				dateRange,
				leftX,
				leftY,
				colWidth,
				36,
			);
			leftY = drawField(doc, "Venue", venue, leftX, leftY, colWidth, 64);
			leftY = drawField(
				doc,
				"Ticket Tier",
				`${ticket.ticketType.name} (${priceText})`,
				leftX,
				leftY,
				colWidth,
				36,
			);

			let rightY = cursorY;
			rightY = drawField(
				doc,
				"Attendee Name",
				ticket.owner.name,
				rightX,
				rightY,
				colWidth,
				28,
			);
			rightY = drawField(
				doc,
				"Attendee Email",
				ticket.owner.email,
				rightX,
				rightY,
				colWidth,
				28,
			);
			rightY = drawField(
				doc,
				"Ticket Code",
				ticket.ticketNumber,
				rightX,
				rightY,
				colWidth,
				24,
			);
			rightY = drawField(
				doc,
				"Issued At",
				formatDateTime(ticket.issuedAt, ticket.event.timezone),
				rightX,
				rightY,
				colWidth,
				28,
			);

			// Perforation / dashed divider above QR code (clamped to prevent footer overlap)
			const dividerY = Math.min(Math.max(leftY, rightY, 430) + 10, 475);
			doc
				.save()
				.dash(5, { space: 5 })
				.moveTo(margin + 24, dividerY)
				.lineTo(pageWidth - margin - 24, dividerY)
				.lineWidth(1)
				.strokeColor("#a1a1aa")
				.stroke()
				.restore();

			// QR Code section
			const qrSize = 160;
			const qrX = (pageWidth - qrSize) / 2;
			const qrY = dividerY + 24;

			doc
				.roundedRect(qrX - 10, qrY - 10, qrSize + 20, qrSize + 20, 8)
				.lineWidth(1)
				.strokeColor("#e4e4e7")
				.stroke();

			doc.image(qrBuffers[index], qrX, qrY, {
				width: qrSize,
				height: qrSize,
			});

			doc
				.font("Helvetica-Bold")
				.fontSize(11)
				.fillColor("#18181b")
				.text(ticket.ticketNumber, margin + 24, qrY + qrSize + 20, {
					width: contentWidth - 48,
					align: "center",
				});

			doc
				.font("Helvetica")
				.fontSize(9.5)
				.fillColor("#71717a")
				.text(
					"Present this QR code at the event entrance for verification.",
					margin + 24,
					doc.y + 6,
					{
						width: contentWidth - 48,
						align: "center",
					},
				);

			// Footer inside card
			doc
				.font("Helvetica")
				.fontSize(8.5)
				.fillColor("#a1a1aa")
				.text(
					`${config.app_name} • Non-transferable entry pass • Valid for one-time check-in`,
					margin + 24,
					736,
					{
						width: contentWidth - 48,
						align: "center",
					},
				);
		});

		doc.end();
	});
};
