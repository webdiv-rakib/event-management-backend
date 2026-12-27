import { pathToFileURL } from "node:url";
import bcrypt from "bcryptjs";
import {
	AuthProvider,
	EventFormat,
	EventStatus,
	EventVisibility,
	Role,
	UserStatus,
} from "../../generated/prisma/enums";
import config from "../config";
import { prisma } from "../lib/prisma";
import { BookingService } from "../module/booking/booking.service";

type SeedUserInput = {
	name: string;
	email?: string;
	password?: string;
	role: Role;
};

const seedUserByRole = async ({
	name,
	email,
	password,
	role,
}: SeedUserInput) => {
	const normalizedEmail = email?.trim().toLowerCase();

	if (!normalizedEmail || !password) {
		return;
	}

	const existing = await prisma.user.findUnique({
		where: { email: normalizedEmail },
	});

	if (existing) {
		return;
	}

	const hashedPassword = await bcrypt.hash(password, config.bcrypt_salt_rounds);

	await prisma.user.create({
		data: {
			name,
			email: normalizedEmail,
			password: hashedPassword,
			role,
			status: UserStatus.ACTIVE,
			authProvider: AuthProvider.CREDENTIAL,
			emailVerified: true,
		},
	});

	console.log(`Seeded ${role} account: ${normalizedEmail}`);
};

export const seedSuperAdmin = async () => {
	await seedUserByRole({
		name: config.super_admin_name || "Super Admin",
		email: config.super_admin_email,
		password: config.super_admin_password,
		role: Role.SUPER_ADMIN,
	});
};

export const seedAdmin = async () => {
	await seedUserByRole({
		name: config.admin_name || "Admin",
		email: config.admin_email,
		password: config.admin_password,
		role: Role.ADMIN,
	});
};

export const seedOrganizer = async () => {
	await seedUserByRole({
		name: config.organizer_name || "Organizer",
		email: config.organizer_email,
		password: config.organizer_password,
		role: Role.ORGANIZER,
	});
};

export const seedEventStaff = async () => {
	await seedUserByRole({
		name: config.event_staff_name || "Event Staff",
		email: config.event_staff_email,
		password: config.event_staff_password,
		role: Role.EVENT_STAFF,
	});
};

export const seedDefaultUser = async () => {
	await seedUserByRole({
		name: config.user_name || "User",
		email: config.user_email,
		password: config.user_password,
		role: Role.ATTENDEE,
	});
};

export const seedDefaultAccounts = async () => {
	await seedSuperAdmin();
	await seedAdmin();
	await seedOrganizer();
	await seedEventStaff();
	await seedDefaultUser();
};

// ------------------------------------
// Default Event Categories
// ------------------------------------

const defaultCategories = [
	{
		name: "Technology",
		slug: "technology",
		description: "Technology, software and innovation events.",
		sortOrder: 1,
	},
	{
		name: "Business",
		slug: "business",
		description: "Business, entrepreneurship and networking events.",
		sortOrder: 2,
	},
	{
		name: "Music",
		slug: "music",
		description: "Music concerts and live performances.",
		sortOrder: 3,
	},
	{
		name: "Education",
		slug: "education",
		description: "Educational events and learning sessions.",
		sortOrder: 4,
	},
	{
		name: "Sports",
		slug: "sports",
		description: "Sports competitions and activities.",
		sortOrder: 5,
	},
	{
		name: "Workshop",
		slug: "workshop",
		description: "Practical workshops and training sessions.",
		sortOrder: 6,
	},
	{
		name: "Arts & Culture",
		slug: "arts-culture",
		description: "Arts, culture and creative events.",
		sortOrder: 7,
	},
];

export const seedEventCategories = async () => {
	for (const category of defaultCategories) {
		await prisma.eventCategory.upsert({
			where: {
				slug: category.slug,
			},
			update: {
				name: category.name,
				description: category.description,
				sortOrder: category.sortOrder,
				isActive: true,
			},
			create: category,
		});
	}

	console.log("Default event categories seeded successfully.");
};

export const seedDemoOrganization = async () => {
	const email = config.organizer_email?.trim().toLowerCase();
	const owner = email
		? await prisma.user.findUnique({ where: { email } })
		: null;

	if (!owner || owner.role !== Role.ORGANIZER) {
		throw new Error("Organizer account not found. Check organizer_email.");
	}

	const data = {
		ownerId: owner.id,
		status: "ACTIVE" as const,
		deletedAt: null,
	};

	return prisma.organization.upsert({
		where: { slug: "eventsphere-demo-org" },
		update: data,
		create: {
			...data,
			name: "EventSphere Demo Organization",
			slug: "eventsphere-demo-org",
			approvedAt: new Date(),
		},
	});
};

export const seedDemoPromoCode = async (event: {
	id: string;
	organizationId: string | null;
	startAt: Date;
}) => {
	if (!event.organizationId) {
		throw new Error(
			"Cannot seed promo code: Demo event must belong to an organization.",
		);
	}

	const data = {
		organizationId: event.organizationId,
		eventId: event.id,
		status: "ACTIVE" as const,
		startsAt: new Date(),
		expiresAt: event.startAt,
	};

	const promo = await prisma.promoCode.upsert({
		where: { code: "EVENT20" },
		update: data,
		create: {
			...data,
			code: "EVENT20",
			description: "20 percent discount for event attendees",
			discountType: "PERCENTAGE",
			discountValue: 20,
			minOrderAmount: 500,
			maxDiscountAmount: 300,
			usageLimit: 100,
			perUserLimit: 2,
		},
	});

	console.log("Promo code ready:", promo.code);
	console.log("Organization ID:", promo.organizationId);
};

// ------------------------------------
// Demo Published Event
// ------------------------------------

export const seedDemoEvent = async (organization: {
	id: string;
	ownerId: string;
}) => {
	const category = await prisma.eventCategory.findUnique({
		where: {
			slug: "technology",
		},
	});

	if (!category) {
		throw new Error("Technology category was not found.");
	}

	const startAt = new Date();
	startAt.setDate(startAt.getDate() + 14);
	startAt.setHours(10, 0, 0, 0);

	const endAt = new Date(startAt);
	endAt.setHours(endAt.getHours() + 5);

	const event = await prisma.event.upsert({
		where: {
			slug: "eventsphere-demo-tech-conference",
		},
		update: {
			organizerId: organization.ownerId,
			organizationId: organization.id,
			categoryId: category.id,
			startAt,
			endAt,
			status: EventStatus.PUBLISHED,
			visibility: EventVisibility.PUBLIC,
			publishedAt: new Date(),
			capacity: 200,
		},
		create: {
			organizerId: organization.ownerId,
			organizationId: organization.id,
			categoryId: category.id,
			title: "EventSphere Demo Tech Conference",
			slug: "eventsphere-demo-tech-conference",
			shortDescription:
				"A demo technology conference for testing EventSphere ticket management.",
			description:
				"This is a demo event created through the EventSphere seed script. It can be used to test ticket types, booking and payment features.",
			format: EventFormat.IN_PERSON,
			visibility: EventVisibility.PUBLIC,
			venueName: "International Convention Center",
			address: "Agrabad, Chattogram",
			city: "Chattogram",
			country: "Bangladesh",
			timezone: "Asia/Dhaka",
			startAt,
			endAt,
			status: EventStatus.PUBLISHED,
			publishedAt: new Date(),
			capacity: 200,
		},
	});

	console.log("Demo event ready:", event.title);
	console.log("Event ID:", event.id);

	return event;
};

export const seedDemoTicketTypes = async (event: {
	id: string;
	startAt: Date;
}) => {
	const ticketTypes = [
		{ name: "Regular", price: 500, totalQuantity: 150, maxPerBooking: 5 },
		{ name: "VIP", price: 1500, totalQuantity: 50, maxPerBooking: 2 },
	];

	const result = [];

	for (const ticketType of ticketTypes) {
		result.push(
			await prisma.ticketType.upsert({
				where: {
					eventId_name: { eventId: event.id, name: ticketType.name },
				},
				update: { saleEndsAt: event.startAt, status: "ACTIVE" },
				create: {
					...ticketType,
					eventId: event.id,
					minPerBooking: 1,
					saleStartsAt: new Date(),
					saleEndsAt: event.startAt,
				},
			}),
		);
	}

	console.log("Demo ticket types ready.");
	return result;
};

export const seedDemoBooking = async (
	eventId: string,
	ticketTypeId: string,
) => {
	const email = config.user_email?.trim().toLowerCase();
	if (!email) return;

	const attendee = await prisma.user.findUnique({ where: { email } });
	if (!attendee || attendee.role !== Role.ATTENDEE) return;

	const booking = await BookingService.createBooking(
		attendee.id,
		{ eventId, items: [{ ticketTypeId, quantity: 2 }], promoCode: "EVENT20" },
		"demo-booking-002",
	);

	console.log("Demo booking:", booking.bookingNumber, booking.status);
};

// ------------------------------------
// Run All Demo Seeds
// ------------------------------------

const runSeed = async () => {
	await seedDefaultAccounts();
	await seedEventCategories();
	const organization = await seedDemoOrganization();
	const event = await seedDemoEvent(organization);
	await seedDemoTicketTypes(event);
	await seedDemoPromoCode(event);

	console.log("All seed operations completed successfully.");
};

// server.ts imports this file, so run the demo seed only through "npm run seed:demo".
const isDirectRun =
	Boolean(process.argv[1]) &&
	import.meta.url === pathToFileURL(process.argv[1] as string).href;

if (isDirectRun) {
	runSeed()
		.catch((error) => {
			console.error("Seed failed:", error);
			process.exitCode = 1;
		})
		.finally(async () => {
			await prisma.$disconnect();
		});
}
