
import { z } from "zod";
import { TicketTypeStatus } from "../../../generated/prisma/enums";

const CreateTicketTypeZodSchema = z.object({
    eventId: z.string().uuid("Invalid event ID"),

    name: z
        .string()
        .trim()
        .min(2, "Ticket type name must be at least 2 characters")
        .max(100, "Ticket type name cannot exceed 100 characters"),

    description: z.string().trim().max(500).optional(),

    price: z
        .number()
        .min(0, "Price cannot be negative"),

    totalQuantity: z
        .number()
        .int("Quantity must be an integer")
        .positive("Total quantity must be greater than 0"),

    saleStartsAt: z.iso.datetime({ offset: true }).optional(),
saleEndsAt: z.iso.datetime({ offset: true }).optional(),

    minPerBooking: z
        .number()
        .int()
        .positive()
        .optional(),

    maxPerBooking: z
        .number()
        .int()
        .positive()
        .optional(),

    status: z.nativeEnum(TicketTypeStatus).optional(),
}).refine(
    (data) =>
        !data.saleStartsAt ||
        !data.saleEndsAt ||
        new Date(data.saleEndsAt) > new Date(data.saleStartsAt),
    {
        message: "Sale end date must be after sale start date",
        path: ["saleEndsAt"],
    },
).refine(
    (data) =>
        !data.minPerBooking ||
        !data.maxPerBooking ||
        data.maxPerBooking >= data.minPerBooking,
    {
        message: "Maximum per booking must be greater than or equal to minimum per booking",
        path: ["maxPerBooking"],
    },
);

const UpdateTicketTypeZodSchema = z.object({
    name: z
        .string()
        .trim()
        .min(2)
        .max(100)
        .optional(),

    description: z.string().trim().max(500).nullable().optional(),

    price: z.number().min(0).optional(),

    totalQuantity: z.number().int().positive().optional(),

    saleStartsAt: z.iso.datetime({ offset: true }).nullable().optional(),
saleEndsAt: z.iso.datetime({ offset: true }).nullable().optional(),

    minPerBooking: z.number().int().positive().optional(),

    maxPerBooking: z.number().int().positive().optional(),

    status: z.nativeEnum(TicketTypeStatus).optional(),
}).refine(
    (data) =>
        data.minPerBooking === undefined ||
        data.maxPerBooking === undefined ||
        data.maxPerBooking >= data.minPerBooking,
    {
        message: "Maximum per booking must be greater than or equal to minimum per booking",
        path: ["maxPerBooking"],
    },
);

export const TicketTypeValidation = {
    CreateTicketTypeZodSchema,
    UpdateTicketTypeZodSchema,
};
