import path from "node:path";
import ejs from "ejs";
import httpStatus from "http-status";
import type { SendMailOptions } from "nodemailer";
import config from "../config";
import { AppError } from "../errors/AppError";
import { isSmtpConfigured, transporter } from "../lib/nodemailer";

interface SendEmailOptions {
	to: string;
	subject: string;
	templateName: string;
	templateData: Record<string, unknown>;
	attachments?: SendMailOptions["attachments"];
	silent?: boolean;
}

export const sendEmail = async ({
	to,
	subject,
	templateName,
	templateData,
	attachments,
	silent = false,
}: SendEmailOptions): Promise<void> => {
	try {
		if (!isSmtpConfigured()) {
			throw new AppError(
				httpStatus.SERVICE_UNAVAILABLE,
				"SMTP email is not configured. Set SMTP_USER and SMTP_PASSWORD in your .env file.",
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
