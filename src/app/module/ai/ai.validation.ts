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
		.min(1, "Category is required")
		.max(100, "Category must be at most 100 characters"),
	date: z
		.string()
		.trim()
		.refine(
			(value) => !isNaN(new Date(value).getTime()),
			"Date must be a valid date string",
		)
		.max(50, "Date must be at most 50 characters"),
	location: z
		.string()
		.trim()
		.min(1, "Location is required")
		.max(200, "Location must be at most 200 characters"),
	highlights: z
		.array(z.string())
		.nonempty("At least one highlight is required")
		.max(10, "Maximum 10 highlights allowed"),
	targetAudience: z
		.string()
		.trim()
		.min(1, "Target audience is required")
		.max(200, "Target audience must be at most 200 characters"),
	tone: z
		.string()
		.trim()
		.min(1, "Tone is required")
		.max(50, "Tone must be at most 50 characters"),
});

const summarizeFeedbackZodSchema = z.object({
	eventId: z
		.string()
		.trim()
		.min(1, "Event ID is required")
		.uuid("Event ID must be a valid UUID"),
});

export const AiValidation = {
	generateDescriptionZodSchema,
	summarizeFeedbackZodSchema,
};
