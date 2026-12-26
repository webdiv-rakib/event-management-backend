
import { Prisma } from "../../../generated/prisma/client";
import type {
    ICreatePromoCodePayload,
    IPromoCodeQuery,
    IUpdatePromoCodePayload,
} from "./promo-code.interface";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../errors/AppError";

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;

type Actor = {
    userId: string;
    role: string;
};

const isAdmin = (role: string) =>
    role === "ADMIN" || role === "SUPER_ADMIN";

// ---------------- ORGANIZATION ACCESS ----------------

const ensureOrganizationAccess = async (
    actor: Actor,
    organizationId: string,
) => {
    if (isAdmin(actor.role)) return;

    if (actor.role !== "ORGANIZER") {
        throw new AppError(403, "You cannot manage promo codes");
    }

    const organization = await prisma.organization.findFirst({
        where: {
            id: organizationId,
            status: "ACTIVE",
            deletedAt: null,
            OR: [
                { ownerId: actor.userId },
                {
                    members: {
                        some: {
                            userId: actor.userId,
                            status: "ACTIVE",
                            membershipRole: {
                                in: ["OWNER", "MANAGER"],
                            },
                        },
                    },
                },
            ],
        },
        select: { id: true },
    });

    if (!organization) {
        throw new AppError(
            403,
            "You do not have permission to manage this organization",
        );
    }
};

const ensurePromoCodeAccess = async (
    actor: Actor,
    promoCodeId: string,
) => {
    const promoCode = await prisma.promoCode.findUnique({
        where: { id: promoCodeId },
        select: {
            id: true,
            organizationId: true,
        },
    });

    if (!promoCode) {
        throw new AppError(404, "Promo code not found");
    }

    await ensureOrganizationAccess(actor, promoCode.organizationId);

    return promoCode;
};

// ---------------- DISCOUNT CALCULATION ----------------

const calculateDiscount = (
    promoCode: {
        discountType: string;
        discountValue: Prisma.Decimal;
        maxDiscountAmount: Prisma.Decimal | null;
    },
    amount: Prisma.Decimal,
) => {
    let discount: Prisma.Decimal;

    if (promoCode.discountType === "PERCENTAGE") {
        discount = amount
            .mul(promoCode.discountValue)
            .div(100);
    } else {
        discount = promoCode.discountValue;
    }

    if (
        promoCode.maxDiscountAmount &&
        discount.greaterThan(promoCode.maxDiscountAmount)
    ) {
        discount = promoCode.maxDiscountAmount;
    }

    if (discount.greaterThan(amount)) {
        discount = amount;
    }

    return discount.toDecimalPlaces(2);
};

// ---------------- VALIDATE PROMO CODE ----------------

const validatePromoCode = async (
    attendeeId: string,
    code: string,
    eventId: string,
    amount: number,
) => {
    const now = new Date();
    const normalizedCode = code.trim().toUpperCase();
    const orderAmount = new Prisma.Decimal(amount);

    const event = await prisma.event.findUnique({
        where: { id: eventId },
        select: {
            id: true,
            organizationId: true,
            status: true,
            startAt: true,
        },
    });

    if (!event || event.status !== "PUBLISHED" || event.startAt <= now) {
        throw new AppError(400, "Event is not available for booking");
    }

    const promoCode = await prisma.promoCode.findUnique({
        where: { code: normalizedCode },
    });

    if (!promoCode || promoCode.status !== "ACTIVE") {
        throw new AppError(400, "Invalid or inactive promo code");
    }

    if (promoCode.eventId && promoCode.eventId !== eventId) {
        throw new AppError(400, "Promo code is not valid for this event");
    }

    if (promoCode.organizationId !== event.organizationId) {
        throw new AppError(400, "Promo code is not valid for this event");
    }

    if (promoCode.startsAt && promoCode.startsAt > now) {
        throw new AppError(400, "Promo code is not active yet");
    }

    if (promoCode.expiresAt && promoCode.expiresAt <= now) {
        throw new AppError(400, "Promo code has expired");
    }

    if (
        promoCode.usageLimit !== null &&
        promoCode.usedCount >= promoCode.usageLimit
    ) {
        throw new AppError(400, "Promo code usage limit reached");
    }

    if (orderAmount.lessThan(promoCode.minOrderAmount)) {
        throw new AppError(
            400,
            `Minimum order amount is ${promoCode.minOrderAmount.toString()}`,
        );
    }

    if (promoCode.perUserLimit !== null) {
        const userUsageCount = await prisma.promoCodeUsage.count({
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

    const discountAmount = calculateDiscount(
        promoCode,
        orderAmount,
    );

    return {
        promoCodeId: promoCode.id,
        code: promoCode.code,
        discountType: promoCode.discountType,
        discountValue: promoCode.discountValue,
        subtotal: orderAmount,
        discountAmount,
        totalAmount: orderAmount.sub(discountAmount),
    };
};

// ---------------- CREATE PROMO CODE ----------------

const createPromoCode = async (
    actor: Actor,
    payload: ICreatePromoCodePayload,
) => {
    await ensureOrganizationAccess(actor, payload.organizationId);

    if (payload.eventId) {
        const event = await prisma.event.findFirst({
            where: {
                id: payload.eventId,
                organizationId: payload.organizationId,
            },
            select: { id: true },
        });

        if (!event) {
            throw new AppError(
                400,
                "Event does not belong to this organization",
            );
        }
    }

    if (payload.discountType === "PERCENTAGE" && payload.discountValue > 100) {
        throw new AppError(400, "Percentage discount cannot exceed 100");
    }

    try {
        return await prisma.promoCode.create({
            data: {
                organizationId: payload.organizationId,
                eventId: payload.eventId,
                code: payload.code,
                description: payload.description,
                discountType: payload.discountType,
                discountValue: new Prisma.Decimal(payload.discountValue),
                minOrderAmount: new Prisma.Decimal(
                    payload.minOrderAmount ?? 0,
                ),
                maxDiscountAmount:
                    payload.maxDiscountAmount === undefined
                        ? null
                        : new Prisma.Decimal(payload.maxDiscountAmount),
                usageLimit: payload.usageLimit,
                perUserLimit: payload.perUserLimit,
                startsAt: payload.startsAt
                    ? new Date(payload.startsAt)
                    : null,
                expiresAt: payload.expiresAt
                    ? new Date(payload.expiresAt)
                    : null,
            },
        });
    } catch (error) {
        if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === "P2002"
        ) {
            throw new AppError(409, "This promo code already exists");
        }
        throw error;
    }
};

// ---------------- GET ALL PROMO CODES ----------------

const getAllPromoCodes = async (
    actor: Actor,
    query: IPromoCodeQuery,
) => {
    await ensureOrganizationAccess(actor, query.organizationId);

    const page = Math.max(Number(query.page) || DEFAULT_PAGE, 1);
    const limit = Math.min(
        Math.max(Number(query.limit) || DEFAULT_LIMIT, 1),
        MAX_LIMIT,
    );

    const where: Prisma.PromoCodeWhereInput = {
        organizationId: query.organizationId,
        ...(query.status ? { status: query.status } : {}),
    };

    const [promoCodes, total] = await prisma.$transaction([
        prisma.promoCode.findMany({
            where,
            skip: (page - 1) * limit,
            take: limit,
            orderBy: { createdAt: "desc" },
        }),
        prisma.promoCode.count({ where }),
    ]);

    return {
        promoCodes,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    };
};

// ---------------- GET SINGLE PROMO CODE ----------------

const getPromoCodeById = async (
    actor: Actor,
    promoCodeId: string,
) => {
    const promoCode = await ensurePromoCodeAccess(actor, promoCodeId);

    return prisma.promoCode.findUnique({
        where: { id: promoCode.id },
        include: {
            _count: {
                select: { usages: true },
            },
        },
    });
};

// ---------------- UPDATE PROMO CODE ----------------

const updatePromoCode = async (
    actor: Actor,
    promoCodeId: string,
    payload: IUpdatePromoCodePayload,
) => {
    const promoCode = await ensurePromoCodeAccess(actor, promoCodeId);

    const current = await prisma.promoCode.findUniqueOrThrow({
        where: { id: promoCode.id },
    });

    const nextType = current.discountType;
    const nextValue = payload.discountValue ?? Number(current.discountValue);

    if (nextType === "PERCENTAGE" && nextValue > 100) {
        throw new AppError(400, "Percentage discount cannot exceed 100");
    }

    const startsAt =
        payload.startsAt === undefined
            ? current.startsAt
            : payload.startsAt === null
                ? null
                : new Date(payload.startsAt);

    const expiresAt =
        payload.expiresAt === undefined
            ? current.expiresAt
            : payload.expiresAt === null
                ? null
                : new Date(payload.expiresAt);

    if (startsAt && expiresAt && startsAt >= expiresAt) {
        throw new AppError(400, "Expiry must be after start date");
    }

    const nextUsageLimit =
        payload.usageLimit === undefined
            ? current.usageLimit
            : payload.usageLimit;

    if (
        nextUsageLimit !== null &&
        nextUsageLimit !== undefined &&
        nextUsageLimit < current.usedCount
    ) {
        throw new AppError(
            400,
            "Usage limit cannot be lower than the number of existing usages",
        );
    }

    return prisma.promoCode.update({
        where: { id: promoCode.id },
        data: {
            description: payload.description,
            discountValue:
                payload.discountValue === undefined
                    ? undefined
                    : new Prisma.Decimal(payload.discountValue),
            minOrderAmount:
                payload.minOrderAmount === undefined
                    ? undefined
                    : new Prisma.Decimal(payload.minOrderAmount),
            maxDiscountAmount:
                payload.maxDiscountAmount === undefined
                    ? undefined
                    : payload.maxDiscountAmount === null
                        ? null
                        : new Prisma.Decimal(payload.maxDiscountAmount),
            usageLimit: payload.usageLimit,
            perUserLimit: payload.perUserLimit,
            startsAt:
                payload.startsAt === undefined
                    ? undefined
                    : startsAt,
            expiresAt:
                payload.expiresAt === undefined
                    ? undefined
                    : expiresAt,
            status: payload.status,
        },
    });
};

// ---------------- DEACTIVATE PROMO CODE ----------------

const deactivatePromoCode = async (
    actor: Actor,
    promoCodeId: string,
) => {
    const promoCode = await ensurePromoCodeAccess(actor, promoCodeId);

    return prisma.promoCode.update({
        where: { id: promoCode.id },
        data: { status: "INACTIVE" },
    });
};

export const PromoCodeService = {
    createPromoCode,
    getAllPromoCodes,
    getPromoCodeById,
    updatePromoCode,
    deactivatePromoCode,
    validatePromoCode,
};
