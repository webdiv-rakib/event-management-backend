
import { z } from "zod";

const uuidSchema = z.string().uuid("Invalid UUID");

const transactionIdSchema = z
    .string()
    .trim()
    .min(1, "Transaction ID is required")
    .max(30, "Transaction ID is too long");

const optionalGatewayString = z
    .string()
    .optional()
    .or(z.literal(""));

const initiatePaymentSchema = z.object({
    body: z.object({
        bookingId: uuidSchema,
    }),
});

const paymentIdSchema = z.object({
    params: z.object({
        id: uuidSchema,
    }),
});

const callbackSchema = z.object({
    body: z.object({
        tran_id: transactionIdSchema,
        val_id: optionalGatewayString,
        amount: optionalGatewayString,
        currency: optionalGatewayString,
        status: optionalGatewayString,
        bank_tran_id: optionalGatewayString,
        card_type: optionalGatewayString,
        store_amount: optionalGatewayString,
        verify_sign: optionalGatewayString,
        verify_key: optionalGatewayString,
        risk_level: optionalGatewayString,
        risk_title: optionalGatewayString,
    }).passthrough(),
});

const paymentQuerySchema = z.object({
    query: z.object({
        page: z.string().optional(),
        limit: z.string().optional(),
        status: z.enum([
            "INITIATED",
            "PENDING",
            "SUCCEEDED",
            "FAILED",
            "CANCELLED",
            "PARTIALLY_REFUNDED",
            "REFUNDED",
        ]).optional(),
    }),
});

export const PaymentValidation = {
    initiatePaymentSchema,
    paymentIdSchema,
    callbackSchema,
    paymentQuerySchema,
};
