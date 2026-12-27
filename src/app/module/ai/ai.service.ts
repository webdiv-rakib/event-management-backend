import type { Request, Response } from "express";
import { z } from "zod";
import { AiValidation } from "./ai.validation";
import { prisma } from "../../lib/prisma";
import { Role } from "../../../generated/prisma/enums";
import { AppError } from "../../errors/AppError";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import httpStatus from "http-status";

/**
 * Generates an event description using only the provided information.
 * Never invents dates, venues, speakers, or event activities.
 */
const generateEventDescription = (
	request: {
		title: string;
		category: string;
		date: string;
		location: string;
		highlights: string[];
		targetAudience: string;
		tone: string;
	}
): string => {
	const { title, category, date, location, highlights, targetAudience, tone } = request;

	// Build a professional description using only provided information
	const highlightsStr = highlights.join(", ");

	let description: string;

	// Construct description based on tone
	if (tone === "casual") {
		description = `Join us for the ${title}, a ${category} happening on ${date} at ${location}. ${targetAudience} can enjoy ${highlightsStr}. It'll be a relaxed and fun event!`;
	} else if (tone === "creative") {
		description = `Experience the ${title}, a ${category} event at ${location} on ${date}. ${targetAudience} will discover ${highlightsStr} in a uniquely creative setting.`;
	} else {
		// Default to professional
		description = `The ${title} is a ${category} event scheduled for ${date} at ${location}. ${targetAudience} are invited to participate in ${highlightsStr}. This event promises a professional and engaging experience for all attendees.`;
	}

	// Ensure we never invent dates, venues, speakers, or activities beyond what's provided
	// The description uses only the provided inputs

	return description;
};

/**
 * Summarizes feedback for an event using the OpenRouter AI provider.
 * Only includes APPROVED reviews, verifies organizer ownership.
 */
const summarizeEventFeedback = async (
	eventId: string,
	authUserRole: Role,
	authUserId: string
) => {
	// 1. Validate event exists
	const event = await prisma.event.findUnique({
		where: { id: eventId },
		select: { id: true, organizerId: true, title: true },
	});

	if (!event) {
		throw new AppError(
			httpStatus.NOT_FOUND,
			"Event not found"
		);
	}

	// 2. Verify organizer ownership - only organizer or admin/super_admin can access
	if (event.organizerId !== authUserId) {
		if (authUserRole !== Role.ADMIN && authUserRole !== Role.SUPER_ADMIN) {
			throw new AppError(
				httpStatus.FORBIDDEN,
				"You are not authorized to access this event's feedback"
			);
		}
	}

	// 3. Fetch only APPROVED reviews
	const [approvedReviews, totalReviewsResult, averageResult] = await Promise.all([
		prisma.review.findMany({
			where: {
				eventId,
				status: "APPROVED" as const,
			},
			select: {
				rating: true,
				comment: true,
			},
		}),
		prisma.review.count({
			where: {
				eventId,
				status: "APPROVED" as const,
			},
		}),
		prisma.review.aggregate({
			where: {
				eventId,
				status: "APPROVED" as const,
			},
			_avg: {
				rating: true,
			},
		}),
	]);

	const totalReviews = totalReviewsResult as number;
	const averageRating = averageResult._avg.rating ?? 0;

	// 4. Build deterministic feedback arrays
	const positiveFeedback: string[] = [];
	const negativeFeedback: string[] = [];

	// Categorize based on rating
	const highRated = approvedReviews.filter((r) => r.rating >= 4);
	const lowRated = approvedReviews.filter((r) => r.rating <= 2);

	// Extract representative comments (limit to avoid AI token overflow)
	const allComments = approvedReviews
		.map((r) => r.comment ?? "")
		.filter(Boolean) as string[];

	// Take up to 5 comments to reference
	const commentsToReference = allComments.slice(0, 5);

	if (allComments.length > 0) {
		// Categorize feedback based on rating
		positiveFeedback.push(
			...highRated
				.map((r) => r.comment ?? "")
				.filter((c): c is string => !!c && c.trim().length > 0)
				.slice(0, 3)
		);

		negativeFeedback.push(
			...lowRated
				.map((r) => r.comment ?? "")
				.filter((c): c is string => !!c && c.trim().length > 0)
				.slice(0, 3)
		);
	}

	// 5. Generate AI summary or deterministic fallback
	let aiSummary: string;

	try {
		aiSummary = await generateAIFeedbackSummary({
			averageRating,
			totalReviews,
			positiveCount: positiveFeedback.length,
			negativeCount: negativeFeedback.length,
			comments: commentsToReference,
		});
	} catch {
		// If AI fails, use deterministic summary
		aiSummary = generateDeterministicSummary(
			averageRating,
			totalReviews,
			positiveFeedback,
			negativeFeedback,
			[]
		);
	}

	return {
		averageRating,
		totalReviews,
		summary: aiSummary,
		positiveFeedback,
		negativeFeedback,
		suggestions: [], // Will be populated by AI or deterministic logic
	};
};

/**
 * Calls the OpenRouter AI provider to generate a feedback summary.
 */
async function generateAIFeedbackSummary(
	reviewData: {
		averageRating: number;
		totalReviews: number;
		positiveCount: number;
		negativeCount: number;
		comments: string[];
	}
): Promise<string> {
	// Check if API key is configured
	const apiKey = process.env.OPENROUTER_API_KEY;
	if (!apiKey) {
		// Return deterministic summary when no API key
		return generateDeterministicSummary(
			reviewData.averageRating,
			reviewData.totalReviews,
			reviewData.positiveCount > 0
				? ["Participants praised the event experience."]
				: [],
			reviewData.negativeCount > 0
				? ["Some attendees had concerns."]
				: [],
			[]
		);
	}

	const model = process.env.OPENROUTER_MODEL || "openrouter/free";

	const commentsText = reviewData.comments
		.map((c) => `- "${c}"`)
		.join("\n");

	const prompt = `
You are an event feedback summarizer. Based on the following review data, generate a concise, meaningful summary in JSON format.

Review Data:
- Average Rating: ${reviewData.averageRating}
- Total Reviews: ${reviewData.totalReviews}
- Positive Feedback Count: ${reviewData.positiveCount}
- Negative Feedback Count: ${reviewData.negativeCount}
- Sample Comments:
${commentsText}

Generate a summary that:
1. Provides a brief overall assessment
2. Lists 2-3 positive points
3. Lists 2-3 areas for improvement
4. Provides 2-3 suggestions for future events

Return ONLY a valid JSON object with these fields:
{
  "summary": "string",
  "positiveFeedback": ["string", ...],
  "negativeFeedback": ["string", ...],
  "suggestions": ["string", ...]
}

Do not include any other text, explanations, or formatting. The response must be pure JSON.
`;

	// Setup timeout using AbortController
	const timeoutMs = parseInt(process.env.AI_TIMEOUT_MS || "30000", 10);
	const controller = new AbortController();
	const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

	try {
		const response = await fetch(
			`${process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1"}/chat/completions`,
			{
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${apiKey}`,
				},
				body: JSON.stringify({
					model,
					messages: [
						{ role: "user", content: prompt }
					],
				}),
				signal: controller.signal,
			}
		);

		// Clear timeout since we got a response
		clearTimeout(timeoutId);

		if (!response.ok) {
			const status = response.status;

			// Handle specific error codes
			if (status === 429) {
				throw new Error("Rate limit exceeded (429)");
			}
			if (status === 401 || status === 403) {
				throw new Error("Invalid or forbidden API key");
			}
			if (status >= 500) {
				throw new Error("Provider server error");
			}
			const errorText = await response.text();
			throw new Error(`AI provider error: ${status} - ${errorText}`);
		}

		const data = await response.json();

		if (!data.choices || data.choices.length === 0) {
			throw new Error("Invalid AI response: no choices returned");
		}

		const content = data.choices[0].message?.content;
		if (!content) {
			throw new Error("Invalid AI response: no content in choices");
		}

		// Try to parse the JSON response
		try {
			const parsed = JSON.parse(content);
			if (
				typeof parsed.summary === "string" &&
				Array.isArray(parsed.positiveFeedback) &&
				Array.isArray(parsed.negativeFeedback) &&
				Array.isArray(parsed.suggestions)
			) {
				return content; // Return the raw JSON string
			}
			throw new Error("Invalid AI response structure");
		} catch (parseError) {
			// If JSON parsing fails, fall through to deterministic
			throw new Error("Invalid AI response: not valid JSON");
		}
	} catch (error) {
		// Clear timeout on error
		clearTimeout(timeoutId);
		// Re-throw with appropriate message for caller to handle
		throw error;
	}
}

/**
 * Generates a deterministic summary fallback when AI is unavailable.
 */
function generateDeterministicSummary(
	averageRating: number,
	totalReviews: number,
	positiveFeedback: string[],
	negativeFeedback: string[],
	suggestions: string[]
): string {
	// Always include deterministic statistics
	let summary = `Based on ${totalReviews} ${
		totalReviews === 1 ? "review" : "reviews"
	}, the average rating is ${averageRating.toFixed(1)}/5. `;

	if (totalReviews > 0) {
		const posCount = positiveFeedback.filter((f) => f && f.trim()).length;
		const negCount = negativeFeedback.filter((f) => f && f.trim()).length;

		if (posCount > 0 && negCount > 0) {
			summary +=
				`Attendees enjoyed `;
			summary += positiveFeedback
				.filter((f) => f && f.trim())
				.slice(0, 2)
				.join(", ") || "positive aspects";
			summary += `. However, ${negCount} ${
				negCount === 1 ? "concern" : "concerns"
			} were raised regarding `;
			summary += negativeFeedback
				.filter((f) => f && f.trim())
				.slice(0, 2)
				.join(" and ") || "no significant issues";
			summary += `. `;
		} else if (posCount > 0) {
			summary +=
				`Attendees ${positiveFeedback
					.filter((f) => f && f.trim())
					.slice(0, 2)
					.join(" ") || "enjoyed"} the event. `;
		} else if (negCount > 0) {
			summary +=
				`Attendees ${negativeFeedback
					.filter((f) => f && f.trim())
					.slice(0, 2)
					.join(" ") || "had concerns about"} the event. `;
		}
	}

	// Add suggestions if available
	if (suggestions.length > 0) {
		summary +=
			"Suggestions include: " +
			suggestions.slice(0, 3).join(", ") +
			". ";
	}

	return summary.trim();
}

/**
 * Service class for AI operations
 */
export const aiService = {
	/**
	 * Generate an event description
	 */
	generateDescription: catchAsync(
		async (req: Request, res: Response) => {
			// Validate request body
			const validationResult = AiValidation.generateDescriptionZodSchema.safeParse(
				req.body
			);

			if (!validationResult.success) {
				const errorMessage =
					validationResult.error.issues[0]?.message || "Invalid input";
				throw new AppError(httpStatus.BAD_REQUEST, errorMessage);
			}

			const requestData = validationResult.data;

			// Generate description using only provided information
			const description = generateEventDescription(requestData);

			sendResponse(res, {
				statusCode: httpStatus.OK,
				success: true,
				message: "Event description generated successfully",
				data: { description },
			});
		}
	),

	/**
	 * Summarize feedback for an event
	 */
	summarizeFeedback: catchAsync(
		async (req: Request, res: Response) => {
			// Validate eventId parameter
			const validationResult = AiValidation.summarizeFeedbackZodSchema.safeParse({
				eventId: req.params.eventId,
			});

			if (!validationResult.success) {
				const errorMessage =
					validationResult.error.issues[0]?.message || "Invalid event ID";
				throw new AppError(httpStatus.BAD_REQUEST, errorMessage);
			}

			const eventId = validationResult.data.eventId;

			// Get authenticated user from request (set by auth middleware)
			const authUser = req.user as { role: Role; userId: string };

			// Summarize feedback with organizer verification
			const result = await summarizeEventFeedback(
				eventId,
				authUser.role,
				authUser.userId
			);

			sendResponse(res, {
				statusCode: httpStatus.OK,
				success: true,
				message: "Feedback summarized successfully",
				data: result,
			});
		}
	),
};