import path from "node:path";
import ejs from "ejs";
import httpStatus from "http-status";
import config from "../config";
import { AppError } from "../errors/AppError";
import { isSmtpConfigured, transporter } from "../lib/nodemailer";

interface EmailAttachment {
	filename: string;
	content: Buffer;
	contentType?: string;
}

interface SendEmailOptions {
	to: string;
	subject: string;
	templateName: string;
	templateData: Record<string, unknown>;
	attachments?: EmailAttachment[];
	silent?: boolean;
}

// Hosts like Render's free plan block SMTP ports, so Brevo is called over HTTPS.
const sendWithBrevo = async (
	to: string,
	subject: string,
	html: string,
	attachments?: EmailAttachment[],
): Promise<void> => {
	const senderEmail =
		config.smtp_sender.match(/<([^>]+)>/)?.[1] ?? config.smtp_sender;

	const response = await fetch("https://api.brevo.com/v3/smtp/email", {
		method: "POST",
		headers: {
			"api-key": config.brevo_api_key,
			"content-type": "application/json",
			accept: "application/json",
		},
		body: JSON.stringify({
			sender: { name: config.app_name, email: senderEmail },
			to: [{ email: to }],
			subject,
			htmlContent: html,
			...(attachments?.length
				? {
						attachment: attachments.map(({ filename, content }) => ({
							name: filename,
							content: content.toString("base64"),
						})),
					}
				: {}),
		}),
		signal: AbortSignal.timeout(20_000),
	});

	if (!response.ok) {
		console.error(
			`Brevo rejected an email (${response.status}):`,
			await response.text(),
		);
		throw new AppError(
			httpStatus.BAD_GATEWAY,
			"The email service could not send the message",
		);
	}
};

export const sendEmail = async ({
	to,
	subject,
	templateName,
	templateData,
	attachments,
	silent = false,
}: SendEmailOptions): Promise<void> => {
	try {
		const useBrevo = Boolean(config.brevo_api_key);

		if (useBrevo ? !config.smtp_sender : !isSmtpConfigured()) {
			throw new AppError(
				httpStatus.SERVICE_UNAVAILABLE,
				"Email is not configured. Set SMTP_USER and SMTP_PASSWORD, or BREVO_API_KEY and SMTP_SENDER.",
			);
		}

		const templatePath = path.join(
			process.cwd(),
			"src/app/template",
			`${templateName}.ejs`,
		);
		const html = await ejs.renderFile(templatePath, {
			appName: config.app_name,
			...templateData,
		});
		if (useBrevo) {
			await sendWithBrevo(to, subject, html, attachments);
			return;
		}

		await transporter.sendMail({
			from: config.smtp_sender,
			to,
			subject,
			html,
			...(attachments ? { attachments } : {}),
		});
	} catch (error) {
		if (silent) {
			console.error(
				`Non-blocking email failure (${templateName} to ${to}):`,
				error,
			);
			return;
		}
		throw error;
	}
};
