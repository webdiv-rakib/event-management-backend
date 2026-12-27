import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { AddressInfo } from "node:net";
import { afterEach, describe, it, mock } from "node:test";

// Ensure required env vars exist when running without a .env file
process.env.DATABASE_URL ??=
	"postgresql://postgres:postgres@localhost:5432/test_db?schema=public";
process.env.JWT_ACCESS_SECRET ??= "test-access-secret-1234567890123456";
process.env.JWT_REFRESH_SECRET ??= "test-refresh-secret-1234567890123456";
process.env.QR_TOKEN_SECRET ??= "test-qr-secret-1234567890123456";
process.env.SMTP_USER ??= "test@example.com";
process.env.SMTP_PASSWORD ??= "test-smtp-password";
process.env.STORE_ID ??= "test-store-id";
process.env.STORE_PASSWORD ??= "test-store-password";

const { Prisma } = await import("../src/generated/prisma/client");
const configModule = await import("../src/app/config");
const config = configModule.default;
if (!config.qr_token_secret)
	config.qr_token_secret = "test-qr-secret-1234567890";
if (!config.smtp_user) config.smtp_user = "test@example.com";
if (!config.smtp_password) config.smtp_password = "test-smtp-password";
if (!config.sslcommerz_store_id) config.sslcommerz_store_id = "test-store-id";
if (!config.sslcommerz_store_password) {
	config.sslcommerz_store_password = "test-store-password";
}

const { default: app } = await import("../src/app");
const { AppError } = await import("../src/app/errors/AppError");
const { prisma } = await import("../src/app/lib/prisma");
const nodemailerLib = await import("../src/app/lib/nodemailer");
const { checkinService } = await import(
	"../src/app/module/checkin/checkin.service"
);
const { PaymentService } = await import(
	"../src/app/module/payment/payment.service"
);
const { formatEventDateRange, formatEventVenue, generateTicketsPdfBuffer } =
	await import("../src/app/module/ticket/ticket.pdf");
const { ticketService } = await import(
	"../src/app/module/ticket/ticket.service"
);
const { ticketUtils } = await import("../src/app/module/ticket/ticket.utils");
const { jwtUtils } = await import("../src/app/utils/jwt");

const sampleTicket = {
	id: "11111111-1111-4111-8111-111111111111",
	eventId: "22222222-2222-4222-8222-222222222222",
	ownerId: "33333333-3333-4333-8333-333333333333",
	ticketNumber: "TKT-2026-ABCD1234",
	status: "VALID" as const,
	issuedAt: new Date("2026-12-26T10:00:00.000Z"),
	event: {
		id: "22222222-2222-4222-8222-222222222222",
		title: "Dhaka Tech Summit 2026",
		format: "IN_PERSON" as const,
		venueName: "BICC Hall of Fame",
		address: "Agargaon",
		city: "Dhaka",
		country: "Bangladesh",
		onlineUrl: null,
		startAt: new Date("2026-12-30T04:00:00.000Z"),
		endAt: new Date("2026-12-30T11:00:00.000Z"),
		timezone: "Asia/Dhaka",
	},
	ticketType: {
		name: "VIP Pass",
		price: { toString: () => "1500.00" },
	},
	booking: {
		bookingNumber: "ES-1700000000-1234ABCD",
		currency: "BDT",
	},
	owner: {
		id: "33333333-3333-4333-8333-333333333333",
		name: "Amina Rahman",
		email: "amina@example.com",
	},
};

const originalDescriptors = {
	ticket: Object.getOwnPropertyDescriptor(prisma, "ticket"),
	booking: Object.getOwnPropertyDescriptor(prisma, "booking"),
	user: Object.getOwnPropertyDescriptor(prisma, "user"),
	payment: Object.getOwnPropertyDescriptor(prisma, "payment"),
	paymentWebhook: Object.getOwnPropertyDescriptor(prisma, "paymentWebhook"),
	ticketType: Object.getOwnPropertyDescriptor(prisma, "ticketType"),
	$transaction: Object.getOwnPropertyDescriptor(prisma, "$transaction"),
	fetch: globalThis.fetch,
};

const signSslCommerzPayload = (fields: Record<string, string>) => {
	const keys = Object.keys(fields);
	const values: Record<string, string> = {
		...fields,
		store_passwd: createHash("md5")
			.update(config.sslcommerz_store_password)
			.digest("hex"),
	};
	const serialized = Object.keys(values)
		.sort()
		.map((key) => `${key}=${values[key]}`)
		.join("&");
	const verifySign = createHash("md5").update(serialized).digest("hex");

	return {
		...fields,
		verify_key: keys.join(","),
		verify_sign: verifySign,
	};
};

describe("BE-19: Ticket PDF, Email, Ownership & Payment Recovery", () => {
	afterEach(() => {
		mock.restoreAll();
		globalThis.fetch = originalDescriptors.fetch;
		for (const key of [
			"ticket",
			"booking",
			"user",
			"payment",
			"paymentWebhook",
			"ticketType",
			"$transaction",
		] as const) {
			const desc = originalDescriptors[key];
			if (desc) {
				Object.defineProperty(prisma, key, desc);
			}
		}
	});

	it("generates a valid single-page PDF buffer with embedded QR code", async () => {
		const buffer = await generateTicketsPdfBuffer([sampleTicket]);

		assert.ok(Buffer.isBuffer(buffer));
		assert.ok(buffer.length > 1000);
		assert.equal(buffer.subarray(0, 5).toString("ascii"), "%PDF-");
	});

	it("prevents layout overflow onto extra pages when title and venue are very long", async () => {
		const longTicket = {
			...sampleTicket,
			event: {
				...sampleTicket.event,
				format: "HYBRID" as const,
				title:
					"International Cloud Native, Distributed Systems, AI Engineering and Cybersecurity Mega Conference 2026 — Extended Edition With Very Long Title",
				venueName:
					"Bangabandhu International Conference Center (BICC) Main Convention Auditorium & Grand Exhibition Hall",
				address:
					"Plot 12, Sher-e-Bangla Nagar Administrative Area, Agargaon Commercial District, Ward 28",
				onlineUrl:
					"https://stream.example.com/events/2026/international-cloud-native-summit/live-room-alpha-12345",
			},
		};

		const buffer = await generateTicketsPdfBuffer([longTicket]);
		const pdfString = buffer.toString("latin1");
		const pageMatches = pdfString.match(/\/Type \/Page\b/g) ?? [];

		assert.equal(buffer.subarray(0, 5).toString("ascii"), "%PDF-");
		assert.equal(pageMatches.length, 1);
	});

	it("generates a multi-page PDF buffer for multiple tickets in one booking", async () => {
		const secondTicket = {
			...sampleTicket,
			id: "44444444-4444-4444-8444-444444444444",
			ticketNumber: "TKT-2026-EFGH5678",
		};

		const buffer = await generateTicketsPdfBuffer([sampleTicket, secondTicket]);
		const pdfString = buffer.toString("latin1");
		const pageMatches = pdfString.match(/\/Type \/Page\b/g) ?? [];

		assert.equal(buffer.subarray(0, 5).toString("ascii"), "%PDF-");
		assert.equal(pageMatches.length, 2);
	});

	it("rejects empty ticket list for PDF generation", async () => {
		await assert.rejects(
			() => generateTicketsPdfBuffer([]),
			(err: unknown) => err instanceof AppError && err.statusCode === 400,
		);
	});

	it("formats IN_PERSON, ONLINE, HYBRID venues and handles invalid timezones safely", () => {
		assert.equal(
			formatEventVenue(sampleTicket.event),
			"BICC Hall of Fame, Agargaon, Dhaka, Bangladesh",
		);
		assert.equal(
			formatEventVenue({
				...sampleTicket.event,
				format: "ONLINE",
				onlineUrl: "https://meet.example.com/tech",
			}),
			"Online (https://meet.example.com/tech)",
		);
		assert.equal(
			formatEventVenue({
				...sampleTicket.event,
				format: "HYBRID",
				onlineUrl: "https://meet.example.com/hybrid",
			}),
			"BICC Hall of Fame, Agargaon, Dhaka, Bangladesh | Online: https://meet.example.com/hybrid",
		);
		assert.ok(
			formatEventDateRange(
				sampleTicket.event.startAt,
				sampleTicket.event.endAt,
				"Asia/Dhaka",
			).includes("Asia/Dhaka"),
		);
		assert.doesNotThrow(() =>
			formatEventDateRange(
				sampleTicket.event.startAt,
				sampleTicket.event.endAt,
				"Invalid/Timezone_Name",
			),
		);
	});

	it("generates QR tokens compatible with BE-16 check-in verification", async () => {
		const { token, tokenHash } = ticketUtils.generateQrToken(
			sampleTicket.id,
			sampleTicket.eventId,
		);

		assert.deepEqual(ticketUtils.verifyQrToken(token), {
			ticketId: sampleTicket.id,
			eventId: sampleTicket.eventId,
			version: 1,
		});

		Object.defineProperty(prisma, "ticket", {
			configurable: true,
			value: {
				findUnique: async (args: { where: { qrTokenHash?: string } }) =>
					args.where.qrTokenHash === tokenHash
						? {
								id: sampleTicket.id,
								eventId: sampleTicket.eventId,
								status: "VALID",
								ticketNumber: sampleTicket.ticketNumber,
							}
						: null,
			},
		});

		const checkedInAt = new Date();
		Object.defineProperty(prisma, "$transaction", {
			configurable: true,
			value: async (fn: (tx: unknown) => Promise<unknown>) =>
				fn({
					ticket: {
						updateMany: async () => ({ count: 1 }),
						findUnique: async () => ({
							id: sampleTicket.id,
							usedAt: checkedInAt,
						}),
					},
					checkInLog: {
						create: async () => ({ id: "log-1" }),
					},
				}),
		});

		const checkInResult = await checkinService.verifyAndCheckInTicket({
			qrToken: token,
			eventId: sampleTicket.eventId,
			checkedInById: "77777777-7777-4777-8777-777777777777",
			assignmentId: "88888888-8888-4888-8888-888888888888",
		});

		assert.equal(checkInResult.status, "VALID");
		assert.equal(checkInResult.ticketNumber, sampleTicket.ticketNumber);
	});

	it("enforces ownership and blocks CANCELLED/REFUNDED tickets in getMyTicketsPdf", async () => {
		let mockFindUnique = async () => sampleTicket as unknown;
		Object.defineProperty(prisma, "ticket", {
			configurable: true,
			value: {
				findUnique: (...args: unknown[]) =>
					(mockFindUnique as (...a: unknown[]) => Promise<unknown>)(...args),
			},
		});

		// Owner succeeds for VALID ticket
		const result = await ticketService.getMyTicketsPdf(
			sampleTicket.owner.id,
			sampleTicket.id,
		);
		assert.equal(result.fileName, `ticket-${sampleTicket.ticketNumber}.pdf`);
		assert.equal(result.buffer.subarray(0, 5).toString("ascii"), "%PDF-");

		// Different user gets 403 Forbidden
		await assert.rejects(
			() =>
				ticketService.getMyTicketsPdf(
					"99999999-9999-4999-8999-999999999999",
					sampleTicket.id,
				),
			(err: unknown) => err instanceof AppError && err.statusCode === 403,
		);

		// CANCELLED ticket gets 400 Bad Request
		mockFindUnique = async () => ({ ...sampleTicket, status: "CANCELLED" });
		await assert.rejects(
			() =>
				ticketService.getMyTicketsPdf(sampleTicket.owner.id, sampleTicket.id),
			(err: unknown) => err instanceof AppError && err.statusCode === 400,
		);

		// REFUNDED ticket gets 400 Bad Request
		mockFindUnique = async () => ({ ...sampleTicket, status: "REFUNDED" });
		await assert.rejects(
			() =>
				ticketService.getMyTicketsPdf(sampleTicket.owner.id, sampleTicket.id),
			(err: unknown) => err instanceof AppError && err.statusCode === 400,
		);

		// Missing ticket gets 404 Not Found
		mockFindUnique = async () => null;
		await assert.rejects(
			() =>
				ticketService.getMyTicketsPdf(sampleTicket.owner.id, sampleTicket.id),
			(err: unknown) => err instanceof AppError && err.statusCode === 404,
		);
	});

	it("renders email HTML & subject with PDF attachment and isolates SMTP failures", async () => {
		Object.defineProperty(prisma, "booking", {
			configurable: true,
			value: {
				findUnique: async () => ({
					id: "55555555-5555-4555-8555-555555555555",
					bookingNumber: sampleTicket.booking.bookingNumber,
					status: "CONFIRMED",
					currency: "BDT",
					totalAmount: { toString: () => "1500.00" },
					attendee: sampleTicket.owner,
					event: sampleTicket.event,
					tickets: [sampleTicket],
				}),
			},
		});

		let sentOptions: Record<string, unknown> | undefined;
		mock.method(
			nodemailerLib.transporter,
			"sendMail",
			async (options: Record<string, unknown>) => {
				sentOptions = options;
				return { messageId: "test-msg-id" };
			},
		);

		await ticketService.sendBookingTicketsEmail(
			"55555555-5555-4555-8555-555555555555",
		);

		assert.ok(sentOptions);
		assert.equal(sentOptions.to, sampleTicket.owner.email);
		assert.equal(
			sentOptions.subject,
			`Your Tickets for ${sampleTicket.event.title} (${sampleTicket.booking.bookingNumber})`,
		);
		const html = String(sentOptions.html);
		assert.ok(html.includes(sampleTicket.owner.name));
		assert.ok(html.includes(sampleTicket.booking.bookingNumber));
		assert.ok(html.includes(sampleTicket.event.title));
		assert.ok(html.includes(sampleTicket.ticketNumber));
		assert.ok(html.includes("BDT 1500.00"));

		const attachments = sentOptions.attachments as Array<{
			filename: string;
			content: Buffer;
			contentType: string;
		}>;
		assert.equal(attachments.length, 1);
		assert.equal(
			attachments[0].filename,
			`tickets-${sampleTicket.booking.bookingNumber}.pdf`,
		);
		assert.equal(attachments[0].contentType, "application/pdf");
		assert.equal(
			attachments[0].content.subarray(0, 5).toString("ascii"),
			"%PDF-",
		);

		mock.restoreAll();
		mock.method(nodemailerLib.transporter, "sendMail", async () => {
			throw new Error("Simulated SMTP outage");
		});

		await assert.doesNotReject(() =>
			ticketService.sendBookingTicketsEmail(
				"55555555-5555-4555-8555-555555555555",
			),
		);
	});

	it("handles GET /api/v1/tickets/:id/pdf HTTP auth, validation, ownership, and PDF response", async () => {
		Object.defineProperty(prisma, "user", {
			configurable: true,
			value: {
				findUnique: async () => ({
					id: sampleTicket.owner.id,
					name: sampleTicket.owner.name,
					email: sampleTicket.owner.email,
					role: "ATTENDEE",
					status: "ACTIVE",
					deletedAt: null,
				}),
			},
		});

		let mockTicketRecord: unknown = sampleTicket;
		Object.defineProperty(prisma, "ticket", {
			configurable: true,
			value: {
				findUnique: async () => mockTicketRecord,
			},
		});

		const token = jwtUtils.createToken(
			{
				userId: sampleTicket.owner.id,
				email: sampleTicket.owner.email,
				name: sampleTicket.owner.name,
				role: "ATTENDEE",
			},
			config.jwt_access_secret,
			"1h",
		);

		const server = app.listen(0);
		try {
			const port = (server.address() as AddressInfo).port;
			const baseUrl = `http://127.0.0.1:${port}/api/v1/tickets`;

			// 1. Unauthenticated -> 401
			const unauthRes = await fetch(`${baseUrl}/${sampleTicket.id}/pdf`);
			assert.equal(unauthRes.status, 401);

			// 2. Invalid UUID -> 400
			const invalidIdRes = await fetch(`${baseUrl}/not-a-uuid/pdf`, {
				headers: { Authorization: `Bearer ${token}` },
			});
			assert.equal(invalidIdRes.status, 400);

			// 3. Valid owner -> 200 + application/pdf
			const okRes = await fetch(`${baseUrl}/${sampleTicket.id}/pdf`, {
				headers: { Authorization: `Bearer ${token}` },
			});
			assert.equal(okRes.status, 200);
			assert.ok(okRes.headers.get("content-type")?.includes("application/pdf"));
			assert.ok(
				okRes.headers
					.get("content-disposition")
					?.includes(`ticket-${sampleTicket.ticketNumber}.pdf`),
			);
			const body = Buffer.from(await okRes.arrayBuffer());
			assert.equal(body.subarray(0, 5).toString("ascii"), "%PDF-");

			// 4. Different owner -> 403
			mockTicketRecord = {
				...sampleTicket,
				ownerId: "99999999-9999-4999-8999-999999999999",
			};
			const forbiddenRes = await fetch(`${baseUrl}/${sampleTicket.id}/pdf`, {
				headers: { Authorization: `Bearer ${token}` },
			});
			assert.equal(forbiddenRes.status, 403);

			// 5. Missing ticket -> 404
			mockTicketRecord = null;
			const notFoundRes = await fetch(`${baseUrl}/${sampleTicket.id}/pdf`, {
				headers: { Authorization: `Bearer ${token}` },
			});
			assert.equal(notFoundRes.status, 404);
		} finally {
			server.closeAllConnections();
			await new Promise<void>((resolve) => server.close(() => resolve()));
		}
	});

	it("recovers ticket generation on webhook retry and prevents duplicate emails", async () => {
		const tranId = "ES1700000000ABC123";
		const valId = "VAL123456789";
		const bookingId = "55555555-5555-4555-8555-555555555555";
		const paymentId = "66666666-6666-4666-8666-666666666666";

		let paymentStatus = "PENDING";
		let bookingStatus = "PENDING";
		let webhookStatus: "PROCESSING" | "PROCESSED" | "FAILED" | null = null;
		let persistedTicketsCount = 0;

		const signedCallback = signSslCommerzPayload({
			status: "VALID",
			tran_id: tranId,
			val_id: valId,
			amount: "1500.00",
			currency: "BDT",
			card_type: "VISA-Dutch Bangla",
		});

		globalThis.fetch = (async () =>
			new Response(
				JSON.stringify({
					status: "VALID",
					tran_id: tranId,
					val_id: valId,
					amount: "1500.00",
					currency: "BDT",
					risk_level: "0",
				}),
				{ status: 200, headers: { "Content-Type": "application/json" } },
			)) as typeof fetch;

		Object.defineProperty(prisma, "payment", {
			configurable: true,
			value: {
				findFirst: async () => ({
					id: paymentId,
					bookingId,
					transactionId: tranId,
					amount: new Prisma.Decimal("1500.00"),
					currency: "BDT",
					booking: {
						eventId: "22222222-2222-4222-8222-222222222222",
						items: [
							{
								ticketTypeId: "77777777-7777-4777-8777-777777777777",
								quantity: 1,
							},
						],
					},
				}),
			},
		});

		Object.defineProperty(prisma, "ticketType", {
			configurable: true,
			value: {
				findMany: async () => [],
			},
		});

		Object.defineProperty(prisma, "paymentWebhook", {
			configurable: true,
			value: {
				create: async () => {
					if (webhookStatus !== null) {
						throw new Prisma.PrismaClientKnownRequestError("Unique", {
							code: "P2002",
							clientVersion: "7.9.1",
						});
					}
					webhookStatus = "PROCESSING";
					return { id: "wh-1", status: webhookStatus };
				},
				findUnique: async () =>
					webhookStatus ? { id: "wh-1", status: webhookStatus } : null,
				updateMany: async (args: { where: { status: string } }) => {
					if (webhookStatus === args.where.status) {
						webhookStatus = "PROCESSING";
						return { count: 1 };
					}
					return { count: 0 };
				},
				update: async (args: { data: { status: "PROCESSED" | "FAILED" } }) => {
					webhookStatus = args.data.status;
					return { id: "wh-1", status: webhookStatus };
				},
			},
		});

		Object.defineProperty(prisma, "$transaction", {
			configurable: true,
			value: async (fn: (tx: unknown) => Promise<unknown>) =>
				fn({
					payment: {
						findUnique: async () => ({
							id: paymentId,
							bookingId,
							status: paymentStatus,
							booking: {
								status: bookingStatus,
								reservedUntil: new Date(Date.now() + 60_000),
								items: [{ ticketTypeId: "tt-1", quantity: 1 }],
								tickets: Array.from({ length: persistedTicketsCount }, () => ({
									id: "t-1",
								})),
							},
						}),
						update: async () => {
							paymentStatus = "SUCCEEDED";
						},
					},
					booking: {
						updateMany: async () => {
							bookingStatus = "CONFIRMED";
							return { count: 1 };
						},
					},
					$executeRaw: async () => 1,
				}),
		});

		let generateCalls = 0;
		let shouldFailGeneration = true;
		mock.method(ticketService, "generateTickets", async () => {
			generateCalls++;
			if (shouldFailGeneration) {
				throw new Error("Simulated transient ticket DB error");
			}
			persistedTicketsCount = 1;
			return [];
		});

		let emailCalls = 0;
		mock.method(ticketService, "sendBookingTicketsEmail", async () => {
			emailCalls++;
		});

		// Attempt 1: Payment confirms, generateTickets throws -> webhook marked FAILED, no email sent
		await assert.rejects(() =>
			PaymentService.processGatewayCallback(signedCallback),
		);
		assert.equal(paymentStatus, "SUCCEEDED");
		assert.equal(bookingStatus, "CONFIRMED");
		assert.equal(webhookStatus, "FAILED");
		assert.equal(generateCalls, 1);
		assert.equal(emailCalls, 0);

		// Attempt 2 (retry): Reclaims FAILED webhook, detects missing tickets, generates tickets & sends email once
		shouldFailGeneration = false;
		const retryResult =
			await PaymentService.processGatewayCallback(signedCallback);
		await new Promise((resolve) => setTimeout(resolve, 10));

		assert.equal(retryResult.duplicate, false);
		assert.equal(webhookStatus, "PROCESSED");
		assert.equal(persistedTicketsCount, 1);
		assert.equal(generateCalls, 2);
		assert.equal(emailCalls, 1);

		// Attempt 3 (duplicate callback after PROCESSED): No ticket generation or duplicate email
		const dupResult =
			await PaymentService.processGatewayCallback(signedCallback);
		await new Promise((resolve) => setTimeout(resolve, 10));

		assert.equal(dupResult.duplicate, true);
		assert.equal(generateCalls, 2);
		assert.equal(emailCalls, 1);
	});
});
