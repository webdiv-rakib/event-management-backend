
import { randomBytes } from "node:crypto";
import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { emitToEvent } from "../../lib/socket";
import { AppError } from "../../errors/AppError";
import type {
    IBookingQuery,
    ICreateBookingPayload,
} from "./booking.interface";

const RESERVATION_MINUTES = 10;
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;



const calculateBookingDiscount = (
    promoCode: {
        discountType: string;
        discountValue: Prisma.Decimal;
        maxDiscountAmount: Prisma.Decimal | null;
    },
    subtotal: Prisma.Decimal,
) => {
    let discount = promoCode.discountType === "PERCENTAGE"
        ? subtotal.mul(promoCode.discountValue).div(100)
        : promoCode.discountValue;

    if (
        promoCode.maxDiscountAmount &&
        discount.greaterThan(promoCode.maxDiscountAmount)
    ) {
        discount = promoCode.maxDiscountAmount;
    }

    if (discount.greaterThan(subtotal)) {
        discount = subtotal;
    }

    return discount.toDecimalPlaces(2);
};

const reservePromoCode = async (
    tx: Prisma.TransactionClient,
    attendeeId: string,
    event: {
        id: string;
        organizationId: string | null;
    },
    subtotal: Prisma.Decimal,
    code?: string,
) => {
    if (!code) {
        return {
            promoCodeId: null,
            discountAmount: new Prisma.Decimal(0),
            totalAmount: subtotal,
        };
    }

    const normalizedCode = code.trim().toUpperCase();

    let promoCode = await tx.promoCode.findUnique({
        where: { code: normalizedCode },
    });

    if (!promoCode) {
        throw new AppError(400, "Invalid promo code");
    }

    // Serialize concurrent usage attempts for this promo code.
    await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(
            hashtext(${`promo:${promoCode.id}`})
        )
    `;

    // Re-read after acquiring the lock.
    promoCode = await tx.promoCode.findUnique({
        where: { id: promoCode.id },
    });

    if (!promoCode || promoCode.status !== "ACTIVE") {
        throw new AppError(400, "Promo code is inactive");
    }

    const now = new Date();

    if (
        promoCode.eventId &&
        promoCode.eventId !== event.id
    ) {
        throw new AppError(400, "Promo code is not valid for this event");
    }

    if (
        !event.organizationId ||
        promoCode.organizationId !== event.organizationId
    ) {
        throw new AppError(400, "Promo code is not valid for this event");
    }

    if (promoCode.startsAt && promoCode.startsAt > now) {
        throw new AppError(400, "Promo code is not active yet");
    }

    if (promoCode.expiresAt && promoCode.expiresAt <= now) {
        throw new AppError(400, "Promo code has expired");
    }

    if (subtotal.lessThan(promoCode.minOrderAmount)) {
        throw new AppError(
            400,
            `Minimum order amount is ${promoCode.minOrderAmount.toString()}`,
        );
    }

    if (
        promoCode.usageLimit !== null &&
        promoCode.usedCount >= promoCode.usageLimit
    ) {
        throw new AppError(400, "Promo code usage limit reached");
    }

    if (promoCode.perUserLimit !== null) {
        const userUsageCount = await tx.promoCodeUsage.count({
            where: {
                promoCodeId: promoCode.id,
                userId: attendeeId,
            },
        });

        if (userUsageCount >= promoCode.perUserLimit) {
            throw new AppError(
                400,
                "You have reached the usage limit for this promo code",
            );
        }
    }

    // Increment only if the code is still active and has capacity.
    const updated = await tx.promoCode.updateMany({
        where: {
            id: promoCode.id,
            status: "ACTIVE",
            ...(promoCode.usageLimit !== null
                ? { usedCount: { lt: promoCode.usageLimit } }
                : {}),
        },
        data: {
            usedCount: { increment: 1 },
        },
    });

    if (updated.count !== 1) {
        throw new AppError(409, "Promo code usage limit reached");
    }

    const discountAmount = calculateBookingDiscount(
        promoCode,
        subtotal,
    );

    return {
        promoCodeId: promoCode.id,
        discountAmount,
        totalAmount: subtotal.sub(discountAmount),
    };
};

const releasePromoCodeUsage = async (
    tx: Prisma.TransactionClient,
    bookingId: string,
) => {
    const usage = await tx.promoCodeUsage.findUnique({
        where: { bookingId },
    });

    if (!usage) return;

    // Serialize usage release with new reservations.
    await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(
            hashtext(${`promo:${usage.promoCodeId}`})
        )
    `;

    await tx.promoCodeUsage.delete({
        where: { bookingId },
    });

    const updated = await tx.promoCode.updateMany({
        where: {
            id: usage.promoCodeId,
            usedCount: { gt: 0 },
        },
        data: {
            usedCount: { decrement: 1 },
        },
    });

    if (updated.count !== 1) {
        throw new AppError(
            409,
            "Could not release promo code usage.",
        );
    }
};


// ---------------- CREATE BOOKING ----------------

const createBooking = async (
    attendeeId: string,
    payload: ICreateBookingPayload,
    idempotencyKey: string,
) => {
    const now = new Date();

    try {
        const createdBooking = await prisma.$transaction(async (tx) => {

            // Same user + same event requests run one at a time
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${attendeeId}:${payload.eventId}`}))`;
            // Check duplicate request
            const existingBooking = await tx.booking.findUnique({
                where: { idempotencyKey },
                include: {
                    items: true,
                    promoCode: { select: { code: true } }
                },
            });

            if (existingBooking) {
                if (existingBooking.attendeeId !== attendeeId) {
                    throw new AppError(409, "Idempotency key already used");
                }

                const sameItems =
                    existingBooking.eventId === payload.eventId &&
                    existingBooking.items.length === payload.items.length &&
                    payload.items.every((item) =>
                        existingBooking.items.some(
                            (existing) =>
                                existing.ticketTypeId === item.ticketTypeId &&
                                existing.quantity === item.quantity,
                        ),
                    );

                if (!sameItems) {
                    throw new AppError(
                        409,
                        "Idempotency key was already used with a different request",
                    );
                }

                const samePromoCode =
                    (existingBooking.promoCode?.code ?? null) ===
                    (payload.promoCode?.trim().toUpperCase() || null);

                if (!samePromoCode) {
                    throw new AppError(
                        409,
                        "Idempotency key was already used with a different promo code",
                    );
                }

                return existingBooking;
            }

            const activeBooking = await tx.booking.findFirst({
                where: {
                    attendeeId,
                    eventId: payload.eventId,
                    status: "PENDING",
                    reservedUntil: { gt: now },
                },
                select: { bookingNumber: true },
            });

            if (activeBooking) {
                throw new AppError(
                    409,
                    `You already have a pending booking (${activeBooking.bookingNumber}). Complete or cancel it first.`,
                );
            }

            // Validate Event
            const event = await tx.event.findUnique({
                where: { id: payload.eventId },
                select: {
                    id: true,
                    organizationId: true,
                    status: true,
                    startAt: true,
                },
            });

            if (!event) {
                throw new AppError(404, "Event not found");
            }

            if (event.status !== "PUBLISHED") {
                throw new AppError(400, "Event is not available for booking");
            }

            if (event.startAt <= now) {
                throw new AppError(400, "Event has already started");
            }

            // Fetch Ticket Types
            const ticketTypeIds = payload.items.map(
                (item) => item.ticketTypeId,
            );

            const ticketTypes = await tx.ticketType.findMany({
                where: {
                    id: { in: ticketTypeIds },
                    eventId: payload.eventId,
                    status: "ACTIVE",
                },
            });

            if (ticketTypes.length !== ticketTypeIds.length) {
                throw new AppError(
                    400,
                    "One or more ticket types are invalid or inactive",
                );
            }

            const ticketTypeMap = new Map(
                ticketTypes.map((ticket) => [ticket.id, ticket]),
            );

            // Validate quantity and calculate price
            let subtotal = new Prisma.Decimal(0);

            const bookingItems = payload.items.map((item) => {
                const ticketType = ticketTypeMap.get(item.ticketTypeId);

                if (!ticketType) {
                    throw new AppError(400, "Invalid ticket type");
                }

                if (
                    item.quantity < ticketType.minPerBooking ||
                    item.quantity > ticketType.maxPerBooking
                ) {
                    throw new AppError(
                        400,
                        `Quantity for ${ticketType.name} must be between ${ticketType.minPerBooking} and ${ticketType.maxPerBooking}`,
                    );
                }

                if (
                    ticketType.saleStartsAt &&
                    ticketType.saleStartsAt > now
                ) {
                    throw new AppError(
                        400,
                        `${ticketType.name} sales have not started`,
                    );
                }

                if (
                    ticketType.saleEndsAt &&
                    ticketType.saleEndsAt <= now
                ) {
                    throw new AppError(
                        400,
                        `${ticketType.name} sales have ended`,
                    );
                }

                const unitPrice = ticketType.price;
                const itemSubtotal = unitPrice.mul(item.quantity);

                subtotal = subtotal.add(itemSubtotal);

                return {
                    ticketTypeId: ticketType.id,
                    ticketTypeName: ticketType.name,
                    unitPrice,
                    quantity: item.quantity,
                    subtotal: itemSubtotal,
                };
            });



            // Atomic stock reservation
            const sortedItems = [...bookingItems].sort((a, b) =>
                a.ticketTypeId.localeCompare(b.ticketTypeId),
            );

            for (const item of sortedItems) {
                const updatedRows = await tx.$executeRaw`
                    UPDATE "ticket_types"
                    SET
                        "reserved_quantity" = "reserved_quantity" + ${item.quantity},
                        "updated_at" = NOW()
                    WHERE
                        "id" = ${item.ticketTypeId}::uuid
                        AND "status" = 'ACTIVE'
                        AND (
                            "total_quantity" - "sold_quantity" - "reserved_quantity"
                        ) >= ${item.quantity}
                `;

                if (updatedRows !== 1) {
                    throw new AppError(
                        409,
                        "Insufficient ticket stock. Please try again.",
                    );
                }
            }

            const promoResult = await reservePromoCode(
                tx,
                attendeeId,
                {
                    id: event.id,
                    organizationId: event.organizationId,
                },
                subtotal,
                payload.promoCode,
            );

            const bookingNumber = `ES-${Date.now()}-${randomBytes(4)
                .toString("hex")
                .toUpperCase()}`;

            const reservedUntil = new Date(
                now.getTime() + RESERVATION_MINUTES * 60 * 1000,
            );

            const booking = await tx.booking.create({
                data: {
                    bookingNumber,
                    idempotencyKey,
                    attendeeId,
                    eventId: payload.eventId,
                    status: "PENDING",
                    subtotal,
                    promoCodeId: promoResult.promoCodeId,
                    discountAmount: promoResult.discountAmount,
                    totalAmount: promoResult.totalAmount,
                    reservedUntil,
                    attendeeNote: payload.attendeeNote,
                    items: {
                        create: bookingItems,
                    },
                },
                include: {
                    items: true,
                    promoCode: { select: { code: true } },
                    event: {
                        select: {
                            id: true,
                            title: true,
                            startAt: true,
                        },
                    },
                },
            });

            if (promoResult.promoCodeId) {
                await tx.promoCodeUsage.create({
                    data: {
                        promoCodeId: promoResult.promoCodeId,
                        bookingId: booking.id,
                        userId: attendeeId,
                        discountAmount: promoResult.discountAmount,
                    },
                });
            }


            return booking;


        });

        await emitInventoryUpdate(createdBooking.eventId, createdBooking.items);

        return createdBooking;

    } catch (error) {
        if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === "P2002"
        ) {
            const existing = await prisma.booking.findUnique({
                where: { idempotencyKey },
                include: {
                    items: true,
                    promoCode: { select: { code: true } }
                },
            });

            if (existing && existing.attendeeId === attendeeId) {
                const sameItems =
                    existing.eventId === payload.eventId &&
                    existing.items.length === payload.items.length &&
                    payload.items.every((item) =>
                        existing.items.some(
                            (saved) =>
                                saved.ticketTypeId === item.ticketTypeId &&
                                saved.quantity === item.quantity,
                        ),
                    );

                if (!sameItems) {
                    throw new AppError(
                        409,
                        "Idempotency key was already used with a different request",
                    );
                }

                const samePromoCode =
                    (existing.promoCode?.code ?? null) ===
                    (payload.promoCode?.trim().toUpperCase() || null);

                if (!samePromoCode) {
                    throw new AppError(
                        409,
                        "Idempotency key was already used with a different promo code",
                    );
                }

                return existing;
            }
        }

        throw error;
    }

};

// ---------------- MY BOOKINGS ----------------

const getMyBookings = async (
    attendeeId: string,
    query: IBookingQuery,
) => {
    const page = Math.max(Number(query.page) || DEFAULT_PAGE, 1);
    const limit = Math.min(
        Math.max(Number(query.limit) || DEFAULT_LIMIT, 1),
        MAX_LIMIT,
    );

    const where: Prisma.BookingWhereInput = {
        attendeeId,
        ...(query.status ? { status: query.status } : {}),
    };

    const [bookings, total] = await prisma.$transaction([
        prisma.booking.findMany({
            where,
            skip: (page - 1) * limit,
            take: limit,
            orderBy: { createdAt: "desc" },
            include: {
                event: {
                    select: {
                        id: true,
                        title: true,
                        slug: true,
                        bannerUrl: true,
                        startAt: true,
                        venueName: true,
                        city: true,
                    },
                },
                items: true,
            },
        }),
        prisma.booking.count({ where }),
    ]);

    return {
        bookings,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    };
};

// ---------------- BOOKING DETAILS ----------------

const getBookingDetails = async (
    attendeeId: string,
    bookingId: string,
) => {
    const booking = await prisma.booking.findFirst({
        where: {
            id: bookingId,
            attendeeId,
        },
        include: {
            event: true,
            items: true,
            payments: true,
            tickets: true,
        },
    });

    if (!booking) {
        throw new AppError(404, "Booking not found");
    }

    return booking;
};

// ---------------- RELEASE RESERVED STOCK ----------------

const releaseReservedStock = async (
    tx: Prisma.TransactionClient,
    items: {
        ticketTypeId: string;
        quantity: number;
    }[],
) => {
    const sortedItems = [...items].sort((a, b) =>
    a.ticketTypeId.localeCompare(b.ticketTypeId),
);

for (const item of sortedItems) {
        const updatedRows = await tx.$executeRaw`
            UPDATE "ticket_types"
            SET
                "reserved_quantity" = "reserved_quantity" - ${item.quantity},
                "updated_at" = NOW()
            WHERE
                "id" = ${item.ticketTypeId}::uuid
                AND "reserved_quantity" >= ${item.quantity}
        `;

        if (updatedRows !== 1) {
            throw new AppError(
                409,
                "Could not release reserved ticket stock. Please contact support.",
            );
        }
    }
};

// ---------------- REALTIME INVENTORY ----------------

// Call this after the transaction commits, so clients never see rolled back stock.
export const emitInventoryUpdate = async (
    eventId: string,
    items: { ticketTypeId: string }[],
): Promise<void> => {
    try {
        const ticketTypes = await prisma.ticketType.findMany({
            where: { id: { in: items.map((item) => item.ticketTypeId) } },
            select: {
                id: true,
                totalQuantity: true,
                soldQuantity: true,
                reservedQuantity: true,
            },
        });

        const updatedAt = new Date().toISOString();

        emitToEvent(
            eventId,
            "inventory:update",
            ticketTypes.map((ticketType) => ({
                eventId,
                ticketTypeId: ticketType.id,
                availableQuantity:
                    ticketType.totalQuantity -
                    ticketType.soldQuantity -
                    ticketType.reservedQuantity,
                reservedQuantity: ticketType.reservedQuantity,
                soldQuantity: ticketType.soldQuantity,
                updatedAt,
            })),
        );
    } catch (error) {
        console.error("Failed to emit inventory update:", error);
    }
};

// ---------------- CANCEL BOOKING ----------------

const cancelBooking = async (
    attendeeId: string,
    bookingId: string,
) => {
    const cancelledBooking = await prisma.$transaction(async (tx) => {
        const booking = await tx.booking.findFirst({
            where: {
                id: bookingId,
                attendeeId,
            },
            include: {
                items: true,
            },
        });

        if (!booking) {
            throw new AppError(404, "Booking not found");
        }

        if (booking.status !== "PENDING") {
            throw new AppError(
                400,
                "Only pending bookings can be cancelled",
            );
        }

        const updated = await tx.booking.updateMany({
            where: {
                id: bookingId,
                attendeeId,
                status: "PENDING",
            },
            data: {
                status: "CANCELLED",
                cancelledAt: new Date(),
            },
        });

        if (updated.count !== 1) {
            throw new AppError(
                409,
                "Booking status changed. Please refresh and try again.",
            );
        }

        await releaseReservedStock(tx, booking.items);

        await releasePromoCodeUsage(tx, booking.id);

        return tx.booking.findUnique({
            where: { id: bookingId },
            include: {
                items: true,
                event: {
                    select: {
                        id: true,
                        title: true,
                    },
                },
            },
        });
    });

    if (cancelledBooking) {
        await emitInventoryUpdate(
            cancelledBooking.eventId,
            cancelledBooking.items,
        );
    }

    return cancelledBooking;
};

// ---------------- EXPIRE BOOKINGS ----------------

const expirePendingBookings = async () => {
    const now = new Date();

    const expiredBookings = await prisma.booking.findMany({
        where: {
            status: "PENDING",
            reservedUntil: {
                lte: now,
            },
        },
        take: 100,
        orderBy: {
            reservedUntil: "asc",
        },
        include: {
            items: true,
        },
    });

    let expiredCount = 0;

    for (const booking of expiredBookings) {
        try {
            const wasExpired = await prisma.$transaction(async (tx) => {
                const updated = await tx.booking.updateMany({
                    where: {
                        id: booking.id,
                        status: "PENDING",
                        reservedUntil: {
                            lte: now,
                        },
                    },
                    data: {
                        status: "EXPIRED",
                        expiredAt: now,
                    },
                });

                // Another process may already have cancelled/expired it.
                if (updated.count !== 1) {
                    return false;
                }

                await releaseReservedStock(tx, booking.items);

                await releasePromoCodeUsage(tx, booking.id);

                return true;
            });

            if (wasExpired) {
                expiredCount++;
                await emitInventoryUpdate(booking.eventId, booking.items);
            }
        } catch (error) {
            console.error(
                `Failed to expire booking ${booking.bookingNumber}:`,
                error,
            );
        }
    }

    return expiredCount;
};

// ---------------- EXPORT ----------------

export const BookingService = {
    createBooking,
    getMyBookings,
    getBookingDetails,
    cancelBooking,
    expirePendingBookings,
};
