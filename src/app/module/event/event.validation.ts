import { z } from "zod";
import {
	EventFormat,
	EventStatus,
	EventVisibility,
} from "../../../generated/prisma/enums";

const uuidSchema = z.uuid("A valid event ID is required");
const datetimeSchema = z.iso.datetime({
	offset: true,
	local: false,
	message: "A valid ISO 8601 date-time is required",
});
const optionalUrlSchema = z
	.url("A valid HTTPS or HTTP URL is required")
	.max(2048)
	.optional();

const EventIdParamsZodSchema = z
	.object({
		id: uuidSchema,
	})
	.strict();

const createFields = {
	title: z.string().trim().min(3).max(200),
	shortDescription: z.string().trim().min(3).max(500).optional(),
	description: z.string().trim().min(10).max(10000).optional(),
	categoryId: z.uuid("A valid category ID is required"),
	organizationId: z.uuid("A valid organization ID is required").optional(),
	format: z.enum(EventFormat).default(EventFormat.IN_PERSON),
	visibility: z.enum(EventVisibility).default(EventVisibility.PUBLIC),
	venueName: z.string().trim().min(2).max(180).optional(),
	address: z.string().trim().min(5).max(5000).optional(),
	city: z.string().trim().min(2).max(120).optional(),
	country: z.string().trim().min(2).max(120).default("Bangladesh"),
	onlineUrl: z.url("A valid online URL is required").max(2048).optional(),
	startAt: datetimeSchema,
	endAt: datetimeSchema,
	timezone: z.string().trim().min(2).max(80).default("Asia/Dhaka"),
	bannerUrl: z.url("A valid banner URL is required").max(2048).optional(),
	capacity: z.number().int().positive().max(1000000).optional(),
	status: z
		.enum([EventStatus.DRAFT, EventStatus.PUBLISHED])
		.default(EventStatus.DRAFT),
};

const locationRefine = (value: {
	format: EventFormat;
	venueName?: string;
	address?: string;
	onlineUrl?: string;
}) => {
	if (value.format === EventFormat.ONLINE) {
		return Boolean(value.onlineUrl);
	}
	return Boolean(value.venueName);
};

export const CreateEventZodSchema = z
	.object(createFields)
	.strict()
	.superRefine((value, ctx) => {
		if (new Date(value.startAt).getTime() >= new Date(value.endAt).getTime()) {
			ctx.addIssue({
				code: "custom",
				path: ["endAt"],
				message: "End time must be later than start time",
			});
		}
		if (!locationRefine(value)) {
			ctx.addIssue({
				code: "custom",
				path:
					value.format === EventFormat.ONLINE ? ["onlineUrl"] : ["venueName"],
				message:
					value.format === EventFormat.ONLINE
						? "Online events require an onlineUrl"
						: "Physical and hybrid events require a venueName",
			});
		}
	});

export const UpdateEventZodSchema = z
	.object({
		title: z.string().trim().min(3).max(200).optional(),
		shortDescription: z.string().trim().min(3).max(500).optional(),
		description: z.string().trim().min(10).max(10000).optional(),
		categoryId: z.uuid("A valid category ID is required").optional(),
		organizationId: z.uuid("A valid organization ID is required").optional(),
		format: z.enum(EventFormat).optional(),
		visibility: z.enum(EventVisibility).optional(),
		venueName: z.string().trim().min(2).max(180).optional(),
		address: z.string().trim().min(5).max(5000).optional(),
		city: z.string().trim().min(2).max(120).optional(),
		country: z.string().trim().min(2).max(120).optional(),
		onlineUrl: z.url("A valid online URL is required").max(2048).optional(),
		startAt: datetimeSchema.optional(),
		endAt: datetimeSchema.optional(),
		timezone: z.string().trim().min(2).max(80).optional(),
		bannerUrl: optionalUrlSchema,
		capacity: z.number().int().positive().max(1000000).optional(),
		status: z
			.enum([EventStatus.DRAFT, EventStatus.PUBLISHED, EventStatus.CANCELLED])
			.optional(),
	})
	.strict()
	.refine(
		(value) => Object.keys(value).length > 0,
		"At least one field is required",
	)
	.superRefine((value, ctx) => {
		if (
			value.startAt &&
			value.endAt &&
			new Date(value.startAt).getTime() >= new Date(value.endAt).getTime()
		) {
			ctx.addIssue({
				code: "custom",
				path: ["endAt"],
				message: "End time must be later than start time",
			});
		}
	});

export const MyEventsQueryZodSchema = z
	.object({
		page: z.coerce.number().int().min(1).max(100000).default(1),
		limit: z.coerce.number().int().min(1).max(100).default(10),
		status: z.enum(EventStatus).optional(),
		search: z.string().trim().min(1).max(200).optional(),
		sortBy: z
			.enum(["title", "startAt", "createdAt", "updatedAt"])
			.default("createdAt"),
		sortOrder: z.enum(["asc", "desc"]).default("desc"),
	})
	.strict();

export const EventValidation = {
	EventIdParamsZodSchema,
	CreateEventZodSchema,
	UpdateEventZodSchema,
	MyEventsQueryZodSchema,
};
