import httpStatus from "http-status";
import { Prisma } from "../../../generated/prisma/client";
import {
	EventStatus,
	EventVisibility,
	Role,
	TicketTypeStatus,
} from "../../../generated/prisma/enums";
import { AppError } from "../../errors/AppError";
import { prisma } from "../../lib/prisma";
import { buildMeta, parsePagination } from "../../utils/pagination";
import type {
	ICreateTicketTypePayload,
	IUpdateTicketTypePayload,
} from "./ticket-type.interface";

const DEFAULT_MAX_PER_BOOKING = 10;

// Admin and Super Admin can manage any event's ticket types.
const isAdmin = (role: Role) =>
	role === Role.ADMIN || role === Role.SUPER_ADMIN;

const badRequest = (message: string) =>
	new AppError(httpStatus.BAD_REQUEST, message);

// undefined = leave as is, null = clear
const toDate = (value: string | null | undefined) =>
	value === undefined ? undefined : value === null ? null : new Date(value);

// Active types hold their full quantity. Inactive types only hold what is already taken.
const allocation = (t: {
	status: TicketTypeStatus;
	totalQuantity: number;
	soldQuantity: number;
	reservedQuantity: number;
}) =>
	t.status === TicketTypeStatus.ACTIVE
		? t.totalQuantity
		: t.soldQuantity + t.reservedQuantity;

// Serializable transaction: two parallel requests cannot both pass the capacity check.
const runSerializable = async <T>(
	work: (tx: Prisma.TransactionClient) => Promise<T>,
) => {
	try {
		return await prisma.$transaction(work, {
			isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
		});
	} catch (error) {
		if (error instanceof Prisma.PrismaClientKnownRequestError) {
			if (error.code === "P2002") {
				throw new AppError(
					httpStatus.CONFLICT,
					"A ticket type with this name already exists for this event",
				);
			}
			if (error.code === "P2034") {
				throw new AppError(
					httpStatus.CONFLICT,
					"Another change happened at the same time. Please try again.",
				);
			}
		}
		throw error;
	}
};

const getManageableEvent = async (
	tx: Prisma.TransactionClient,
	eventId: string,
	userId: string,
	role: Role,
) => {
	const event = await tx.event.findUnique({
		where: { id: eventId },
		select: {
			id: true,
			organizerId: true,
			status: true,
			capacity: true,
			endAt: true,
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

const assertEventOpen = (status: EventStatus) => {
	if (status === EventStatus.CANCELLED || status === EventStatus.COMPLETED) {
		throw badRequest(
			"Ticket types of a cancelled or completed event cannot be changed",
		);
	}
};

const assertBookingLimits = (min: number, max: number, total: number) => {
	if (max < min) {
		throw badRequest(
			"Maximum per booking must be greater than or equal to minimum per booking",
		);
	}
	if (max > total) {
		throw badRequest("Maximum per booking cannot exceed total quantity");
	}
};

const assertSaleWindow = (
	start: Date | null,
	end: Date | null,
	eventEnd: Date,
) => {
	if (start && end && end <= start) {
		throw badRequest("Sale end date must be after sale start date");
	}
	if (start && start >= eventEnd) {
		throw badRequest("Ticket sale must start before the event ends");
	}
	if (end && end > eventEnd) {
		throw badRequest("Ticket sale cannot end after the event ends");
	}
};

const assertCapacity = async (
	tx: Prisma.TransactionClient,
	event: { id: string; capacity: number | null },
	quantity: number,
	excludeId?: string,
) => {
	if (event.capacity === null) return;

	const others = await tx.ticketType.findMany({
		where: {
			eventId: event.id,
			...(excludeId ? { id: { not: excludeId } } : {}),
		},
		select: {
			status: true,
			totalQuantity: true,
			soldQuantity: true,
			reservedQuantity: true,
		},
	});
	const used = others.reduce((sum, t) => sum + allocation(t), 0);

	if (used + quantity > event.capacity) {
		throw badRequest(
			`Ticket quantity exceeds event capacity. Available: ${Math.max(0, event.capacity - used)}`,
		);
	}
};

const createTicketType = async (
	payload: ICreateTicketTypePayload,
	userId: string,
	role: Role,
) =>
	runSerializable(async (tx) => {
		const event = await getManageableEvent(tx, payload.eventId, userId, role);
		assertEventOpen(event.status);

		const min = payload.minPerBooking ?? 1;
		const max =
			payload.maxPerBooking ??
			Math.min(
				Math.max(DEFAULT_MAX_PER_BOOKING, min),
				payload.totalQuantity,
			);
		assertBookingLimits(min, max, payload.totalQuantity);

		const saleStartsAt = toDate(payload.saleStartsAt) ?? null;
		const saleEndsAt = toDate(payload.saleEndsAt) ?? null;
		assertSaleWindow(saleStartsAt, saleEndsAt, event.endAt);

		if (payload.status !== TicketTypeStatus.INACTIVE) {
			await assertCapacity(tx, event, payload.totalQuantity);
		}

		return tx.ticketType.create({
			data: {
				...payload,
				minPerBooking: min,
				maxPerBooking: max,
				saleStartsAt,
				saleEndsAt,
			},
		});
	});

// Public view: only active ticket types of published, public events.
const publicWhere = {
	status: TicketTypeStatus.ACTIVE,
	event: {
		status: EventStatus.PUBLISHED,
		visibility: EventVisibility.PUBLIC,
	},
};

const toPublic = <
	T extends {
		totalQuantity: number;
		soldQuantity: number;
		reservedQuantity: number;
		saleStartsAt: Date | null;
		saleEndsAt: Date | null;
		event: { endAt: Date };
	},
>({
	totalQuantity,
	soldQuantity,
	reservedQuantity,
	event,
	...ticketType
}: T) => {
	const now = new Date();
	const availableQuantity = Math.max(
		0,
		totalQuantity - soldQuantity - reservedQuantity,
	);
	return {
		...ticketType,
		availableQuantity,
		isOnSale:
			availableQuantity > 0 &&
			event.endAt > now &&
			(!ticketType.saleStartsAt || ticketType.saleStartsAt <= now) &&
			(!ticketType.saleEndsAt || ticketType.saleEndsAt > now),
	};
};

const getTicketTypesByEvent = async (
	eventId: string,
	query: Record<string, unknown>,
) => {
	const { page, limit } = parsePagination(query);

	const event = await prisma.event.findFirst({
		where: { id: eventId, ...publicWhere.event },
		select: { id: true },
	});
	if (!event) {
		throw new AppError(httpStatus.NOT_FOUND, "Event not found");
	}

	const where = { ...publicWhere, eventId };
	const [ticketTypes, total] = await prisma.$transaction([
		prisma.ticketType.findMany({
			where,
			skip: (page - 1) * limit,
			take: limit,
			orderBy: { price: "asc" },
			include: { event: { select: { endAt: true } } },
		}),
		prisma.ticketType.count({ where }),
	]);

	return {
		data: ticketTypes.map(toPublic),
		meta: buildMeta(page, limit, total),
	};
};

const getTicketTypeById = async (id: string) => {
	const ticketType = await prisma.ticketType.findFirst({
		where: { id, ...publicWhere },
		include: { event: { select: { endAt: true } } },
	});
	if (!ticketType) {
		throw new AppError(httpStatus.NOT_FOUND, "Ticket type not found");
	}
	return toPublic(ticketType);
};

const updateTicketType = async (
	id: string,
	payload: IUpdateTicketTypePayload,
	userId: string,
	role: Role,
) =>
	runSerializable(async (tx) => {
		const existing = await tx.ticketType.findUnique({ where: { id } });
		if (!existing) {
			throw new AppError(httpStatus.NOT_FOUND, "Ticket type not found");
		}

		const event = await getManageableEvent(tx, existing.eventId, userId, role);
		assertEventOpen(event.status);

		const total = payload.totalQuantity ?? existing.totalQuantity;
		if (total < existing.soldQuantity + existing.reservedQuantity) {
			throw badRequest(
				"Total quantity cannot be less than sold and reserved quantity",
			);
		}

		if (
			payload.totalQuantity !== undefined ||
			payload.minPerBooking !== undefined ||
			payload.maxPerBooking !== undefined
		) {
			assertBookingLimits(
				payload.minPerBooking ?? existing.minPerBooking,
				payload.maxPerBooking ?? existing.maxPerBooking,
				total,
			);
		}

		const saleStartsAt = toDate(payload.saleStartsAt);
		const saleEndsAt = toDate(payload.saleEndsAt);
		if (saleStartsAt !== undefined || saleEndsAt !== undefined) {
			assertSaleWindow(
				saleStartsAt === undefined ? existing.saleStartsAt : saleStartsAt,
				saleEndsAt === undefined ? existing.saleEndsAt : saleEndsAt,
				event.endAt,
			);
		}

		// Check capacity only when this change takes more seats (more quantity or reactivation).
		const nextAllocation = allocation({
			...existing,
			status: payload.status ?? existing.status,
			totalQuantity: total,
		});
		if (nextAllocation > allocation(existing)) {
			await assertCapacity(tx, event, nextAllocation, id);
		}

		return tx.ticketType.update({
			where: { id },
			data: { ...payload, saleStartsAt, saleEndsAt },
		});
	});

// Deactivate instead of permanently deleting.
const deleteTicketType = async (id: string, userId: string, role: Role) =>
	runSerializable(async (tx) => {
		const existing = await tx.ticketType.findUnique({ where: { id } });
		if (!existing) {
			throw new AppError(httpStatus.NOT_FOUND, "Ticket type not found");
		}

		await getManageableEvent(tx, existing.eventId, userId, role);

		if (existing.status === TicketTypeStatus.INACTIVE) {
			throw badRequest("Ticket type is already inactive");
		}

		return tx.ticketType.update({
			where: { id },
			data: { status: TicketTypeStatus.INACTIVE },
		});
	});

export const TicketTypeService = {
	createTicketType,
	getTicketTypesByEvent,
	getTicketTypeById,
	updateTicketType,
	deleteTicketType,
};