
import { randomBytes } from "node:crypto";
import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import config from "../../config";
import { AppError } from "../../errors/AppError";
import { emitInventoryUpdate } from "../booking/booking.service";
import { ticketService } from "../ticket/ticket.service";
import type { IInitiatePaymentPayload } from "./payment.interface";
import { createHash, timingSafeEqual } from "node:crypto";
import type {
    ISSLCOMMERZCallbackPayload,
    ISSLCOMMERZValidationResponse,
} from "./payment.interface";
import httpStatus from "http-status";

const getGatewayBaseUrl = () =>
    config.sslcommerz_is_live
        ? "https://securepay.sslcommerz.com"
        : "https://sandbox.sslcommerz.com";

const getCallbackUrls = () => ({
    success: `${config.backend_url}/api/v1/payments/success`,
    fail: `${config.backend_url}/api/v1/payments/fail`,
    cancel: `${config.backend_url}/api/v1/payments/cancel`,
    ipn: `${config.backend_url}/api/v1/payments/ipn`,
});

const generateTransactionId = () =>
    `ES${Date.now()}${randomBytes(5).toString("hex").toUpperCase()}`;

const initiatePayment = async (
    attendeeId: string,
    payload: IInitiatePaymentPayload,
) => {
    if (!config.sslcommerz_store_id || !config.sslcommerz_store_password) {
        throw new AppError(
            500,
            "SSLCommerz credentials are not configured",
        );
    }

    const booking = await prisma.booking.findFirst({
        where: {
            id: payload.bookingId,
            attendeeId,
        },
        include: {
            attendee: true,
            event: true,
            items: true,
            payments: {
                where: {
                    status: {
                        in: ["INITIATED", "PENDING", "SUCCEEDED"],
                    },
                },
                orderBy: {
                    createdAt: "desc",
                },
                take: 1,
            },
        },
    });

    if (!booking) {
        throw new AppError(404, "Booking not found");
    }

    
const existingSuccessfulPayment = booking.payments.find(
    (payment) => payment.status === "SUCCEEDED",
);

if (existingSuccessfulPayment) {
    throw new AppError(
        httpStatus.CONFLICT,
        "This booking has already been paid",
    );
}

if (booking.status !== "PENDING") {
    throw new AppError(
        httpStatus.BAD_REQUEST,
        "Only pending bookings can be paid",
    );
}


    if (!booking.reservedUntil || booking.reservedUntil <= new Date()) {
        throw new AppError(
            400,
            "Booking reservation has expired. Please create a new booking.",
        );
    }

    if (booking.totalAmount.lessThan(10)) {
        throw new AppError(
            400,
            "Minimum SSLCommerz payment amount is 10 BDT",
        );
    }

    if (booking.totalAmount.greaterThan(500000)) {
        throw new AppError(
            400,
            "Maximum SSLCommerz payment amount is 500000 BDT",
        );
    }

    const existingPayment = booking.payments[0];

    if (existingPayment?.status === "SUCCEEDED") {
        throw new AppError(409, "This booking has already been paid");
    }

    if (
        existingPayment?.status === "INITIATED" ||
        existingPayment?.status === "PENDING"
    ) {
        if (existingPayment.checkoutUrl) {
            return {
                paymentId: existingPayment.id,
                transactionId: existingPayment.transactionId,
                checkoutUrl: existingPayment.checkoutUrl,
                amount: existingPayment.amount,
                currency: existingPayment.currency,
                reused: true,
            };
        }
    }

    const transactionId = generateTransactionId();
    const amount = booking.totalAmount.toFixed(2);
    const callbackUrls = getCallbackUrls();

    const payment = await prisma.payment.create({
        data: {
            bookingId: booking.id,
            provider: "SSLCOMMERZ",
            status: "INITIATED",
            amount: booking.totalAmount,
            currency: booking.currency,
            transactionId,
        },
    });

    const formData = new URLSearchParams();

    const sessionPayload: Record<string, string> = {
        store_id: config.sslcommerz_store_id,
        store_passwd: config.sslcommerz_store_password,
        total_amount: amount,
        currency: booking.currency,
        tran_id: transactionId,

        success_url: callbackUrls.success,
        fail_url: callbackUrls.fail,
        cancel_url: callbackUrls.cancel,
        ipn_url: callbackUrls.ipn,

        cus_name: booking.attendee.name,
        cus_email: booking.attendee.email,
        cus_phone: booking.attendee.phone || "01700000000",

        cus_add1: booking.event.address || "Not provided",
        cus_city: booking.event.city || "Dhaka",
        cus_country: booking.event.country || "Bangladesh",

        shipping_method: "NO",
        product_name: booking.event.title,
        product_category: "Event Ticket",
        product_profile: "general",

        num_of_item: String(
            booking.items.reduce((total, item) => total + item.quantity, 0),
        ),

        emi_option: "0",
    };

    for (const [key, value] of Object.entries(sessionPayload)) {
        formData.append(key, value);
    }

    try {
        const response = await fetch(
            `${getGatewayBaseUrl()}/gwprocess/v4/api.php`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/x-www-form-urlencoded",
                },
                body: formData.toString(),
                signal: AbortSignal.timeout(20000),
            },
        );

        if (!response.ok) {
            throw new Error(
                `SSLCommerz session API returned HTTP ${response.status}`,
            );
        }

        const gatewayResponse = await response.json() as {
            status?: string;
            failedreason?: string;
            sessionkey?: string;
            GatewayPageURL?: string;
            redirectGatewayURL?: string;
        };

        const checkoutUrl = gatewayResponse.GatewayPageURL;

        if (
            gatewayResponse.status !== "SUCCESS" ||
            !checkoutUrl ||
            !gatewayResponse.sessionkey
        ) {
            throw new Error(
                gatewayResponse.failedreason ||
                "Could not create SSLCommerz payment session",
            );
        }

        const updatedPayment = await prisma.payment.update({
            where: {
                id: payment.id,
            },
            data: {
                status: "PENDING",
                gatewaySessionId: gatewayResponse.sessionkey,
                checkoutUrl,
                gatewayResponse: {
                    status: gatewayResponse.status,
                    sessionkey: gatewayResponse.sessionkey,
                    hasCheckoutUrl: true,
                },
            },
        });

        return {
            paymentId: updatedPayment.id,
            transactionId: updatedPayment.transactionId,
            checkoutUrl: updatedPayment.checkoutUrl,
            amount: updatedPayment.amount,
            currency: updatedPayment.currency,
            reused: false,
        };
    } catch (error) {
        await prisma.payment.update({
            where: {
                id: payment.id,
            },
            data: {
                status: "FAILED",
                failedAt: new Date(),
                gatewayResponse: {
                    error: "Payment session initialization failed",
                },
            },
        });

        if (error instanceof AppError) {
            throw error;
        }

        throw new AppError(
            502,
            error instanceof Error
                ? error.message
                : "SSLCommerz payment initialization failed",
        );
    }
};


const verifyGatewaySignature = (
    payload: Record<string, unknown>,
) => {
    const verifySign = payload.verify_sign;
    const verifyKey = payload.verify_key;

    if (
        typeof verifySign !== "string" ||
        typeof verifyKey !== "string" ||
        !config.sslcommerz_store_password
    ) {
        return false;
    }

    const keys = verifyKey.split(",").filter(Boolean);

    if (!keys.length || keys.some((key) => key === "store_passwd")) {
        return false;
    }

    const values: Record<string, string> = {};

    for (const key of keys) {
        const value = payload[key];

        if (value === undefined || value === null) {
            return false;
        }

        values[key] = String(value);
    }

    values.store_passwd = createHash("md5")
        .update(config.sslcommerz_store_password)
        .digest("hex");

    const serialized = Object.keys(values)
        .sort()
        .map((key) => `${key}=${values[key]}`)
        .join("&");

    const expected = createHash("md5")
        .update(serialized)
        .digest("hex");

    const receivedBuffer = Buffer.from(verifySign.toLowerCase());
    const expectedBuffer = Buffer.from(expected);

    return (
        receivedBuffer.length === expectedBuffer.length &&
        timingSafeEqual(receivedBuffer, expectedBuffer)
    );
};

const validateGatewayTransaction = async (
    valId: string,
): Promise<ISSLCOMMERZValidationResponse> => {
    if (!config.sslcommerz_store_id || !config.sslcommerz_store_password) {
        throw new AppError(500, "SSLCommerz credentials are not configured");
    }

    const params = new URLSearchParams({
        val_id: valId,
        store_id: config.sslcommerz_store_id,
        store_passwd: config.sslcommerz_store_password,
        format: "json",
    });

    const response = await fetch(
        `${getGatewayBaseUrl()}/validator/api/validationserverAPI.php?${params}`,
        {
            method: "GET",
            signal: AbortSignal.timeout(20000),
        },
    );

    if (!response.ok) {
        throw new AppError(502, "SSLCommerz validation service is unavailable");
    }

    return await response.json() as ISSLCOMMERZValidationResponse;
};

const getSafeGatewayPayload = (
    payload: Record<string, unknown>,
) => {
    const allowedFields = [
        "status",
        "tran_id",
        "val_id",
        "amount",
        "currency",
        "bank_tran_id",
        "card_type",
        "risk_level",
        "risk_title",
    ];

    return Object.fromEntries(
        allowedFields
            .filter((key) => payload[key] !== undefined)
            .map((key) => [key, String(payload[key])]),
    );
};


const processGatewayCallback = async (
    payload: ISSLCOMMERZCallbackPayload,
) => {
    const rawPayload = payload as Record<string, unknown>;

    if (!verifyGatewaySignature(rawPayload)) {
        throw new AppError(400, "Invalid SSLCommerz callback signature");
    }

    const transactionId = payload.tran_id;
    const incomingStatus = String(payload.status || "").toUpperCase();

    const payment = await prisma.payment.findFirst({
        where: {
            transactionId,
            provider: "SSLCOMMERZ",
        },
        include: {
            booking: {
                include: {
                    items: true,
                },
            },
        },
    });

    if (!payment) {
        throw new AppError(404, "Payment transaction not found");
    }

    const eventId = `${transactionId}:${payload.val_id || incomingStatus}`;

    // Save a sanitized webhook event (or reclaim a previously FAILED webhook for retry).
    let retriedFailedWebhook = false;

    try {
        await prisma.paymentWebhook.create({
            data: {
                provider: "SSLCOMMERZ",
                providerEventId: eventId,
                status: "PROCESSING",
                payload: getSafeGatewayPayload(rawPayload),
            },
        });
    } catch (error) {
        if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === "P2002"
        ) {
            const existingWebhook = await prisma.paymentWebhook.findUnique({
                where: {
                    provider_providerEventId: {
                        provider: "SSLCOMMERZ",
                        providerEventId: eventId,
                    },
                },
            });

            if (existingWebhook?.status !== "FAILED") {
                return {
                    message: "Callback already processed",
                    duplicate: true,
                };
            }

            const claimedRetry = await prisma.paymentWebhook.updateMany({
                where: {
                    id: existingWebhook.id,
                    status: "FAILED",
                },
                data: {
                    status: "PROCESSING",
                    failureReason: null,
                },
            });

            if (claimedRetry.count !== 1) {
                return {
                    message: "Callback already processed",
                    duplicate: true,
                };
            }

            retriedFailedWebhook = true;
        } else {
            throw error;
        }
    }

    try {
        // Successful transactions must be validated server-to-server.
        if (incomingStatus === "VALID" || incomingStatus === "VALIDATED") {
            if (!payload.val_id) {
                throw new AppError(400, "SSLCommerz validation ID is missing");
            }

            const validation = await validateGatewayTransaction(payload.val_id);

            const validStatus =
                validation.status === "VALID" ||
                validation.status === "VALIDATED";

            const validAmount =
                typeof validation.amount === "string" &&
                new Prisma.Decimal(validation.amount).equals(payment.amount);

            const validCurrency =
                validation.currency?.toUpperCase() === payment.currency;

            const validTransaction =
                validation.tran_id === payment.transactionId;

            const validValidationId =
                validation.val_id === payload.val_id;

            if (
                !validStatus ||
                !validAmount ||
                !validCurrency ||
                !validTransaction ||
                !validValidationId
            ) {
                throw new AppError(
                    400,
                    "SSLCommerz transaction validation failed",
                );
            }

            // Risky transactions must not automatically issue tickets.
            if (validation.risk_level === "1") {
                await prisma.paymentWebhook.update({
                    where: {
                        provider_providerEventId: {
                            provider: "SSLCOMMERZ",
                            providerEventId: eventId,
                        },
                    },
                    data: {
                        status: "PROCESSED",
                        processedAt: new Date(),
                    },
                });

                return {
                    message: "Payment requires manual risk review",
                    duplicate: false,
                    requiresReview: true,
                };
            }

            let bookingConfirmedNow = false;
            let needsTicketRecovery = false;

            await prisma.$transaction(async (tx) => {
                const currentPayment = await tx.payment.findUnique({
                    where: { id: payment.id },
                    include: {
                        booking: {
                            include: {
                                items: true,
                                tickets: {
                                    select: {
                                        id: true,
                                    },
                                },
                            },
                        },
                    },
                });

                if (!currentPayment) {
                    throw new AppError(404, "Payment not found");
                }

                if (currentPayment.status === "SUCCEEDED") {
                    const totalSeats = currentPayment.booking.items.reduce(
                        (total, item) => total + item.quantity,
                        0,
                    );

                    if (
                        currentPayment.booking.status === "CONFIRMED" &&
                        currentPayment.booking.tickets.length < totalSeats
                    ) {
                        needsTicketRecovery = true;
                    }

                    return;
                }

                if (
                    currentPayment.status === "FAILED" ||
                    currentPayment.status === "CANCELLED" ||
                    currentPayment.status === "REFUNDED"
                ) {
                    throw new AppError(
                        409,
                        "Payment is already in a final state",
                    );
                }

                const now = new Date();

                const bookingCanBeConfirmed =
                    currentPayment.booking.status === "PENDING" &&
                    currentPayment.booking.reservedUntil !== null &&
                    currentPayment.booking.reservedUntil > now;

                await tx.payment.update({
                    where: { id: currentPayment.id },
                    data: {
                        status: "SUCCEEDED",
                        paidAt: now,
                        paymentMethod: payload.card_type || null,
                        gatewayPaymentId: validation.val_id || null,
                        gatewayResponse: getSafeGatewayPayload(
                            validation as Record<string, unknown>,
                        ),
                    },
                });

                if (bookingCanBeConfirmed) {
                    const updatedBooking = await tx.booking.updateMany({
                        where: {
                            id: currentPayment.bookingId,
                            status: "PENDING",
                            reservedUntil: { gt: now },
                        },
                        data: {
                            status: "CONFIRMED",
                            confirmedAt: now,
                        },
                    });

                    if (updatedBooking.count !== 1) {
                        throw new AppError(
                            409,
                            "Booking status changed during payment confirmation",
                        );
                    }

                    const sortedItems = [
                        ...currentPayment.booking.items,
                    ].sort((a, b) =>
                        a.ticketTypeId.localeCompare(b.ticketTypeId),
                    );

                    for (const item of sortedItems) {
                        const updatedRows = await tx.$executeRaw`
                            UPDATE "ticket_types"
                            SET
                                "reserved_quantity" = "reserved_quantity" - ${item.quantity},
                                "sold_quantity" = "sold_quantity" + ${item.quantity},
                                "updated_at" = NOW()
                            WHERE
                                "id" = ${item.ticketTypeId}::uuid
                                AND "reserved_quantity" >= ${item.quantity}
                        `;

                        if (updatedRows !== 1) {
                            throw new AppError(
                                409,
                                "Could not confirm reserved ticket stock",
                            );
                        }
                    }

                    bookingConfirmedNow = true;
                }
            });

            await emitInventoryUpdate(
                payment.booking.eventId,
                payment.booking.items,
            );
            if (bookingConfirmedNow || needsTicketRecovery) {
                await ticketService.generateTickets(payment.bookingId);

                if (bookingConfirmedNow || retriedFailedWebhook) {
                    void ticketService
                        .sendBookingTicketsEmail(payment.bookingId)
                        .catch((emailError) => {
                            console.error(
                                `Async ticket email delivery failed for booking ${payment.bookingId}:`,
                                emailError,
                            );
                        });
                }
            }
        } else if (
            ["FAILED", "CANCELLED", "EXPIRED", "UNATTEMPTED"].includes(
                incomingStatus,
            )
        ) {
            await prisma.payment.updateMany({
                where: {
                    id: payment.id,
                    status: {
                        in: ["INITIATED", "PENDING"],
                    },
                },
                data: {
                    status:
                        incomingStatus === "CANCELLED"
                            ? "CANCELLED"
                            : "FAILED",
                    failedAt: new Date(),
                    gatewayResponse: getSafeGatewayPayload(rawPayload),
                },
            });
        } else {
            throw new AppError(400, "Unsupported SSLCommerz transaction status");
        }

        await prisma.paymentWebhook.update({
            where: {
                provider_providerEventId: {
                    provider: "SSLCOMMERZ",
                    providerEventId: eventId,
                },
            },
            data: {
                status: "PROCESSED",
                processedAt: new Date(),
            },
        });

        return {
            message: "Payment callback processed successfully",
            duplicate: false,
        };
    } catch (error) {
        await prisma.paymentWebhook.update({
            where: {
                provider_providerEventId: {
                    provider: "SSLCOMMERZ",
                    providerEventId: eventId,
                },
            },
            data: {
                status: "FAILED",
                failureReason:
                    error instanceof Error
                        ? error.message
                        : "Payment callback processing failed",
            },
        });

        throw error;
    }
};



const getPaymentDetails = async (
    paymentId: string,
    userId: string,
    userRole: string,
) => {
    const payment = await prisma.payment.findUnique({
        where: {
            id: paymentId,
        },
        include: {
            booking: {
                select: {
                    id: true,
                    bookingNumber: true,
                    attendeeId: true,
                    status: true,
                    totalAmount: true,
                    currency: true,
                    event: {
                        select: {
                            title: true,
                            startAt: true,
                        },
                    },
                },
            },
        },
    });

    if (!payment) {
        throw new AppError(404, "Payment not found");
    }

    const isAdmin =
        userRole === "ADMIN" ||
        userRole === "SUPER_ADMIN";

    if (!isAdmin && payment.booking.attendeeId !== userId) {
        throw new AppError(
            403,
            "You are not allowed to access this payment",
        );
    }

    return payment;
};

export const PaymentService = {
    initiatePayment,
    getPaymentDetails,
    processGatewayCallback,
};
