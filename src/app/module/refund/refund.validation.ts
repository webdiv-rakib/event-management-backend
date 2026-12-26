
import { z } from "zod";
import { RefundStatus } from "../../../generated/prisma/enums";

const requestRefundSchema = z.object({
    bookingId: z.string().uuid("Invalid booking ID"),
    reason: z
        .string()
        .trim()
        .min(10, "Refund reason must be at least 10 characters")
        .max(1000, "Refund reason cannot exceed 1000 characters"),
    idempotencyKey: z
        .string()
        .trim()
        .min(10)
        .max(160)
        .optional(),
});

const refundIdSchema = z.object({
    id: z.string().uuid("Invalid refund ID"),
});

const reviewRefundSchema = z.object({
    action: z.enum(["APPROVE", "REJECT"]),
    adminNote: z
        .string()
        .trim()
        .max(1000, "Admin note cannot exceed 1000 characters")
        .optional(),
});

const refundQuerySchema = z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    status: z.nativeEnum(RefundStatus).optional(),
});

export const RefundValidation = {
    requestRefundSchema,
    refundIdSchema,
    reviewRefundSchema,
    refundQuerySchema,
};
