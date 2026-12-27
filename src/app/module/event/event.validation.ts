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
const queryDateSchema = z.union([
	z.iso.date(),
	z.iso.datetime({ offset: true, local: false }),
]);
const categoryQuerySchema = z
	.string()
	.trim()
	.min(1)
	.max(120)
	.refine(
		(value) =>
			z.uuid().safeParse(value).success ||
			/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value),
		"Category must be a UUID or a valid category slug",
	);
const priceQuerySchema = z
	.string()
	.trim()
	.regex(/^\d+(?:\.\d+)?$/, "Price must be a non-negative number")
	.transform(Number)
	.pipe(
		z
			.number()
			.finite()
			.min(0)
			.max(9999999999.99, "Price is outside the supported range"),
	);
const positiveIntegerQuerySchema = (defaultValue: number, max: number) =>
	z
		.string()
		.regex(/^[1-9]\d*$/, "Value must be a positive integer")
		.transform(Number)
		.pipe(z.number().int().min(1).max(max))
		.default(defaultValue);

const isDateOnly = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
const inclusiveDateEnd = (value: string) => {
	if (!isDateOnly(value)) {
		return new Date(value).getTime();
	}
	const end = new Date(`${value}T00:00:00.000Z`);
	end.setUTCDate(end.getUTCDate() + 1);
	return end.getTime() - 1;
};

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
}) => !getEventLocationError(value.format, value.venueName, value.onlineUrl);

export const getEventLocationError = (
	format: EventFormat,
	venueName?: string | null,
	onlineUrl?: string | null,
) => {
	if (format === EventFormat.ONLINE) {
		return onlineUrl ? undefined : "Online events require an onlineUrl";
	}
	return venueName
		? undefined
		: "Physical and hybrid events require a venueName";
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

const PublicEventsQueryZodSchema = z
	.object({
		search: z.string().trim().min(1).max(200).optional(),
		category: categoryQuerySchema.optional(),
		from: queryDateSchema.optional(),
		to: queryDateSchema.optional(),
		minPrice: priceQuerySchema.optional(),
		maxPrice: priceQuerySchema.optional(),
		type: z.enum(["free", "paid"]).optional(),
		sort: z
			.enum(["date", "price_asc", "price_desc", "popular"])
			.default("date"),
		page: positiveIntegerQuerySchema(1, 1000000),
		limit: positiveIntegerQuerySchema(10, 100),
	})
	.strict()
	.superRefine((query, ctx) => {
		if (
			query.from &&
			query.to &&
			new Date(query.from).getTime() > inclusiveDateEnd(query.to)
		) {
			ctx.addIssue({
				code: "custom",
				path: ["from"],
				message: "from must be earlier than or equal to to",
			});
		}
		if (
			query.minPrice !== undefined &&
			query.maxPrice !== undefined &&
			query.minPrice > query.maxPrice
		) {
			ctx.addIssue({
				code: "custom",
				path: ["minPrice"],
				message: "minPrice must be less than or equal to maxPrice",
			});
		}
	});

export const EventValidation = {
	EventIdParamsZodSchema,
	CreateEventZodSchema,
	UpdateEventZodSchema,
	MyEventsQueryZodSchema,
	PublicEventsQueryZodSchema,
};
