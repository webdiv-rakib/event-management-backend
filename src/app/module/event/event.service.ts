import crypto from "node:crypto";
import httpStatus from "http-status";
import {
	EventStatus,
	MembershipRole,
	MembershipStatus,
	OrganizationStatus,
	Role,
	TicketTypeStatus,
} from "../../../generated/prisma/enums";
import { AppError } from "../../errors/AppError";
import type { IAuthUser } from "../auth/auth.interface";
import { prisma } from "../../lib/prisma";
import { slugify } from "../../utils/slug";
import type {
	CreateEventPayload,
	MyEventsQuery,
	UpdateEventPayload,
} from "./event.interface";

const publicEventSelect = {
	id: true,
	title: true,
	slug: true,
	shortDescription: true,
	description: true,
	format: true,
	visibility: true,
	venueName: true,
	address: true,
	city: true,
	country: true,
	onlineUrl: true,
	startAt: true,
	endAt: true,
	timezone: true,
	status: true,
	bannerUrl: true,
	capacity: true,
	publishedAt: true,
	createdAt: true,
	category: {
		select: { id: true, name: true, slug: true, description: true },
	},
	organization: {
		select: {
			id: true,
			name: true,
			slug: true,
			logoUrl: true,
			websiteUrl: true,
		},
	},
	organizer: {
		select: { id: true, name: true, imageUrl: true },
	},
	ticketTypes: {
		where: { status: TicketTypeStatus.ACTIVE },
		select: {
			id: true,
			name: true,
			description: true,
			price: true,
			totalQuantity: true,
			soldQuantity: true,
			reservedQuantity: true,
			saleStartsAt: true,
			saleEndsAt: true,
			status: true,
		},
		orderBy: { price: "asc" as const },
	},
};

const assertCategoryActive = async (categoryId: string) => {
	const category = await prisma.eventCategory.findFirst({
		where: { id: categoryId, isActive: true },
		select: { id: true },
	});
	if (!category) {
		throw new AppError(
			httpStatus.BAD_REQUEST,
			"Category not found or inactive",
		);
	}
};

const assertOrganizationManagement = async (
	organizationId: string,
	authUser: IAuthUser,
) => {
	if (authUser.role === Role.ADMIN || authUser.role === Role.SUPER_ADMIN) {
		const organization = await prisma.organization.findFirst({
			where: {
				id: organizationId,
				deletedAt: null,
				status: OrganizationStatus.ACTIVE,
			},
			select: { id: true },
		});
		if (!organization) {
			throw new AppError(
				httpStatus.BAD_REQUEST,
				"Organization not found or inactive",
			);
		}
		return;
	}

	const organization = await prisma.organization.findFirst({
		where: {
			id: organizationId,
			deletedAt: null,
			status: OrganizationStatus.ACTIVE,
		},
		select: {
			id: true,
			ownerId: true,
			members: {
				where: { userId: authUser.userId },
				select: { status: true, membershipRole: true },
				take: 1,
			},
		},
	});
	if (!organization) {
		throw new AppError(
			httpStatus.BAD_REQUEST,
			"Organization not found or inactive",
		);
	}
	const owner = organization.ownerId === authUser.userId;
	const member = organization.members[0];
	const authorizedMember =
		member?.status === MembershipStatus.ACTIVE &&
		(member.membershipRole === MembershipRole.OWNER ||
			member.membershipRole === MembershipRole.MANAGER);
	if (!owner && !authorizedMember) {
		throw new AppError(
			httpStatus.FORBIDDEN,
			"You are not authorized to manage this organization",
		);
	}
};

const createUniqueSlug = async (title: string) => {
	const base = slugify(title) || "event";
	const existing = await prisma.event.findUnique({
		where: { slug: base },
		select: { id: true },
	});
	if (!existing) {
		return base;
	}
	return `${base}-${crypto.randomBytes(4).toString("hex")}`;
};

const assertCanManageEvent = (
	eventOrganizerId: string,
	authUser: IAuthUser,
) => {
	if (authUser.role === Role.ADMIN || authUser.role === Role.SUPER_ADMIN) {
		return;
	}
	if (eventOrganizerId !== authUser.userId) {
		throw new AppError(
			httpStatus.FORBIDDEN,
			"You are not allowed to manage this event",
		);
	}
};

const createEvent = async (
	authUser: IAuthUser,
	payload: CreateEventPayload,
) => {
	await assertCategoryActive(payload.categoryId);
	if (payload.organizationId) {
		await assertOrganizationManagement(payload.organizationId, authUser);
	}

	const slug = await createUniqueSlug(payload.title);
	const event = await prisma.event.create({
		data: {
			title: payload.title,
			slug,
			shortDescription: payload.shortDescription,
			description: payload.description,
			categoryId: payload.categoryId,
			organizationId: payload.organizationId,
			organizerId: authUser.userId,
			format: payload.format,
			visibility: payload.visibility,
			venueName: payload.venueName,
			address: payload.address,
			city: payload.city,
			country: payload.country,
			onlineUrl: payload.onlineUrl,
			startAt: new Date(payload.startAt),
			endAt: new Date(payload.endAt),
			timezone: payload.timezone,
			bannerUrl: payload.bannerUrl,
			capacity: payload.capacity,
			status: payload.status,
			publishedAt: payload.status === EventStatus.PUBLISHED ? new Date() : null,
		},
		select: publicEventSelect,
	});
	return event;
};

const updateEvent = async (
	id: string,
	authUser: IAuthUser,
	payload: UpdateEventPayload,
) => {
	const existing = await prisma.event.findUnique({
		where: { id },
		select: {
			id: true,
			organizerId: true,
			format: true,
			startAt: true,
			endAt: true,
			status: true,
		},
	});
	if (!existing) {
		throw new AppError(httpStatus.NOT_FOUND, "Event not found");
	}
	assertCanManageEvent(existing.organizerId, authUser);

	if (payload.categoryId) {
		await assertCategoryActive(payload.categoryId);
	}
	if (payload.organizationId) {
		await assertOrganizationManagement(payload.organizationId, authUser);
	}

	const nextStart = payload.startAt
		? new Date(payload.startAt)
		: existing.startAt;
	const nextEnd = payload.endAt ? new Date(payload.endAt) : existing.endAt;
	if (nextStart.getTime() >= nextEnd.getTime()) {
		throw new AppError(
			httpStatus.BAD_REQUEST,
			"End time must be later than start time",
		);
	}

	const nextFormat = payload.format ?? existing.format;
	if (nextFormat === "ONLINE" && !payload.onlineUrl) {
		const event = await prisma.event.findUnique({
			where: { id },
			select: { onlineUrl: true },
		});
		if (!event?.onlineUrl) {
			throw new AppError(
				httpStatus.BAD_REQUEST,
				"Online events require an onlineUrl",
			);
		}
	}

	if (payload.status) {
		if (existing.status === EventStatus.CANCELLED) {
			throw new AppError(
				httpStatus.CONFLICT,
				"Cancelled events cannot change status",
			);
		}
		if (
			existing.status === EventStatus.PUBLISHED &&
			payload.status !== EventStatus.CANCELLED
		) {
			throw new AppError(
				httpStatus.CONFLICT,
				"Published events can only be cancelled",
			);
		}
	}

	const event = await prisma.event.update({
		where: { id },
		data: {
			...payload,
			startAt: payload.startAt ? nextStart : undefined,
			endAt: payload.endAt ? nextEnd : undefined,
			publishedAt:
				payload.status === EventStatus.PUBLISHED
					? existing.status === EventStatus.PUBLISHED
						? undefined
						: new Date()
					: payload.status === EventStatus.CANCELLED
						? undefined
						: undefined,
			cancelledAt:
				payload.status === EventStatus.CANCELLED ? new Date() : undefined,
		},
		select: publicEventSelect,
	});
	return event;
};

const deleteEvent = async (id: string, authUser: IAuthUser) => {
	const existing = await prisma.event.findUnique({
		where: { id },
		select: { id: true, organizerId: true, status: true },
	});
	if (!existing) {
		throw new AppError(httpStatus.NOT_FOUND, "Event not found");
	}
	assertCanManageEvent(existing.organizerId, authUser);

	const [bookingCount, ticketCount] = await Promise.all([
		prisma.booking.count({ where: { eventId: id } }),
		prisma.ticket.count({ where: { eventId: id } }),
	]);
	if (bookingCount > 0 || ticketCount > 0) {
		throw new AppError(
			httpStatus.CONFLICT,
			"Event cannot be deleted because bookings or tickets exist. Cancel the event instead.",
		);
	}
	await prisma.event.delete({ where: { id } });
};

const getMyEvents = async (authUser: IAuthUser, query: MyEventsQuery) => {
	const organizerFilter =
		authUser.role === Role.ADMIN || authUser.role === Role.SUPER_ADMIN
			? {}
			: { organizerId: authUser.userId };
	const where = {
		...organizerFilter,
		...(query.status ? { status: query.status } : {}),
		...(query.search
			? {
					OR: [
						{ title: { contains: query.search, mode: "insensitive" as const } },
						{
							description: {
								contains: query.search,
								mode: "insensitive" as const,
							},
						},
					],
				}
			: {}),
	};
	const [events, total] = await Promise.all([
		prisma.event.findMany({
			where,
			skip: (query.page - 1) * query.limit,
			take: query.limit,
			orderBy: { [query.sortBy]: query.sortOrder },
			select: {
				id: true,
				title: true,
				slug: true,
				shortDescription: true,
				format: true,
				status: true,
				visibility: true,
				bannerUrl: true,
				startAt: true,
				endAt: true,
				country: true,
				city: true,
				category: { select: { id: true, name: true, slug: true } },
				organization: { select: { id: true, name: true, slug: true } },
				createdAt: true,
				updatedAt: true,
			},
		}),
		prisma.event.count({ where }),
	]);
	return {
		events,
		meta: {
			page: query.page,
			limit: query.limit,
			total,
			totalPages: Math.max(1, Math.ceil(total / query.limit)),
		},
	};
};

const getPublicEvent = async (id: string) => {
	const event = await prisma.event.findFirst({
		where: {
			id,
			status: EventStatus.PUBLISHED,
			visibility: "PUBLIC",
		},
		select: publicEventSelect,
	});
	if (!event) {
		throw new AppError(httpStatus.NOT_FOUND, "Event not found");
	}
	return {
		...event,
		ticketTypes: event.ticketTypes.map((ticket) => ({
			...ticket,
			price: ticket.price.toString(),
			availableQuantity: Math.max(
				0,
				ticket.totalQuantity - ticket.soldQuantity - ticket.reservedQuantity,
			),
		})),
	};
};

export const EventService = {
	createEvent,
	updateEvent,
	deleteEvent,
	getMyEvents,
	getPublicEvent,
};
