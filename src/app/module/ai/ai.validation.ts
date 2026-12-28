import { z } from "zod";

const generateDescriptionZodSchema = z.object({
	title: z
		.string()
		.trim()
		.min(2, "Title must be at least 2 characters")
		.max(200, "Title must be at most 200 characters"),
	category: z
		.string()
		.trim()
		.min(1, "Category cannot be empty")
		.max(100, "Category must be at most 100 characters")
		.optional(),
	categoryId: z.string().trim().min(1).max(100).optional(),
	format: z.enum(["IN_PERSON", "ONLINE", "HYBRID"]).optional(),
	date: z
		.string()
		.trim()
		.refine(
			(value) => !Number.isNaN(new Date(value).getTime()),
			"Date must be a valid date string",
		)
		.max(50, "Date must be at most 50 characters")
		.optional(),
	location: z
		.string()
		.trim()
		.min(1, "Location cannot be empty")
		.max(200, "Location must be at most 200 characters")
		.optional(),
	highlights: z
		.array(z.string().trim().min(1))
		.max(10, "Maximum 10 highlights allowed")
		.optional(),
	targetAudience: z
		.string()
		.trim()
		.min(1, "Target audience cannot be empty")
		.max(200, "Target audience must be at most 200 characters")
		.optional(),
	tone: z
		.string()
		.trim()
		.min(1, "Tone cannot be empty")
		.max(50, "Tone must be at most 50 characters")
		.optional(),
});

const summarizeFeedbackZodSchema = z.object({
	eventId: z
		.string()
		.trim()
		.min(1, "Event ID is required")
		.uuid("Event ID must be a valid UUID"),
});

const chatHistoryItemZodSchema = z.object({
	role: z.enum(["user", "assistant"]),
	content: z.string().trim().min(1).max(1500),
});

const chatZodSchema = z.object({
	message: z
		.string()
		.trim()
		.min(1, "Message is required")
		.max(600, "Message must be at most 600 characters"),
	history: z.array(chatHistoryItemZodSchema).max(10).optional().default([]),
	currentPath: z.string().trim().max(200).optional(),
});

export const AiValidation = {
	generateDescriptionZodSchema,
	summarizeFeedbackZodSchema,
	chatZodSchema,
};
