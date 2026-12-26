import { z } from "zod";
const uuidSchema = z.uuid("A valid UUID is required");

export const AdminValidation = {
	OrganizerIdParamsZodSchema: z.object({ id: uuidSchema }).strict(),
	EventIdParamsZodSchema: z.object({ id: uuidSchema }).strict(),
	OrganizerListQueryZodSchema: z
		.object({
			page: z.coerce.number().int().min(1).max(100000).default(1),
			limit: z.coerce.number().int().min(1).max(100).default(10),
			search: z.string().trim().min(1).max(200).optional(),
			status: z
				.enum([
					"ACTIVE",
					"BLOCKED",
					"INACTIVE",
					"SUSPENDED",
					"DELETED",
					"PENDING",
					"REJECTED",
				])
				.optional(),
			sort: z
				.enum([
					"createdAt_desc",
					"createdAt_asc",
					"name_asc",
					"name_desc",
				])
				.default("createdAt_desc"),
		})
		.strict(),
	EventRejectZodSchema: z
		.object({
			reason: z.string().trim().min(1).max(1000).optional(),
		})
		.strict(),
};
