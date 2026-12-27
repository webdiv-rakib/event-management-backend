
import { Prisma } from "../../../generated/prisma/client";
import type { RefundStatus, Role } from "../../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../errors/AppError";
import { emitInventoryUpdate } from "../booking/booking.service";
import type {
    IRequestRefundPayload,
    IReviewRefundPayload,
    IRefundQuery,
    ISSLCOMMERZRefundResponse,
} from "./refund.interface";
import config from "../../config";

const adminRoles: Role[] = ["ADMIN", "SUPER_ADMIN"];

const isAdmin = (role: Role) => adminRoles.includes(role);

const requestRefund = async (
    attendeeId: string,
    payload: IRequestRefundPayload,
) => {
    return prisma.$transaction(async (tx) => {
        // Serialize refund requests for the same booking.
        await tx.$queryRaw`
            SELECT id FROM "bookings"
            WHERE id = ${payload.bookingId}::uuid
            FOR UPDATE
        `;

        if (payload.idempotencyKey) {
            const existingByKey = await tx.refund.findUnique({
                where: { idempotencyKey: payload.idempotencyKey },
            });

            if (existingByKey) {
                if (existingByKey.requestedById !== attendeeId) {
                    throw new AppError(409, "Idempotency key already used");
                }

                return existingByKey;
            }
        }

        const booking = await tx.booking.findFirst({
            where: {
                id: payload.bookingId,
                attendeeId,
            },
            include: {
                event: { select: { startAt: true } },
                tickets: { where: { status: "USED" }, select: { id: true } },
                payments: {
                    where: { status: "SUCCEEDED" },
                    orderBy: { paidAt: "desc" },
                },
                refunds: {
                    orderBy: { createdAt: "desc" },
                },
            },
        });

        if (!booking) {
            throw new AppError(404, "Booking not found");
        }

        if (
            booking.status !== "CONFIRMED" &&
            booking.status !== "PARTIALLY_REFUNDED"
        ) {
            throw new AppError(
                400,
                "Only confirmed or partially refunded bookings can request a refund",
            );
        }

        if (booking.event.startAt <= new Date()) {
            throw new AppError(
                400,
                "Refunds are not available after the event has started",
            );
        }

        if (booking.tickets.length > 0) {
            throw new AppError(
                400,
                "A booking with a used ticket cannot be refunded",
            );
        }

        const successfulPayment = booking.payments[0];

        if (!successfulPayment) {
            throw new AppError(
                400,
                "No successful payment found for this booking",
            );
        }

        const activeRefund = booking.refunds.find((refund) =>
            ["REQUESTED", "APPROVED", "PROCESSING"].includes(refund.status),
        );

        if (activeRefund) {
            throw new AppError(
                409,
                "An active refund request already exists for this booking",
            );
        }

        const reservedRefundAmount = booking.refunds
            .filter((refund) =>
                ["APPROVED", "PROCESSING", "COMPLETED"].includes(
                    refund.status,
                ),
            )
            .reduce(
                (total, refund) => total.add(refund.amount),
                new Prisma.Decimal(0),
            );

        const refundableAmount = new Prisma.Decimal(
            successfulPayment.amount,
        ).minus(reservedRefundAmount);

        if (refundableAmount.lessThanOrEqualTo(0)) {
            throw new AppError(400, "No refundable amount remaining");
        }

        const refund = await tx.refund.create({
            data: {
                bookingId: booking.id,
                paymentId: successfulPayment.id,
                requestedById: attendeeId,
                amount: refundableAmount,
                currency: successfulPayment.currency,
                reason: payload.reason,
                idempotencyKey: payload.idempotencyKey,
                status: "REQUESTED",
            },
        });

        await tx.booking.update({
            where: { id: booking.id },
            data: { status: "REFUND_REQUESTED" },
        });

        return refund;
    });
};

const getMyRefunds = async (
    attendeeId: string,
    query: IRefundQuery,
) => {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 10));

    const where = {
        requestedById: attendeeId,
        ...(query.status ? { status: query.status } : {}),
    };

    const [data, total] = await prisma.$transaction([
        prisma.refund.findMany({
            where,
            include: {
                booking: {
                    select: {
                        id: true,
                        bookingNumber: true,
                        status: true,
                        totalAmount: true,
                    },
                },
                payment: {
                    select: {
                        id: true,
                        transactionId: true,
                        status: true,
                    },
                },
            },
            orderBy: { createdAt: "desc" },
            skip: (page - 1) * limit,
            take: limit,
        }),
        prisma.refund.count({ where }),
    ]);

    return {
        data,
        meta: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    };
};

const getRefundDetails = async (
    refundId: string,
    userId: string,
    userRole: Role,
) => {
    const refund = await prisma.refund.findUnique({
        where: { id: refundId },
        include: {
            booking: true,
            payment: true,
            requestedBy: {
                select: { id: true, name: true, email: true },
            },
            reviewedBy: {
                select: { id: true, name: true, email: true },
            },
        },
    });

    if (!refund) {
        throw new AppError(404, "Refund request not found");
    }

    if (!isAdmin(userRole) && refund.requestedById !== userId) {
        throw new AppError(403, "You are not allowed to view this refund");
    }

    return refund;
};

const getAllRefunds = async (query: IRefundQuery) => {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 10));

    const where = query.status
        ? { status: query.status }
        : {};

    const [data, total] = await prisma.$transaction([
        prisma.refund.findMany({
            where,
            include: {
                booking: {
                    select: {
                        id: true,
                        bookingNumber: true,
                        status: true,
                    },
                },
                requestedBy: {
                    select: { id: true, name: true, email: true },
                },
            },
            orderBy: { requestedAt: "desc" },
            skip: (page - 1) * limit,
            take: limit,
        }),
        prisma.refund.count({ where }),
    ]);

    return {
        data,
        meta: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    };
};

const reviewRefund = async (
    refundId: string,
    adminId: string,
    payload: IReviewRefundPayload,
) => {
    return prisma.$transaction(async (tx) => {
        const refund = await tx.refund.findUnique({
            where: { id: refundId },
            include: { booking: true },
        });

        if (!refund) {
            throw new AppError(404, "Refund request not found");
        }

        if (refund.status !== "REQUESTED") {
            throw new AppError(
                409,
                "Only requested refunds can be reviewed",
            );
        }

        if (payload.action === "APPROVE") {
            const usedTickets = await tx.ticket.count({
                where: { bookingId: refund.bookingId, status: "USED" },
            });

            if (usedTickets > 0) {
                throw new AppError(
                    409,
                    "A ticket from this booking was already used. Reject this refund instead",
                );
            }

            return tx.refund.update({
                where: { id: refundId },
                data: {
                    status: "APPROVED",
                    reviewedById: adminId,
                    adminNote: payload.adminNote,
                },
            });
        }

        const updatedRefund = await tx.refund.update({
            where: { id: refundId },
            data: {
                status: "REJECTED",
                reviewedById: adminId,
                adminNote: payload.adminNote,
                processedAt: new Date(),
            },
        });

        const remainingCompletedRefund = await tx.refund.aggregate({
            where: {
                bookingId: refund.bookingId,
                status: "COMPLETED",
                id: { not: refundId },
            },
            _sum: { amount: true },
        });

        const hasPreviousRefund = new Prisma.Decimal(
            remainingCompletedRefund._sum.amount ?? 0,
        ).greaterThan(0);

        await tx.booking.update({
            where: { id: refund.bookingId },
            data: {
                status: hasPreviousRefund
                    ? "PARTIALLY_REFUNDED"
                    : "CONFIRMED",
            },
        });

        return updatedRefund;
    });
};



const getRefundGatewayUrl = () =>
    config.sslcommerz_is_live
        ? "https://securepay.sslcommerz.com/validator/api/merchantTransIDvalidationAPI.php"
        : "https://sandbox.sslcommerz.com/validator/api/merchantTransIDvalidationAPI.php";

const getRefundTransactionId = (refundId: string) =>
    `RF${refundId.replaceAll("-", "").slice(0, 28)}`;

const callRefundGateway = async (
    params: Record<string, string>,
): Promise<ISSLCOMMERZRefundResponse> => {
    const url = new URL(getRefundGatewayUrl());

    Object.entries(params).forEach(([key, value]) => {
        url.searchParams.set(key, value);
    });

    const response = await fetch(url, {
        method: "GET",
        signal: AbortSignal.timeout(20000),
    });

    if (!response.ok) {
        throw new AppError(
            502,
            "Could not communicate with SSLCommerz refund API",
        );
    }

    return (await response.json()) as ISSLCOMMERZRefundResponse;
};

const initiateGatewayRefund = async (
    refundId: string,
    adminId: string,
) => {
    // Lock the refund so two admins cannot initiate it simultaneously.
    const refund = await prisma.$transaction(async (tx) => {
        const current = await tx.refund.findUnique({
            where: { id: refundId },
            include: {
                payment: true,
            },
        });

        if (!current) {
            throw new AppError(404, "Refund request not found");
        }

        if (current.status !== "APPROVED") {
            throw new AppError(
                409,
                "Only approved refunds can be processed",
            );
        }

        if (!current.payment) {
            throw new AppError(400, "Payment record not found");
        }

        if (current.payment.provider !== "SSLCOMMERZ") {
            throw new AppError(400, "Unsupported refund provider");
        }

        const updated = await tx.refund.updateMany({
            where: {
                id: refundId,
                status: "APPROVED",
            },
            data: {
                status: "PROCESSING",
                reviewedById: adminId,
            },
        });

        if (updated.count !== 1) {
            throw new AppError(409, "Refund is already being processed");
        }

        return current;
    });

    try {
        if (!config.sslcommerz_store_id || !config.sslcommerz_store_password) {
            throw new AppError(
                500,
                "SSLCommerz credentials are not configured",
            );
        }

        const gatewayResponse =
            refund.payment?.gatewayResponse as Record<string, unknown> | null;

        const bankTransactionId = gatewayResponse?.bank_tran_id;

        if (
            typeof bankTransactionId !== "string" ||
            !bankTransactionId
        ) {
            throw new AppError(
                400,
                "Bank transaction ID is missing from payment record",
            );
        }

        const refundTransactionId = getRefundTransactionId(refund.id);

        const result = await callRefundGateway({
            bank_tran_id: bankTransactionId,
            refund_trans_id: refundTransactionId,
            store_id: config.sslcommerz_store_id,
            store_passwd: config.sslcommerz_store_password,
            refund_amount: new Prisma.Decimal(refund.amount).toFixed(2),
            refund_remarks: refund.reason.slice(0, 255),
            refe_id: refund.id,
            format: "json",
        });

        if (result.APIConnect !== "DONE") {
            throw new AppError(
                502,
                result.errorReason || "SSLCommerz refund authentication failed",
            );
        }

        if (
            result.status !== "success" &&
            result.status !== "processing"
        ) {
            throw new AppError(
                400,
                result.errorReason || "SSLCommerz could not initiate refund",
            );
        }

        if (!result.refund_ref_id) {
            throw new AppError(
                502,
                "SSLCommerz did not return a refund reference ID",
            );
        }

        return await prisma.refund.update({
            where: { id: refund.id },
            data: {
                gatewayRefundId: result.refund_ref_id,
            },
        });
    } catch (error) {
        // Keep PROCESSING if the request outcome is uncertain.
        // This prevents an unsafe second refund request.
        throw error;
    }
};


const queryGatewayRefundStatus = async (refundId: string) => {
    if (
        !config.sslcommerz_store_id ||
        !config.sslcommerz_store_password
    ) {
        throw new AppError(500, "SSLCommerz credentials are not configured");
    }

    const refund = await prisma.refund.findUnique({
        where: { id: refundId },
        include: { payment: true },
    });

    if (!refund) {
        throw new AppError(404, "Refund request not found");
    }

    if (!refund.gatewayRefundId) {
        throw new AppError(400, "Gateway refund reference ID not found");
    }

    const result = await callRefundGateway({
        refund_ref_id: refund.gatewayRefundId,
        store_id: config.sslcommerz_store_id,
        store_passwd: config.sslcommerz_store_password,
        format: "json",
    });

    if (result.APIConnect !== "DONE") {
        throw new AppError(502, "SSLCommerz refund status query failed");
    }

    if (result.refund_ref_id !== refund.gatewayRefundId) {
        throw new AppError(400, "Refund reference ID mismatch");
    }

    const gatewayStatus = result.status?.toLowerCase();

    if (gatewayStatus === "processing") {
        return {
            message: "Refund is still being processed by SSLCommerz",
            status: "PROCESSING",
            refund,
        };
    }

    if (gatewayStatus !== "refunded") {
        return {
            message:
                result.errorReason ||
                "Refund status requires further verification",
            status: gatewayStatus || "UNKNOWN",
            refund,
        };
    }

    const completedRefund = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`
            SELECT id FROM "refunds"
            WHERE id = ${refundId}::uuid
            FOR UPDATE
        `;

        const currentRefund = await tx.refund.findUnique({
            where: { id: refundId },
            include: { payment: true },
        });

        if (!currentRefund) {
            throw new AppError(404, "Refund request not found");
        }

        if (currentRefund.status === "COMPLETED") {
            return currentRefund;
        }

        if (currentRefund.status !== "PROCESSING") {
            throw new AppError(
                409,
                "Refund is not in processing state",
            );
        }

        if (!currentRefund.payment) {
            throw new AppError(400, "Payment record not found");
        }

        const updatedRefund = await tx.refund.update({
            where: { id: refundId },
            data: {
                status: "COMPLETED",
                processedAt: new Date(),
            },
        });

        const completedTotal = await tx.refund.aggregate({
            where: {
                paymentId: currentRefund.paymentId,
                status: "COMPLETED",
            },
            _sum: { amount: true },
        });

        const totalRefunded = new Prisma.Decimal(
            completedTotal._sum.amount ?? 0,
        );

        const paymentAmount = new Prisma.Decimal(
            currentRefund.payment.amount,
        );

        if (totalRefunded.greaterThan(paymentAmount)) {
            throw new AppError(
                409,
                "Total refunded amount exceeds original payment",
            );
        }

        const fullyRefunded = totalRefunded.equals(paymentAmount);

        await tx.payment.update({
            where: { id: currentRefund.paymentId! },
            data: {
                status: fullyRefunded
                    ? "REFUNDED"
                    : "PARTIALLY_REFUNDED",
                refundedAt: fullyRefunded ? new Date() : null,
            },
        });

        await tx.booking.update({
            where: { id: currentRefund.bookingId },
            data: {
                status: fullyRefunded
                    ? "REFUNDED"
                    : "PARTIALLY_REFUNDED",
            },
        });

        if (fullyRefunded) {
            // Refunded tickets must not work at the gate, and their seats go back on sale.
            await tx.ticket.updateMany({
                where: { bookingId: currentRefund.bookingId, status: "VALID" },
                data: { status: "REFUNDED" },
            });

            const items = await tx.bookingItem.findMany({
                where: { bookingId: currentRefund.bookingId },
                orderBy: { ticketTypeId: "asc" },
            });

            for (const item of items) {
                await tx.ticketType.updateMany({
                    where: {
                        id: item.ticketTypeId,
                        soldQuantity: { gte: item.quantity },
                    },
                    data: { soldQuantity: { decrement: item.quantity } },
                });
            }
        }

        return updatedRefund;
    });

    const refundedBooking = await prisma.booking.findUnique({
        where: { id: completedRefund.bookingId },
        select: { eventId: true, items: { select: { ticketTypeId: true } } },
    });

    if (refundedBooking) {
        await emitInventoryUpdate(
            refundedBooking.eventId,
            refundedBooking.items,
        );
    }

    return {
        message: "Refund successfully verified with SSLCommerz",
        status: "COMPLETED",
        refund: completedRefund,
    };
};



export const RefundService = {
    requestRefund,
    getMyRefunds,
    getRefundDetails,
    getAllRefunds,
    reviewRefund,
    initiateGatewayRefund,
    queryGatewayRefundStatus
};
