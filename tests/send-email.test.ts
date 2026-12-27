import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";

process.env.DATABASE_URL ||= "postgresql://test:test@localhost:5432/test";
process.env.JWT_ACCESS_SECRET ||= "test-access-secret";
process.env.JWT_REFRESH_SECRET ||= "test-refresh-secret";

const { default: config } = await import("../src/app/config");
const { sendEmail } = await import("../src/app/utils/sendEmail");

describe("sendEmail with Brevo", () => {
	afterEach(() => mock.restoreAll());

	const message = {
		to: "attendee@example.com",
		subject: "Your tickets",
		templateName: "ticket-confirmation",
		templateData: {
			attendeeName: "Attendee",
			bookingNumber: "ES-1",
			eventTitle: "Demo",
			eventDateTime: "Today",
			eventVenue: "Dhaka",
			totalPaid: "BDT 500",
			tickets: [],
		},
		attachments: [{ filename: "tickets.pdf", content: Buffer.from("pdf") }],
	};

	it("sends the HTML and PDF over HTTPS", async () => {
		config.brevo_api_key = "test-key";
		config.smtp_sender = "EventSphere <sender@example.com>";
		const request = mock.method(globalThis, "fetch", async () =>
			Response.json({ messageId: "1" }, { status: 201 }),
		);

		await sendEmail(message);

		const [url, init] = request.mock.calls[0].arguments as unknown as [
			string,
			{ body: string },
		];
		const body = JSON.parse(init.body);
		assert.equal(url, "https://api.brevo.com/v3/smtp/email");
		assert.equal(body.sender.email, "sender@example.com");
		assert.deepEqual(body.to, [{ email: "attendee@example.com" }]);
		assert.deepEqual(body.attachment, [
			{ name: "tickets.pdf", content: Buffer.from("pdf").toString("base64") },
		]);
	});

	it("reports a rejected email", async () => {
		config.brevo_api_key = "test-key";
		config.smtp_sender = "sender@example.com";
		mock.method(
			globalThis,
			"fetch",
			async () => new Response("bad key", { status: 401 }),
		);
		mock.method(console, "error", () => undefined);

		await assert.rejects(sendEmail(message), { statusCode: 502 });
	});
});
