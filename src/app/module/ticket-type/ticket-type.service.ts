
import httpStatus from "http-status";
import { EventStatus, Role, TicketTypeStatus } from "../../../generated/prisma/enums";
import { AppError } from "../../errors/AppError";
import { prisma } from "../../lib/prisma";
import { buildMeta, parsePagination } from "../../utils/pagination";
import type {
    ICreateTicketTypePayload,
    IUpdateTicketTypePayload,
} from "./ticket-type.interface";

// Admin and Super Admin can manage any event's ticket types.
const isAdmin = (role: Role) =>
    role === Role.ADMIN || role === Role.SUPER_ADMIN;

// Check whether the event exists and the current user can manage it.
const checkEventPermission = async (
    eventId: string,
    userId: string,
    role: Role,
) => {
    const event = await prisma.event.findUnique({
        where: { id: eventId },
        select: {
            id: true,
            organizerId: true,
            status: true,
        },
    });

    if (!event) {
        throw new AppError(httpStatus.NOT_FOUND, "Event not found");
    }

    if (!isAdmin(role) && event.organizerId !== userId) {
        throw new AppError(
            httpStatus.FORBIDDEN,
            "You are not allowed to manage this event",
        );
    }

    return event;
};

// Create Ticket Type
const createTicketType = async (
    payload: ICreateTicketTypePayload,
    userId: string,
    role: Role,
) => {
    const event = await checkEventPermission(
        payload.eventId,
        userId,
        role,
    );

    if (
        event.status === EventStatus.CANCELLED ||
        event.status === EventStatus.COMPLETED
    ) {
        throw new AppError(
            httpStatus.BAD_REQUEST,
            "Cannot create ticket types for a cancelled or completed event",
        );
    }

    const ticketType = await prisma.ticketType.create({
        data: {
            ...payload,
            saleStartsAt: payload.saleStartsAt
                ? new Date(payload.saleStartsAt)
                : null,
            saleEndsAt: payload.saleEndsAt
                ? new Date(payload.saleEndsAt)
                : null,
        },
    });

    return ticketType;
};

// Get all Ticket Types of an Event
const getTicketTypesByEvent = async (
    eventId: string,
    query: Record<string, unknown>,
) => {
    const { page, limit } = parsePagination(query);
    const skip = (page - 1) * limit;

    const event = await prisma.event.findUnique({
        where: { id: eventId },
        select: { id: true },
    });

    if (!event) {
        throw new AppError(httpStatus.NOT_FOUND, "Event not found");
    }

    const where = { eventId };

    const [ticketTypes, total] = await prisma.$transaction([
        prisma.ticketType.findMany({
            where,
            skip,
            take: limit,
            orderBy: { createdAt: "desc" },
        }),
        prisma.ticketType.count({ where }),
    ]);

    return {
        data: ticketTypes,
        meta: buildMeta(page, limit, total),
    };
};

// Get single Ticket Type
const getTicketTypeById = async (id: string) => {
    const ticketType = await prisma.ticketType.findUnique({
        where: { id },
    });

    if (!ticketType) {
        throw new AppError(
            httpStatus.NOT_FOUND,
            "Ticket type not found",
        );
    }

    return ticketType;
};

// Update Ticket Type
const updateTicketType = async (
    id: string,
    payload: IUpdateTicketTypePayload,
    userId: string,
    role: Role,
) => {
    const existingTicketType = await prisma.ticketType.findUnique({
        where: { id },
        include: {
            event: {
                select: {
                    id: true,
                    organizerId: true,
                },
            },
        },
    });

    if (!existingTicketType) {
        throw new AppError(
            httpStatus.NOT_FOUND,
            "Ticket type not found",
        );
    }

    await checkEventPermission(
        existingTicketType.eventId,
        userId,
        role,
    );

    if (
        payload.totalQuantity !== undefined &&
        payload.totalQuantity <
            existingTicketType.soldQuantity +
                existingTicketType.reservedQuantity
    ) {
        throw new AppError(
            httpStatus.BAD_REQUEST,
            "Total quantity cannot be less than sold and reserved quantity",
        );
    }

    const effectiveMin =
        payload.minPerBooking ?? existingTicketType.minPerBooking;

    const effectiveMax =
        payload.maxPerBooking ?? existingTicketType.maxPerBooking;

    if (effectiveMax < effectiveMin) {
        throw new AppError(
            httpStatus.BAD_REQUEST,
            "Maximum per booking must be greater than or equal to minimum per booking",
        );
    }

    const effectiveStart =
        payload.saleStartsAt === undefined
            ? existingTicketType.saleStartsAt
            : payload.saleStartsAt
                ? new Date(payload.saleStartsAt)
                : null;

    const effectiveEnd =
        payload.saleEndsAt === undefined
            ? existingTicketType.saleEndsAt
            : payload.saleEndsAt
                ? new Date(payload.saleEndsAt)
                : null;

    if (
        effectiveStart &&
        effectiveEnd &&
        effectiveEnd <= effectiveStart
    ) {
        throw new AppError(
            httpStatus.BAD_REQUEST,
            "Sale end date must be after sale start date",
        );
    }

    const updatedTicketType = await prisma.ticketType.update({
        where: { id },
        data: {
            ...payload,
            saleStartsAt:
                payload.saleStartsAt === undefined
                    ? undefined
                    : payload.saleStartsAt
                        ? new Date(payload.saleStartsAt)
                        : null,
            saleEndsAt:
                payload.saleEndsAt === undefined
                    ? undefined
                    : payload.saleEndsAt
                        ? new Date(payload.saleEndsAt)
                        : null,
        },
    });

    return updatedTicketType;
};

// Deactivate Ticket Type instead of permanently deleting it.
const deleteTicketType = async (
    id: string,
    userId: string,
    role: Role,
) => {
    const existingTicketType = await prisma.ticketType.findUnique({
        where: { id },
    });

    if (!existingTicketType) {
        throw new AppError(
            httpStatus.NOT_FOUND,
            "Ticket type not found",
        );
    }

    await checkEventPermission(
        existingTicketType.eventId,
        userId,
        role,
    );

    if (existingTicketType.status === TicketTypeStatus.INACTIVE) {
        throw new AppError(
            httpStatus.BAD_REQUEST,
            "Ticket type is already inactive",
        );
    }

    const deactivatedTicketType = await prisma.ticketType.update({
        where: { id },
        data: {
            status: TicketTypeStatus.INACTIVE,
        },
    });

    return deactivatedTicketType;
};

export const TicketTypeService = {
    createTicketType,
    getTicketTypesByEvent,
    getTicketTypeById,
    updateTicketType,
    deleteTicketType,
};
