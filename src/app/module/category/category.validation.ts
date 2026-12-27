import { z } from "zod";

const uuidSchema = z.uuid("A valid category ID is required");
const slugSchema = z
	.string()
	.trim()
	.min(1)
	.max(120)
	.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must be URL-friendly");
const imageUrlSchema = z
	.url("A valid HTTP or HTTPS image URL is required")
	.max(2048)
	.refine(
		(value) => value.startsWith("https://") || value.startsWith("http://"),
		"A valid HTTP or HTTPS image URL is required",
	);

const CategoryListQueryZodSchema = z
	.object({
		page: z.coerce.number().int().min(1).max(100000).default(1),
		limit: z.coerce.number().int().min(1).max(100).default(10),
		search: z.string().trim().min(1).max(200).optional(),
		sort: z
			.enum([
				"name_asc",
				"name_desc",
				"sortOrder_asc",
				"sortOrder_desc",
				"createdAt_asc",
				"createdAt_desc",
			])
			.default("sortOrder_asc"),
	})
	.strict();

const CategorySlugParamsZodSchema = z.object({ slug: slugSchema }).strict();
const CategoryIdParamsZodSchema = z.object({ id: uuidSchema }).strict();

const CreateCategoryZodSchema = z
	.object({
		name: z.string().trim().min(2).max(100),
		slug: slugSchema.optional(),
		description: z.string().trim().max(5000).nullable().optional(),
		imageUrl: imageUrlSchema.nullable().optional(),
		sortOrder: z.number().int().min(0).max(100000).optional(),
	})
	.strict();

const UpdateCategoryZodSchema = z
	.object({
		name: z.string().trim().min(2).max(100).optional(),
		slug: slugSchema.optional(),
		description: z.string().trim().max(5000).nullable().optional(),
		imageUrl: imageUrlSchema.nullable().optional(),
		sortOrder: z.number().int().min(0).max(100000).optional(),
	})
	.strict()
	.refine((value) => Object.keys(value).length > 0, {
		message: "At least one field is required",
	});

const UpdateCategoryStatusZodSchema = z
	.object({ isActive: z.boolean() })
	.strict();

export const CategoryValidation = {
	CategoryListQueryZodSchema,
	CategorySlugParamsZodSchema,
	CategoryIdParamsZodSchema,
	CreateCategoryZodSchema,
	UpdateCategoryZodSchema,
	UpdateCategoryStatusZodSchema,
};
