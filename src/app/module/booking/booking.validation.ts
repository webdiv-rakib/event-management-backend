import { z } from "zod";
import { BookingStatus } from "../../../generated/prisma/enums";

const createBookingItemSchema = z.object({
	ticketTypeId: z.string().uuid("Invalid ticket type ID"),
	quantity: z
		.number()
		.int("Quantity must be an integer")
		.min(1, "Quantity must be at least 1"),
});

const createBookingSchema = z
	.object({
		promoCode: z.string().trim().min(3).max(64).optional(),
		eventId: z.string().uuid("Invalid event ID"),
		items: z
			.array(createBookingItemSchema)
			.min(1, "At least one ticket type is required")
			.max(10, "You can select at most 10 ticket types"),
		attendeeNote: z
			.string()
			.trim()
			.max(1000, "Note cannot exceed 1000 characters")
			.optional(),
	})
	.superRefine((data, ctx) => {
		const ids = data.items.map((item) => item.ticketTypeId);

		if (new Set(ids).size !== ids.length) {
			ctx.addIssue({
				code: "custom",
				message: "Duplicate ticket types are not allowed",
				path: ["items"],
			});
		}
	});

const bookingQuerySchema = z.object({
	page: z
		.string()
		.regex(/^[1-9]\d*$/, "Page must be a positive integer")
		.optional(),
	limit: z
		.string()
		.regex(/^[1-9]\d*$/, "Limit must be a positive integer")
		.optional(),
	status: z.nativeEnum(BookingStatus).optional(),
});

const organizerBookingQuerySchema = z.object({
	eventId: z.string().uuid("Invalid event ID").optional(),
	page: z.coerce.number().int().min(1).default(1),
	limit: z.coerce.number().int().min(1).max(100).default(50),
});

const bookingIdSchema = z.string().uuid("Invalid booking ID");

export const BookingValidation = {
	createBookingSchema,
	bookingQuerySchema,
	organizerBookingQuerySchema,
	bookingIdSchema,
};
