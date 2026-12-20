import { z } from "zod";

const CreateExampleZodSchema = z.object({
	title: z
		.string()
		.trim()
		.min(2, "Title must be at least 2 characters")
		.max(120),
	description: z.string().trim().max(500).optional(),
	isActive: z.boolean().optional(),
});

const UpdateExampleZodSchema = CreateExampleZodSchema.partial();

export const ExampleValidation = {
	CreateExampleZodSchema,
	UpdateExampleZodSchema,
};
