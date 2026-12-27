import crypto from "node:crypto";
import httpStatus from "http-status";
import type { Prisma } from "../../../generated/prisma/client";
import {
	EventStatus,
	MembershipRole,
	MembershipStatus,
	OrganizationStatus,
	Role,
	TicketStatus,
	TicketTypeStatus,
	UserStatus,
} from "../../../generated/prisma/enums";
import { AppError } from "../../errors/AppError";
import { prisma } from "../../lib/prisma";
import { slugify } from "../../utils/slug";
import type { IAuthUser } from "../auth/auth.interface";
import type {
	CreateEventPayload,
	MyEventsQuery,
	PublicEventsQuery,
	UpdateEventPayload,
} from "./event.interface";
import { getEventLocationError } from "./event.validation";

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

const dateBoundary = (value: string, endExclusive = false) => {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
		return new Date(value);
	}
	const boundary = new Date(`${value}T00:00:00.000Z`);
	if (endExclusive) {
		boundary.setUTCDate(boundary.getUTCDate() + 1);
	}
	return boundary;
};

const buildPublicEventFilters = (query: PublicEventsQuery) => {
	const now = new Date();
	const conditions: Prisma.EventWhereInput[] = [
		{ status: EventStatus.PUBLISHED },
		{ visibility: "PUBLIC" },
		{ startAt: { gte: now } },
		{ category: { is: { isActive: true } } },
		{
			organizer: {
				is: {
					role: Role.ORGANIZER,
					status: UserStatus.ACTIVE,
					deletedAt: null,
				},
			},
		},
		{
			OR: [
				{ organizationId: null },
				{
					organization: {
						is: {
							status: OrganizationStatus.ACTIVE,
							deletedAt: null,
						},
					},
				},
			],
		},
	];

	if (query.search) {
		conditions.push({
			OR: [
				{ title: { contains: query.search, mode: "insensitive" } },
				{ description: { contains: query.search, mode: "insensitive" } },
				{ venueName: { contains: query.search, mode: "insensitive" } },
				{ address: { contains: query.search, mode: "insensitive" } },
				{ city: { contains: query.search, mode: "insensitive" } },
			],
		});
	}

	if (query.category) {
		const isUuid =
			/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
				query.category,
			);
		conditions.push({
			category: {
				is: {
					isActive: true,
					...(isUuid ? { id: query.category } : { slug: query.category }),
				},
			},
		});
	}

	if (query.from) {
		conditions.push({ startAt: { gte: dateBoundary(query.from) } });
	}
	if (query.to) {
		conditions.push({
			startAt: {
				[/^\d{4}-\d{2}-\d{2}$/.test(query.to) ? "lt" : "lte"]: dateBoundary(
					query.to,
					/^\d{4}-\d{2}-\d{2}$/.test(query.to),
				),
			},
		});
	}

	const ticketPriceConditions: Prisma.TicketTypeWhereInput[] = [];
	if (query.minPrice !== undefined) {
		ticketPriceConditions.push({ price: { gte: query.minPrice } });
	}
	if (query.maxPrice !== undefined) {
		ticketPriceConditions.push({ price: { lte: query.maxPrice } });
	}
	if (query.type === "free") {
		ticketPriceConditions.push({ price: 0 });
	} else if (query.type === "paid") {
		ticketPriceConditions.push({ price: { gt: 0 } });
	}

	const ticketTypeWhere: Prisma.TicketTypeWhereInput = {
		status: TicketTypeStatus.ACTIVE,
		...(ticketPriceConditions.length ? { AND: ticketPriceConditions } : {}),
	};
	const eventScopeWhere: Prisma.EventWhereInput = { AND: conditions };
	const whereConditions = [...conditions];
	if (ticketPriceConditions.length > 0 || query.sort.startsWith("price_")) {
		whereConditions.push({ ticketTypes: { some: ticketTypeWhere } });
	}

	return {
		where: { AND: whereConditions } satisfies Prisma.EventWhereInput,
		eventScopeWhere,
		ticketTypeWhere,
	};
};

const serializePublicEvent = <
	T extends {
		ticketTypes: Array<{
			price: { toString(): string };
			totalQuantity: number;
			soldQuantity: number;
			reservedQuantity: number;
		}>;
	},
>(
	event: T,
) => ({
	...event,
	ticketTypes: event.ticketTypes.map((ticket) => ({
		...ticket,
		price: ticket.price.toString(),
		availableQuantity: Math.max(
			0,
			ticket.totalQuantity - ticket.soldQuantity - ticket.reservedQuantity,
		),
	})),
});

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

const assertOrganizerActive = async (authUser: IAuthUser) => {
	if (authUser.role !== Role.ORGANIZER) return;
	const organizer = await prisma.user.findUnique({
		where: { id: authUser.userId },
		select: { status: true, deletedAt: true },
	});
	if (
		!organizer ||
		organizer.deletedAt ||
		organizer.status !== UserStatus.ACTIVE
	) {
		throw new AppError(
			httpStatus.FORBIDDEN,
			"Blocked or inactive organizers cannot manage events",
		);
	}
};

const createEvent = async (
	authUser: IAuthUser,
	payload: CreateEventPayload,
) => {
	await assertOrganizerActive(authUser);
	await assertCategoryActive(payload.categoryId);
	if (payload.organizationId) {
		await assertOrganizationManagement(payload.organizationId, authUser);
	}

	const slug = await createUniqueSlug(payload.title);
	const requestedStatus = payload.status;
	const eventStatus =
		authUser.role === Role.ORGANIZER &&
		requestedStatus === EventStatus.PUBLISHED
			? EventStatus.PENDING_APPROVAL
			: requestedStatus;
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
			status: eventStatus,
			publishedAt: null,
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
	await assertOrganizerActive(authUser);
	const existing = await prisma.event.findUnique({
		where: { id },
		select: {
			id: true,
			organizerId: true,
			format: true,
			startAt: true,
			endAt: true,
			status: true,
			venueName: true,
			onlineUrl: true,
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
	const nextVenueName = payload.venueName ?? existing.venueName;
	const nextOnlineUrl = payload.onlineUrl ?? existing.onlineUrl;
	const locationError = getEventLocationError(
		nextFormat,
		nextVenueName,
		nextOnlineUrl,
	);
	if (locationError) {
		throw new AppError(httpStatus.BAD_REQUEST, locationError);
	}

	if (payload.status) {
		if (existing.status === EventStatus.REJECTED) {
			throw new AppError(
				httpStatus.CONFLICT,
				"Rejected events cannot change status",
			);
		}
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
		if (payload.status === EventStatus.PUBLISHED) {
			if (
				existing.status !== EventStatus.APPROVED &&
				existing.status !== EventStatus.PUBLISHED
			) {
				throw new AppError(
					httpStatus.CONFLICT,
					"Event must be approved before it can be published",
				);
			}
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

const getPublicEvents = async (query: PublicEventsQuery) => {
	const { where, eventScopeWhere, ticketTypeWhere } =
		buildPublicEventFilters(query);
	const skip = (query.page - 1) * query.limit;

	if (query.sort === "price_asc" || query.sort === "price_desc") {
		const orderBy =
			query.sort === "price_asc"
				? [{ _min: { price: "asc" as const } }, { eventId: "asc" as const }]
				: [{ _max: { price: "desc" as const } }, { eventId: "asc" as const }];
		const [priceGroups, total] = await Promise.all([
			prisma.ticketType.groupBy({
				by: ["eventId"],
				where: { ...ticketTypeWhere, event: eventScopeWhere },
				_min: { price: true },
				_max: { price: true },
				orderBy,
				skip,
				take: query.limit,
			}),
			prisma.event.count({ where }),
		]);
		const eventIds = priceGroups.map((group) => group.eventId);
		const events = eventIds.length
			? await prisma.event.findMany({
					where: { AND: [where, { id: { in: eventIds } }] },
					select: publicEventSelect,
				})
			: [];
		const eventsById = new Map(events.map((event) => [event.id, event]));
		const orderedEvents = eventIds.flatMap((id) => {
			const event = eventsById.get(id);
			return event ? [serializePublicEvent(event)] : [];
		});

		return {
			events: orderedEvents,
			meta: {
				page: query.page,
				limit: query.limit,
				total,
				totalPages: Math.ceil(total / query.limit),
			},
		};
	}

	if (query.sort === "popular") {
		const popularityTicketFilter: Prisma.TicketWhereInput = {
			status: { in: [TicketStatus.VALID, TicketStatus.USED] },
		};
		const popularEventWhere: Prisma.EventWhereInput = {
			AND: [where, { tickets: { some: popularityTicketFilter } }],
		};
		const [total, popularEventCount] = await Promise.all([
			prisma.event.count({ where }),
			prisma.event.count({ where: popularEventWhere }),
		]);
		const popularEventTake = Math.max(
			0,
			Math.min(query.limit, popularEventCount - skip),
		);
		const popularGroups = popularEventTake
			? await prisma.ticket.groupBy({
					by: ["eventId"],
					where: {
						...popularityTicketFilter,
						event: where,
					},
					_count: { eventId: true },
					orderBy: [{ _count: { eventId: "desc" } }, { eventId: "asc" }],
					skip,
					take: popularEventTake,
				})
			: [];
		const popularEventIds = popularGroups.map((group) => group.eventId);
		const zeroPopularityTake = query.limit - popularEventIds.length;
		const zeroPopularitySkip = Math.max(0, skip - popularEventCount);
		const [popularEvents, zeroPopularityEvents] = await Promise.all([
			popularEventIds.length
				? prisma.event.findMany({
						where: { AND: [where, { id: { in: popularEventIds } }] },
						select: publicEventSelect,
					})
				: Promise.resolve([]),
			zeroPopularityTake
				? prisma.event.findMany({
						where: {
							AND: [where, { tickets: { none: popularityTicketFilter } }],
						},
						skip: zeroPopularitySkip,
						take: zeroPopularityTake,
						orderBy: [{ startAt: "asc" }, { id: "asc" }],
						select: publicEventSelect,
					})
				: Promise.resolve([]),
		]);
		const popularEventsById = new Map(
			popularEvents.map((event) => [event.id, event]),
		);
		const events = [
			...popularEventIds.flatMap((eventId) => {
				const event = popularEventsById.get(eventId);
				return event ? [serializePublicEvent(event)] : [];
			}),
			...zeroPopularityEvents.map(serializePublicEvent),
		];
		return {
			events,
			meta: {
				page: query.page,
				limit: query.limit,
				total,
				totalPages: Math.ceil(total / query.limit),
			},
		};
	}

	const orderBy: Prisma.EventOrderByWithRelationInput[] = [
		{ startAt: "asc" },
		{ id: "asc" },
	];
	const [events, total] = await Promise.all([
		prisma.event.findMany({
			where,
			skip,
			take: query.limit,
			orderBy,
			select: publicEventSelect,
		}),
		prisma.event.count({ where }),
	]);

	return {
		events: events.map(serializePublicEvent),
		meta: {
			page: query.page,
			limit: query.limit,
			total,
			totalPages: Math.ceil(total / query.limit),
		},
	};
};

const getPublicEvent = async (id: string) => {
	const event = await prisma.event.findFirst({
		where: {
			id,
			status: EventStatus.PUBLISHED,
			visibility: "PUBLIC",
			category: { is: { isActive: true } },
			organizer: {
				is: {
					role: Role.ORGANIZER,
					status: UserStatus.ACTIVE,
					deletedAt: null,
				},
			},
			OR: [
				{ organizationId: null },
				{
					organization: {
						is: {
							status: OrganizationStatus.ACTIVE,
							deletedAt: null,
						},
					},
				},
			],
		},
		select: publicEventSelect,
	});
	if (!event) {
		throw new AppError(httpStatus.NOT_FOUND, "Event not found");
	}
	return serializePublicEvent(event);
};

export const EventService = {
	createEvent,
	updateEvent,
	deleteEvent,
	getMyEvents,
	getPublicEvents,
	getPublicEvent,
};
