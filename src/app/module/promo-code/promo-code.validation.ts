
import { z } from "zod";
import {
    PromoCodeStatus,
    PromoDiscountType,
} from "../../../generated/prisma/enums";

const createPromoCodeSchema = z.object({
    organizationId: z.string().uuid(),
    eventId: z.string().uuid().optional(),
    code: z
        .string()
        .trim()
        .min(3)
        .max(64)
        .regex(/^[A-Za-z0-9_-]+$/, "Invalid promo code format")
        .transform((value) => value.toUpperCase()),
    description: z.string().trim().max(1000).optional(),
    discountType: z.nativeEnum(PromoDiscountType),
    discountValue: z.number().positive(),
    minOrderAmount: z.number().min(0).optional(),
    maxDiscountAmount: z.number().positive().optional(),
    usageLimit: z.number().int().positive().optional(),
    perUserLimit: z.number().int().positive().optional(),
    startsAt: z.string().datetime().optional(),
    expiresAt: z.string().datetime().optional(),
}).superRefine((data, ctx) => {
    if (
        data.discountType === "PERCENTAGE" &&
        data.discountValue > 100
    ) {
        ctx.addIssue({
            code: "custom",
            path: ["discountValue"],
            message: "Percentage discount cannot exceed 100",
        });
    }

    if (
        data.startsAt &&
        data.expiresAt &&
        new Date(data.startsAt) >= new Date(data.expiresAt)
    ) {
        ctx.addIssue({
            code: "custom",
            path: ["expiresAt"],
            message: "Expiry must be after start date",
        });
    }
});

const updatePromoCodeSchema = z.object({
    description: z.string().trim().max(1000).optional(),
    discountValue: z.number().positive().optional(),
    minOrderAmount: z.number().min(0).optional(),
    maxDiscountAmount: z.number().positive().nullable().optional(),
    usageLimit: z.number().int().positive().nullable().optional(),
    perUserLimit: z.number().int().positive().nullable().optional(),
    startsAt: z.string().datetime().nullable().optional(),
    expiresAt: z.string().datetime().nullable().optional(),
    status: z.nativeEnum(PromoCodeStatus).optional(),
}).refine((data) => Object.keys(data).length > 0, {
    message: "At least one field is required",
});

const promoCodeQuerySchema = z.object({
    organizationId: z.string().uuid(),
    page: z.string().regex(/^[1-9]\d*$/).optional(),
    limit: z.string().regex(/^[1-9]\d*$/).optional(),
    status: z.nativeEnum(PromoCodeStatus).optional(),
});

const validatePromoCodeSchema = z.object({
    code: z.string().trim().min(3).max(64),
    eventId: z.string().uuid(),
    amount: z.number().positive(),
});

const promoCodeIdSchema = z.string().uuid();

export const PromoCodeValidation = {
    createPromoCodeSchema,
    updatePromoCodeSchema,
    promoCodeQuerySchema,
    validatePromoCodeSchema,
    promoCodeIdSchema,
};
