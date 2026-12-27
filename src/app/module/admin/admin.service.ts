import httpStatus from "http-status";
import type { Prisma } from "../../../generated/prisma/client";
import {
	BookingStatus,
	EventStatus,
	OrganizationStatus,
	PaymentStatus,
	RefundStatus,
	Role,
	UserStatus,
} from "../../../generated/prisma/enums";
import { AppError } from "../../errors/AppError";
import { prisma } from "../../lib/prisma";

export interface OrganizerListQuery {
	page: number;
	limit: number;
	search?: string;
	status?: UserStatus | OrganizationStatus;
	sort: "createdAt_desc" | "createdAt_asc" | "name_asc" | "name_desc";
}

const organizerSelect = {
	id: true,
	name: true,
	email: true,
	phone: true,
	role: true,
	status: true,
	imageUrl: true,
	emailVerified: true,
	createdAt: true,
	updatedAt: true,
	ownedOrganizations: {
		select: {
			id: true,
			name: true,
			status: true,
			approvedAt: true,
			deletedAt: true,
		},
	},
};

const resolveOrganizer = async (id: string) => {
	const user = await prisma.user.findFirst({
		where: { id, role: Role.ORGANIZER, deletedAt: null },
		select: { id: true, role: true, status: true },
	});
	if (user) return { user, organization: null };

	const organization = await prisma.organization.findFirst({
		where: { id, deletedAt: null },
		select: {
			id: true,
			ownerId: true,
			status: true,
			owner: { select: { id: true, role: true, status: true } },
		},
	});
	if (!organization || organization.owner.role !== Role.ORGANIZER) {
		throw new AppError(httpStatus.NOT_FOUND, "Organizer not found");
	}
	return {
		user: organization.owner,
		organization,
	};
};

const audit = (
	actorId: string,
	action: string,
	entityType: string,
	entityId: string,
	metadata: Prisma.InputJsonObject,
) =>
	prisma.auditLog.create({
		data: { actorId, action, entityType, entityId, metadata },
	});

const listOrganizers = async (query: OrganizerListQuery) => {
	const status = query.status;
	const statusWhere: Prisma.UserWhereInput | undefined =
		status && Object.values(UserStatus).includes(status as UserStatus)
			? { status: status as UserStatus }
			: undefined;
	const organizationStatusWhere: Prisma.UserWhereInput | undefined =
		status &&
		Object.values(OrganizationStatus).includes(status as OrganizationStatus)
			? {
					ownedOrganizations: {
						some: {
							status: status as OrganizationStatus,
							deletedAt: null,
						},
					},
				}
			: undefined;

	const where: Prisma.UserWhereInput = {
		role: Role.ORGANIZER,
		deletedAt: null,
		...(statusWhere ?? organizationStatusWhere ?? {}),
		...(query.search
			? {
					OR: [
						{ name: { contains: query.search, mode: "insensitive" } },
						{ email: { contains: query.search, mode: "insensitive" } },
					],
				}
			: {}),
	};
	const orderBy: Prisma.UserOrderByWithRelationInput =
		query.sort === "name_asc"
			? { name: "asc" }
			: query.sort === "name_desc"
				? { name: "desc" }
				: query.sort === "createdAt_asc"
					? { createdAt: "asc" }
					: { createdAt: "desc" };
	const [organizers, total] = await Promise.all([
		prisma.user.findMany({
			where,
			skip: (query.page - 1) * query.limit,
			take: query.limit,
			orderBy: [orderBy, { id: "asc" }],
			select: organizerSelect,
		}),
		prisma.user.count({ where }),
	]);
	return {
		organizers,
		meta: {
			page: query.page,
			limit: query.limit,
			total,
			totalPages: Math.ceil(total / query.limit),
		},
	};
};

const approveOrganizer = async (id: string, adminId: string) => {
	const resolved = await resolveOrganizer(id);
	if (resolved.user.status === UserStatus.BLOCKED) {
		throw new AppError(
			httpStatus.CONFLICT,
			"Blocked organizers cannot be approved",
		);
	}
	if (resolved.organization?.status === OrganizationStatus.ACTIVE) {
		throw new AppError(httpStatus.CONFLICT, "Organizer is already approved");
	}

	const organization = resolved.organization
		? await prisma.organization.update({
				where: { id: resolved.organization.id },
				data: {
					status: OrganizationStatus.ACTIVE,
					approvedAt: new Date(),
				},
			})
		: null;
	if (!organization) {
		const owned = await prisma.organization.findFirst({
			where: { ownerId: resolved.user.id, deletedAt: null },
			orderBy: [{ createdAt: "desc" }, { id: "asc" }],
			select: { id: true, status: true },
		});
		if (!owned) {
			throw new AppError(
				httpStatus.CONFLICT,
				"Organizer account is eligible but no organization profile exists",
			);
		}
		if (owned.status === OrganizationStatus.ACTIVE) {
			throw new AppError(httpStatus.CONFLICT, "Organizer is already approved");
		}
		await prisma.organization.update({
			where: { id: owned.id },
			data: { status: OrganizationStatus.ACTIVE, approvedAt: new Date() },
		});
	}
	await audit(adminId, "ORGANIZER_APPROVED", "User", resolved.user.id, {
		targetId: id,
	});
	return prisma.user.findUnique({
		where: { id: resolved.user.id },
		select: organizerSelect,
	});
};

const blockOrganizer = async (id: string, adminId: string) => {
	const resolved = await resolveOrganizer(id);
	if (resolved.user.status === UserStatus.BLOCKED) {
		throw new AppError(httpStatus.CONFLICT, "Organizer is already blocked");
	}
	await prisma.$transaction(async (tx) => {
		await tx.user.update({
			where: { id: resolved.user.id },
			data: { status: UserStatus.BLOCKED },
		});
		await tx.organization.updateMany({
			where: { ownerId: resolved.user.id, deletedAt: null },
			data: { status: OrganizationStatus.SUSPENDED },
		});
		await tx.auditLog.create({
			data: {
				actorId: adminId,
				action: "ORGANIZER_BLOCKED",
				entityType: "User",
				entityId: resolved.user.id,
				metadata: { targetId: id },
			},
		});
	});
	return prisma.user.findUnique({
		where: { id: resolved.user.id },
		select: organizerSelect,
	});
};

const unblockOrganizer = async (id: string, adminId: string) => {
	const resolved = await resolveOrganizer(id);
	if (resolved.user.status !== UserStatus.BLOCKED) {
		throw new AppError(httpStatus.CONFLICT, "Organizer is not blocked");
	}
	await prisma.$transaction(async (tx) => {
		await tx.user.update({
			where: { id: resolved.user.id },
			data: { status: UserStatus.ACTIVE },
		});
		await tx.organization.updateMany({
			where: {
				ownerId: resolved.user.id,
				deletedAt: null,
				status: OrganizationStatus.SUSPENDED,
			},
			data: { status: OrganizationStatus.ACTIVE },
		});
		await tx.auditLog.create({
			data: {
				actorId: adminId,
				action: "ORGANIZER_UNBLOCKED",
				entityType: "User",
				entityId: resolved.user.id,
				metadata: { targetId: id },
			},
		});
	});
	return prisma.user.findUnique({
		where: { id: resolved.user.id },
		select: organizerSelect,
	});
};

const approveEvent = async (id: string, adminId: string) => {
	return prisma.$transaction(async (tx) => {
		const event = await tx.event.findUnique({
			where: { id },
			select: {
				id: true,
				status: true,
				organizationId: true,
				organization: {
					select: {
						id: true,
						status: true,
						deletedAt: true,
					},
				},
				organizer: {
					select: {
						id: true,
						role: true,
						status: true,
						deletedAt: true,
					},
				},
			},
		});
		if (!event) throw new AppError(httpStatus.NOT_FOUND, "Event not found");
		if (event.status === EventStatus.APPROVED) {
			throw new AppError(httpStatus.CONFLICT, "Event is already approved");
		}
		if (event.status !== EventStatus.PENDING_APPROVAL) {
			throw new AppError(
				httpStatus.CONFLICT,
				`Event with status ${event.status} cannot be approved`,
			);
		}
		if (
			event.organizer.role !== Role.ORGANIZER ||
			event.organizer.status !== UserStatus.ACTIVE ||
			event.organizer.deletedAt
		) {
			throw new AppError(
				httpStatus.CONFLICT,
				"Event owner must be an active organizer",
			);
		}
		const eventOrganizationIsApproved =
			event.organizationId === null ||
			event.organization === null ||
			(event.organization.status === OrganizationStatus.ACTIVE &&
				event.organization.deletedAt === null);
		if (!eventOrganizationIsApproved) {
			throw new AppError(
				httpStatus.CONFLICT,
				"Event owner must have an approved organization",
			);
		}

		const updated = await tx.event.update({
			where: { id, status: EventStatus.PENDING_APPROVAL },
			data: {
				status: EventStatus.APPROVED,
				moderatedById: adminId,
				moderatedAt: new Date(),
				rejectionReason: null,
			},
		});
		await tx.auditLog.create({
			data: {
				actorId: adminId,
				action: "EVENT_APPROVED",
				entityType: "Event",
				entityId: id,
				metadata: { previousStatus: EventStatus.PENDING_APPROVAL },
			},
		});
		return updated;
	});
};

const rejectEvent = async (
	id: string,
	adminId: string,
	payload: { reason?: string },
) => {
	return prisma.$transaction(async (tx) => {
		const event = await tx.event.findUnique({
			where: { id },
			select: { id: true, status: true },
		});
		if (!event) throw new AppError(httpStatus.NOT_FOUND, "Event not found");
		if (event.status === EventStatus.REJECTED) {
			throw new AppError(httpStatus.CONFLICT, "Event is already rejected");
		}
		if (
			event.status !== EventStatus.PENDING_APPROVAL &&
			event.status !== EventStatus.APPROVED
		) {
			throw new AppError(
				httpStatus.CONFLICT,
				`Event with status ${event.status} cannot be rejected`,
			);
		}
		const updated = await tx.event.update({
			where: { id, status: event.status },
			data: {
				status: EventStatus.REJECTED,
				rejectionReason: payload.reason ?? null,
				moderatedById: adminId,
				moderatedAt: new Date(),
				publishedAt: null,
			},
		});
		await tx.auditLog.create({
			data: {
				actorId: adminId,
				action: "EVENT_REJECTED",
				entityType: "Event",
				entityId: id,
				metadata: {
					previousStatus: event.status,
					reason: payload.reason ?? null,
				},
			},
		});
		return updated;
	});
};

const decimalCents = (amount: { toString(): string }) => {
	const [whole, fraction = ""] = amount.toString().split(".");
	const cents =
		Number(whole || "0") * 100 + Number(`${fraction}00`.slice(0, 2));
	return Number.isSafeInteger(cents) ? cents : 0;
};

const getStats = async () => {
	const [
		totalUsers,
		totalOrganizers,
		totalEvents,
		totalBookings,
		payments,
		refunds,
	] = await Promise.all([
		prisma.user.count({
			where: {
				deletedAt: null,
				status: { not: UserStatus.DELETED },
			},
		}),
		prisma.user.count({
			where: {
				role: Role.ORGANIZER,
				deletedAt: null,
				status: { not: UserStatus.DELETED },
			},
		}),
		prisma.event.count(),
		prisma.booking.count({
			where: {
				status: {
					in: [
						BookingStatus.PENDING,
						BookingStatus.CONFIRMED,
						BookingStatus.REFUND_REQUESTED,
						BookingStatus.PARTIALLY_REFUNDED,
						BookingStatus.REFUNDED,
					],
				},
			},
		}),
		prisma.payment.findMany({
			where: { status: PaymentStatus.SUCCEEDED },
			select: {
				bookingId: true,
				amount: true,
				currency: true,
				createdAt: true,
			},
			orderBy: [{ createdAt: "desc" }, { id: "desc" }],
		}),
		prisma.refund.findMany({
			where: { status: RefundStatus.COMPLETED },
			select: { amount: true, currency: true },
		}),
	]);

	const successfulByBooking = new Map<
		string,
		{ amount: number; currency: string }
	>();
	for (const payment of payments) {
		if (!successfulByBooking.has(payment.bookingId)) {
			successfulByBooking.set(payment.bookingId, {
				amount: decimalCents(payment.amount),
				currency: payment.currency,
			});
		}
	}
	const revenueByCurrency = new Map<
		string,
		{ grossCents: number; refundedCents: number }
	>();
	for (const payment of successfulByBooking.values()) {
		const totals = revenueByCurrency.get(payment.currency) ?? {
			grossCents: 0,
			refundedCents: 0,
		};
		totals.grossCents += payment.amount;
		revenueByCurrency.set(payment.currency, totals);
	}
	for (const refund of refunds) {
		const totals = revenueByCurrency.get(refund.currency) ?? {
			grossCents: 0,
			refundedCents: 0,
		};
		totals.refundedCents += decimalCents(refund.amount);
		revenueByCurrency.set(refund.currency, totals);
	}
	const revenueByCurrencyList = [...revenueByCurrency.entries()]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([currency, totals]) => ({
			currency,
			grossRevenue: (totals.grossCents / 100).toFixed(2),
			refunds: (totals.refundedCents / 100).toFixed(2),
			netRevenue: (
				Math.max(0, totals.grossCents - totals.refundedCents) / 100
			).toFixed(2),
		}));
	const bdt = revenueByCurrency.get("BDT");
	const totalRevenue = bdt
		? Number((Math.max(0, bdt.grossCents - bdt.refundedCents) / 100).toFixed(2))
		: 0;

	return {
		totalUsers,
		totalOrganizers,
		totalEvents,
		totalBookings,
		totalRevenue,
		revenueByCurrency: revenueByCurrencyList,
		revenueDefinition:
			"Net completed revenue per booking by currency, subtracting completed refunds",
	};
};

export const AdminService = {
	listOrganizers,
	approveOrganizer,
	blockOrganizer,
	unblockOrganizer,
	approveEvent,
	rejectEvent,
	getStats,
};
