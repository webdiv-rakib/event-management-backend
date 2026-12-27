import type { Request, Response } from "express";
import httpStatus from "http-status";
import { Role } from "../../../generated/prisma/enums";
import { AppError } from "../../errors/AppError";
import { getAuthUser } from "../../middleware/checkAuth";
import { prisma } from "../../lib/prisma";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";

interface GenerateDescriptionInput {
	title: string;
	category?: string;
	categoryId?: string;
	format?: "IN_PERSON" | "ONLINE" | "HYBRID";
	date?: string;
	location?: string;
	highlights?: string[];
	targetAudience?: string;
	tone?: string;
}

interface ParsedFeedbackSummary {
	summary: string;
	positiveFeedback: string[];
	negativeFeedback: string[];
	suggestions: string[];
}

function formatEventFormatLabel(format?: string): string {
	switch (format) {
		case "ONLINE":
			return "online";
		case "HYBRID":
			return "hybrid (in-person and online)";
		case "IN_PERSON":
			return "in-person";
		default:
			return "";
	}
}

function stripJsonCodeFences(raw: string): string {
	return raw
		.trim()
		.replace(/^```(?:json)?\s*/i, "")
		.replace(/\s*```$/, "")
		.trim();
}

function cleanStringArray(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	return value
		.map((item) => (typeof item === "string" ? item.trim() : ""))
		.filter(Boolean);
}

async function callOpenRouter(prompt: string): Promise<string | null> {
	const apiKey = process.env.OPENROUTER_API_KEY?.trim();
	if (!apiKey) return null;

	const model = process.env.OPENROUTER_MODEL?.trim() || "openrouter/free";
	const baseUrl = (
		process.env.OPENROUTER_BASE_URL?.trim() || "https://openrouter.ai/api/v1"
	).replace(/\/+$/, "");
	const timeoutMs = Number.parseInt(process.env.AI_TIMEOUT_MS || "30000", 10);

	const controller = new AbortController();
	const timeoutId = setTimeout(
		() => controller.abort(),
		Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 30000,
	);

	try {
		const response = await fetch(`${baseUrl}/chat/completions`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Authorization: `Bearer ${apiKey}`,
			},
			body: JSON.stringify({
				model,
				messages: [{ role: "user", content: prompt }],
			}),
			signal: controller.signal,
		});

		if (!response.ok) {
			return null;
		}

		const data = (await response.json()) as {
			choices?: Array<{ message?: { content?: string } }>;
		};
		const content = data.choices?.[0]?.message?.content?.trim();
		return content || null;
	} catch {
		return null;
	} finally {
		clearTimeout(timeoutId);
	}
}

/**
 * Fallback description built strictly from the supplied event details
 * (never invents fake dates, venues, or speakers).
 */
function buildFallbackDescription(input: GenerateDescriptionInput): string {
	const title = input.title.trim();
	const category = input.category?.trim();
	const formatLabel = formatEventFormatLabel(input.format);
	const tone = input.tone?.trim().toLowerCase() || "professional";
	const highlights = (input.highlights ?? [])
		.map((h) => h.trim())
		.filter(Boolean);

	const eventKind = [formatLabel, category].filter(Boolean).join(" ");
	const qualifier = eventKind ? ` ${eventKind} event` : " event";

	let opening: string;
	if (tone === "casual") {
		opening = `Join us for ${title} — a lively${qualifier} designed to bring people together for a memorable experience.`;
	} else if (tone === "creative") {
		opening = `Step into ${title}, a distinctive${qualifier} where energy, ideas, and community come together.`;
	} else {
		opening = `Welcome to ${title}, an engaging${qualifier} crafted to deliver a seamless and memorable experience for every attendee.`;
	}

	const scheduleParts: string[] = [];
	if (input.date?.trim()) scheduleParts.push(`on ${input.date.trim()}`);
	if (input.location?.trim()) scheduleParts.push(`at ${input.location.trim()}`);
	if (scheduleParts.length > 0) {
		opening += ` Happening ${scheduleParts.join(" ")}.`;
	}

	const paragraphs: string[] = [opening];

	if (highlights.length > 0) {
		paragraphs.push(`Key highlights include: ${highlights.join(", ")}.`);
	} else if (category) {
		paragraphs.push(
			`Expect a thoughtfully organized ${category.toLowerCase()} experience featuring clear schedules, smooth entry, and dedicated attendee support.`,
		);
	}

	const audienceLine = input.targetAudience?.trim()
		? `Ideal for ${input.targetAudience.trim()}.`
		: "Open to everyone looking to be part of this experience.";
	const closingLine =
		input.format === "ONLINE"
			? `${audienceLine} Reserve your spot now and receive your access details instantly upon confirmation.`
			: `${audienceLine} Reserve your tickets early and get instant QR digital passes delivered right after checkout for fast gate check-in.`;

	paragraphs.push(closingLine);

	return paragraphs.join("\n\n");
}

async function generateEventDescription(
	input: GenerateDescriptionInput,
): Promise<string> {
	const details: string[] = [`- Title: ${input.title}`];
	if (input.category) details.push(`- Category: ${input.category}`);
	if (input.format) details.push(`- Format: ${input.format}`);
	if (input.date) details.push(`- Date: ${input.date}`);
	if (input.location) details.push(`- Location: ${input.location}`);
	if (input.targetAudience)
		details.push(`- Target audience: ${input.targetAudience}`);
	if (input.tone) details.push(`- Tone: ${input.tone}`);
	if (input.highlights?.length) {
		details.push(`- Highlights: ${input.highlights.join(", ")}`);
	}

	const prompt = [
		"Write a compelling, clean, 2 to 3 paragraph event description for an event ticketing platform.",
		"Use ONLY the provided details below. Do NOT invent specific dates, venues, ticket prices, or speaker names that were not provided.",
		"Return plain text only (no markdown headings or quotes).",
		"",
		"Event details:",
		...details,
	].join("\n");

	const aiText = await callOpenRouter(prompt);
	return aiText ?? buildFallbackDescription(input);
}

function buildDeterministicSummary(
	averageRating: number,
	totalReviews: number,
	positiveFeedback: string[],
	negativeFeedback: string[],
): string {
	if (totalReviews === 0) {
		return "No approved attendee reviews are available for this event yet. Once attendees submit reviews after the event, insights will appear here.";
	}

	const parts: string[] = [
		`Based on ${totalReviews} approved ${
			totalReviews === 1 ? "review" : "reviews"
		}, the average rating is ${averageRating.toFixed(1)}/5.`,
	];

	if (positiveFeedback.length > 0 && negativeFeedback.length > 0) {
		parts.push(
			"Attendees shared strong positive feedback alongside a few areas that can be improved in future editions.",
		);
	} else if (positiveFeedback.length > 0) {
		parts.push("Overall sentiment is strongly positive.");
	} else if (negativeFeedback.length > 0) {
		parts.push(
			"Several attendees raised concerns that are worth reviewing before the next event.",
		);
	}

	return parts.join(" ");
}

async function generateAiFeedbackSummary(input: {
	averageRating: number;
	totalReviews: number;
	positiveCount: number;
	negativeCount: number;
	comments: string[];
}): Promise<ParsedFeedbackSummary | null> {
	if (input.totalReviews === 0 || input.comments.length === 0) {
		return null;
	}

	const commentsText = input.comments.map((c) => `- "${c}"`).join("\n");
	const prompt = `
You are an event feedback summarizer. Based on the following approved review data, generate a concise, meaningful summary in pure JSON format.

Review Data:
- Average Rating: ${input.averageRating.toFixed(1)} / 5
- Total Approved Reviews: ${input.totalReviews}
- Positive Reviews (>=4 stars): ${input.positiveCount}
- Negative Reviews (<=2 stars): ${input.negativeCount}
- Sample Comments:
${commentsText}

Return ONLY a valid JSON object with these exact fields (no markdown fences, no extra text):
{
  "summary": "string",
  "positiveFeedback": ["string"],
  "negativeFeedback": ["string"],
  "suggestions": ["string"]
}`.trim();

	const raw = await callOpenRouter(prompt);
	if (!raw) return null;

	try {
		const parsed = JSON.parse(stripJsonCodeFences(raw)) as Record<
			string,
			unknown
		>;
		if (typeof parsed.summary !== "string" || !parsed.summary.trim()) {
			return null;
		}
		return {
			summary: parsed.summary.trim(),
			positiveFeedback: cleanStringArray(parsed.positiveFeedback),
			negativeFeedback: cleanStringArray(parsed.negativeFeedback),
			suggestions: cleanStringArray(parsed.suggestions),
		};
	} catch {
		return null;
	}
}

const summarizeEventFeedback = async (
	eventId: string,
	authUserRole: Role,
	authUserId: string,
) => {
	const event = await prisma.event.findUnique({
		where: { id: eventId },
		select: { id: true, organizerId: true, title: true },
	});

	if (!event) {
		throw new AppError(httpStatus.NOT_FOUND, "Event not found");
	}

	const isAdmin =
		authUserRole === Role.ADMIN || authUserRole === Role.SUPER_ADMIN;
	if (!isAdmin && event.organizerId !== authUserId) {
		throw new AppError(
			httpStatus.FORBIDDEN,
			"You are not authorized to access this event's feedback",
		);
	}

	const approvedReviews = await prisma.review.findMany({
		where: {
			eventId,
			status: "APPROVED",
		},
		select: {
			rating: true,
			comment: true,
		},
	});

	const totalReviews = approvedReviews.length;
	const averageRating =
		totalReviews > 0
			? Number(
					(
						approvedReviews.reduce((sum, r) => sum + r.rating, 0) / totalReviews
					).toFixed(2),
				)
			: 0;

	const positiveCount = approvedReviews.filter((r) => r.rating >= 4).length;
	const neutralCount = approvedReviews.filter((r) => r.rating === 3).length;
	const negativeCount = approvedReviews.filter((r) => r.rating <= 2).length;

	const toPct = (count: number) =>
		totalReviews > 0 ? Math.round((count / totalReviews) * 100) : 0;

	const sentimentLabel =
		totalReviews === 0
			? "No reviews yet"
			: positiveCount >= negativeCount && positiveCount >= neutralCount
				? "Positive"
				: negativeCount > positiveCount
					? "Needs attention"
					: "Mixed";

	const fallbackPositive = approvedReviews
		.filter((r) => r.rating >= 4)
		.map((r) => r.comment?.trim() ?? "")
		.filter(Boolean)
		.slice(0, 3);

	const fallbackNegative = approvedReviews
		.filter((r) => r.rating <= 2)
		.map((r) => r.comment?.trim() ?? "")
		.filter(Boolean)
		.slice(0, 3);

	const comments = approvedReviews
		.map((r) => r.comment?.trim() ?? "")
		.filter(Boolean)
		.slice(0, 10);

	const aiParsed = await generateAiFeedbackSummary({
		averageRating,
		totalReviews,
		positiveCount,
		negativeCount,
		comments,
	});

	const summary =
		aiParsed?.summary ??
		buildDeterministicSummary(
			averageRating,
			totalReviews,
			fallbackPositive,
			fallbackNegative,
		);
	const positiveFeedback = aiParsed?.positiveFeedback ?? fallbackPositive;
	const negativeFeedback = aiParsed?.negativeFeedback ?? fallbackNegative;
	const suggestions = aiParsed?.suggestions ?? [];
	const ratingSummary =
		totalReviews > 0
			? `${averageRating.toFixed(1)} / 5 from ${totalReviews} approved ${
					totalReviews === 1 ? "review" : "reviews"
				}`
			: "No approved reviews yet";

	return {
		eventId,
		averageRating,
		totalReviews,
		ratingSummary,
		sentiment: {
			positive: toPct(positiveCount),
			neutral: toPct(neutralCount),
			negative: toPct(negativeCount),
			label: sentimentLabel,
		},
		summary,
		highlights: positiveFeedback,
		improvements: [...negativeFeedback, ...suggestions],
		positiveFeedback,
		negativeFeedback,
		suggestions,
	};
};

export const aiService = {
	generateDescription: catchAsync(async (req: Request, res: Response) => {
		const payload = req.body as GenerateDescriptionInput;
		const description = await generateEventDescription(payload);

		sendResponse(res, {
			statusCode: httpStatus.OK,
			success: true,
			message: "Event description generated successfully",
			data: { description },
		});
	}),

	summarizeFeedback: catchAsync(async (req: Request, res: Response) => {
		const eventId = String(req.params.eventId);
		const authUser = getAuthUser(req);
		const result = await summarizeEventFeedback(
			eventId,
			authUser.role,
			authUser.userId,
		);

		sendResponse(res, {
			statusCode: httpStatus.OK,
			success: true,
			message: "Feedback summarized successfully",
			data: result,
		});
	}),
};
