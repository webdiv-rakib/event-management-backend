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
	const configuredEmail = config.organizer_email?.trim().toLowerCase();
	const email = configuredEmail || "demo-organizer@eventsphere.local";
	let owner = await prisma.user.findUnique({ where: { email } });

	if (!owner && !configuredEmail) {
		owner = await prisma.user.create({
			data: {
				name: "EventSphere Demo Organizer",
				email,
				role: Role.ORGANIZER,
				status: UserStatus.ACTIVE,
				authProvider: AuthProvider.CREDENTIAL,
				emailVerified: true,
			},
		});
		console.log(`Seeded demo organizer account: ${email}`);
	}

	if (
		!owner ||
		owner.role !== Role.ORGANIZER ||
		owner.status !== UserStatus.ACTIVE ||
		owner.deletedAt
	) {
		throw new Error(
			"An active organizer account is required. Check organizer_email and account status.",
		);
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
// Demo Published Events
// ------------------------------------

type DemoEventDefinition = {
	title: string;
	slug: string;
	shortDescription: string;
	description: string;
	categorySlug: string;
	format: EventFormat;
	venueName?: string;
	address?: string;
	city: string;
	country: string;
	onlineUrl?: string;
	bannerUrl: string;
	startDaysFromNow: number;
	durationHours: number;
	capacity: number;
	ticketTypes: {
		name: string;
		price: number;
		totalQuantity: number;
		maxPerBooking: number;
	}[];
};

const demoEvents: DemoEventDefinition[] = [
	{
		title: "EventSphere Demo Tech Conference",
		slug: "eventsphere-demo-tech-conference",
		shortDescription:
			"A full day of practical ideas for Bangladesh's technology community.",
		description:
			"Join product builders, software engineers, founders, and technology leaders for a full day of talks and hands-on conversations. Explore responsible AI, modern cloud architecture, and the products shaping Bangladesh's digital future, then meet the speakers and fellow builders during the closing networking session.",
		categorySlug: "technology",
		format: EventFormat.IN_PERSON,
		venueName: "International Convention Center",
		address: "Agrabad Commercial Area",
		city: "Chattogram",
		country: "Bangladesh",
		bannerUrl:
			"https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&w=1600&q=85",
		startDaysFromNow: 14,
		durationHours: 7,
		capacity: 200,
		ticketTypes: [
			{ name: "Regular", price: 500, totalQuantity: 150, maxPerBooking: 5 },
			{ name: "VIP", price: 1500, totalQuantity: 50, maxPerBooking: 2 },
		],
	},
	{
		title: "Dhaka Founders & Future Forum",
		slug: "dhaka-founders-future-forum",
		shortDescription:
			"Meet the people building the next generation of Bangladeshi businesses.",
		description:
			"An energetic forum for startup founders, investors, and aspiring entrepreneurs. Hear candid lessons on finding product-market fit, building resilient teams, and raising capital in emerging markets. The program includes moderated founder stories, practical pitch feedback, and an open networking reception.",
		categorySlug: "business",
		format: EventFormat.IN_PERSON,
		venueName: "Bangladesh-China Friendship Conference Center",
		address: "Agargaon, Sher-e-Bangla Nagar",
		city: "Dhaka",
		country: "Bangladesh",
		bannerUrl:
			"https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1600&q=85",
		startDaysFromNow: 22,
		durationHours: 5,
		capacity: 300,
		ticketTypes: [
			{ name: "Forum Pass", price: 800, totalQuantity: 240, maxPerBooking: 5 },
			{
				name: "Founder Pass",
				price: 1800,
				totalQuantity: 60,
				maxPerBooking: 2,
			},
		],
	},
	{
		title: "Riverfront Indie Music Night",
		slug: "riverfront-indie-music-night",
		shortDescription:
			"An open-air evening of independent music beside the Karnaphuli River.",
		description:
			"Spend an evening discovering Bangladesh's independent music scene with three original bands and a guest acoustic set. Food stalls, a riverside viewing area, and an accessible family zone make this a welcoming night out for music fans. Gates open early so guests can enjoy the sunset before the first performance.",
		categorySlug: "music",
		format: EventFormat.IN_PERSON,
		venueName: "Patenga Riverside Grounds",
		address: "Patenga Sea Beach Road",
		city: "Chattogram",
		country: "Bangladesh",
		bannerUrl:
			"https://images.unsplash.com/photo-1506157786151-b8491531f063?auto=format&fit=crop&w=1600&q=85",
		startDaysFromNow: 30,
		durationHours: 6,
		capacity: 1200,
		ticketTypes: [
			{
				name: "General Admission",
				price: 600,
				totalQuantity: 1000,
				maxPerBooking: 6,
			},
			{ name: "Front Row", price: 1600, totalQuantity: 200, maxPerBooking: 4 },
		],
	},
	{
		title: "Designing Better Digital Classrooms",
		slug: "designing-better-digital-classrooms",
		shortDescription:
			"A practical education summit for teachers and learning designers.",
		description:
			"Educators, school leaders, and learning designers come together to share practical approaches to digital teaching. Sessions cover inclusive lesson design, formative assessment, low-bandwidth learning tools, and student wellbeing. Take home adaptable classroom activities and connect with peers from across the country.",
		categorySlug: "education",
		format: EventFormat.HYBRID,
		venueName: "BRAC Centre Inn",
		address: "Mohakhali Commercial Area",
		city: "Dhaka",
		country: "Bangladesh",
		onlineUrl: "https://eventsphere.example.com/classroom-summit",
		bannerUrl:
			"https://images.unsplash.com/photo-1523580494863-6f3031224c94?auto=format&fit=crop&w=1600&q=85",
		startDaysFromNow: 38,
		durationHours: 6,
		capacity: 250,
		ticketTypes: [
			{ name: "Online Pass", price: 300, totalQuantity: 150, maxPerBooking: 5 },
			{
				name: "In-person Pass",
				price: 900,
				totalQuantity: 100,
				maxPerBooking: 3,
			},
		],
	},
	{
		title: "Cox's Bazar Coastal Run",
		slug: "coxs-bazar-coastal-run",
		shortDescription:
			"A community 5K and 10K run along the world's longest natural sea beach.",
		description:
			"Start your morning with a timed 5K or 10K route along Cox's Bazar's coastline. Every registration includes a race bib, water stations, medical support, and a finisher medal. Runners of all experience levels are welcome, with a relaxed community wave and a dedicated competitive start.",
		categorySlug: "sports",
		format: EventFormat.IN_PERSON,
		venueName: "Laboni Beach Event Point",
		address: "Laboni Beach Road",
		city: "Cox's Bazar",
		country: "Bangladesh",
		bannerUrl:
			"https://images.unsplash.com/photo-1452626038306-9aae5e071dd3?auto=format&fit=crop&w=1600&q=85",
		startDaysFromNow: 46,
		durationHours: 4,
		capacity: 800,
		ticketTypes: [
			{
				name: "Community 5K",
				price: 400,
				totalQuantity: 500,
				maxPerBooking: 5,
			},
			{ name: "Timed 10K", price: 700, totalQuantity: 300, maxPerBooking: 4 },
		],
	},
	{
		title: "Make It Move: Motion Design Lab",
		slug: "make-it-move-motion-design-lab",
		shortDescription:
			"A hands-on animation workshop for curious digital creatives.",
		description:
			"Build a polished animated social graphic from the first sketch to the final export in this small-group workshop. A working motion designer will guide participants through timing, easing, visual hierarchy, and a practical production workflow. Bring a laptop; a starter asset pack and guided exercises are included.",
		categorySlug: "workshop",
		format: EventFormat.IN_PERSON,
		venueName: "Chattogram Creative Hub",
		address: "Nasirabad Housing Society",
		city: "Chattogram",
		country: "Bangladesh",
		bannerUrl:
			"https://images.unsplash.com/photo-1552664730-d307ca884978?auto=format&fit=crop&w=1600&q=85",
		startDaysFromNow: 54,
		durationHours: 5,
		capacity: 60,
		ticketTypes: [
			{
				name: "Workshop Seat",
				price: 1200,
				totalQuantity: 45,
				maxPerBooking: 2,
			},
			{ name: "Studio Seat", price: 2200, totalQuantity: 15, maxPerBooking: 1 },
		],
	},
	{
		title: "Stories in Color: Contemporary Art Weekend",
		slug: "stories-in-color-contemporary-art-weekend",
		shortDescription:
			"Explore new work by emerging artists from across Bangladesh.",
		description:
			"This weekend exhibition brings together emerging painters, illustrators, and mixed-media artists exploring identity, memory, and the changing city. Visitors can join guided gallery walks, meet participating artists, and take part in a family-friendly printmaking activity. All proceeds from the opening-day art auction support local arts education.",
		categorySlug: "arts-culture",
		format: EventFormat.IN_PERSON,
		venueName: "Zainul Gallery",
		address: "University of Chittagong",
		city: "Chattogram",
		country: "Bangladesh",
		bannerUrl:
			"https://images.unsplash.com/photo-1579783902614-a3fb3927b6a5?auto=format&fit=crop&w=1600&q=85",
		startDaysFromNow: 62,
		durationHours: 8,
		capacity: 400,
		ticketTypes: [
			{ name: "Day Entry", price: 250, totalQuantity: 350, maxPerBooking: 6 },
			{
				name: "Opening Preview",
				price: 900,
				totalQuantity: 50,
				maxPerBooking: 2,
			},
		],
	},
	{
		title: "Green Cities Bangladesh Conference",
		slug: "green-cities-bangladesh-conference",
		shortDescription:
			"Local ideas for cooler, healthier, more climate-resilient cities.",
		description:
			"Urban planners, community organizers, researchers, and local government teams share solutions for greener and more resilient neighborhoods. The day features case studies on urban trees, walkable streets, waste reduction, and flood adaptation, followed by a collaborative design session focused on practical ideas for Dhaka.",
		categorySlug: "business",
		format: EventFormat.HYBRID,
		venueName: "The Westin Dhaka",
		address: "Gulshan-2",
		city: "Dhaka",
		country: "Bangladesh",
		onlineUrl: "https://eventsphere.example.com/green-cities",
		bannerUrl:
			"https://images.unsplash.com/photo-1519389950473-47ba0277781c?auto=format&fit=crop&w=1600&q=85",
		startDaysFromNow: 70,
		durationHours: 7,
		capacity: 350,
		ticketTypes: [
			{
				name: "Virtual Delegate",
				price: 400,
				totalQuantity: 200,
				maxPerBooking: 5,
			},
			{
				name: "On-site Delegate",
				price: 1400,
				totalQuantity: 150,
				maxPerBooking: 3,
			},
		],
	},
	{
		title: "Sylhet Tea Trails & Photography Walk",
		slug: "sylhet-tea-trails-photography-walk",
		shortDescription:
			"A guided landscape photography walk through Sylhet's tea gardens.",
		description:
			"Join a local photographer for a slow-paced morning walk through the tea gardens outside Sylhet. Learn to work with changing natural light, compose portraits with permission, and tell a visual story of the landscape. The small-group experience includes local tea and transport from the city center; all camera types and phones are welcome.",
		categorySlug: "arts-culture",
		format: EventFormat.IN_PERSON,
		venueName: "Malnicherra Tea Estate Visitor Gate",
		address: "Airport Road",
		city: "Sylhet",
		country: "Bangladesh",
		bannerUrl:
			"https://images.unsplash.com/photo-1470252649378-9c29740c9fa8?auto=format&fit=crop&w=1600&q=85",
		startDaysFromNow: 78,
		durationHours: 4,
		capacity: 35,
		ticketTypes: [
			{ name: "Walk Ticket", price: 800, totalQuantity: 25, maxPerBooking: 2 },
			{
				name: "Walk + Photo Review",
				price: 1400,
				totalQuantity: 10,
				maxPerBooking: 1,
			},
		],
	},
	{
		title: "Open Source Builders Meetup",
		slug: "open-source-builders-meetup",
		shortDescription:
			"A welcoming evening to learn, collaborate, and contribute to open source.",
		description:
			"Whether you are making your first pull request or maintaining a popular project, this community meetup offers a friendly place to learn together. Short talks introduce contribution workflows, documentation, and project sustainability, then small groups pair up to work on beginner-friendly issues. Bring a laptop and a project idea; no prior contribution experience is needed.",
		categorySlug: "technology",
		format: EventFormat.ONLINE,
		onlineUrl: "https://eventsphere.example.com/open-source-meetup",
		city: "Online",
		country: "Bangladesh",
		bannerUrl:
			"https://images.unsplash.com/photo-1521737711867-e3b97375f902?auto=format&fit=crop&w=1600&q=85",
		startDaysFromNow: 86,
		durationHours: 3,
		capacity: 500,
		ticketTypes: [
			{
				name: "Community Seat",
				price: 0,
				totalQuantity: 450,
				maxPerBooking: 5,
			},
			{
				name: "Supporter Seat",
				price: 300,
				totalQuantity: 50,
				maxPerBooking: 2,
			},
		],
	},
];

const createEventStartAt = (daysFromNow: number) => {
	const startAt = new Date();
	startAt.setUTCDate(startAt.getUTCDate() + daysFromNow);
	startAt.setUTCHours(3, 0, 0, 0);
	return startAt;
};

export const seedDemoEvents = async (organization: {
	id: string;
	ownerId: string;
}) => {
	const categorySlugs = [
		...new Set(demoEvents.map((event) => event.categorySlug)),
	];
	const categories = await prisma.eventCategory.findMany({
		where: { slug: { in: categorySlugs }, isActive: true },
		select: { id: true, slug: true },
	});
	const categoriesBySlug = new Map(
		categories.map((category) => [category.slug, category.id]),
	);
	const missingCategories = categorySlugs.filter(
		(slug) => !categoriesBySlug.has(slug),
	);
	if (missingCategories.length) {
		throw new Error(
			`Active event categories not found: ${missingCategories.join(", ")}`,
		);
	}

	const seededEvents = [];
	for (const definition of demoEvents) {
		const categoryId = categoriesBySlug.get(definition.categorySlug);
		if (!categoryId) {
			throw new Error(
				`Active event category not found: ${definition.categorySlug}`,
			);
		}
		const startAt = createEventStartAt(definition.startDaysFromNow);
		const endAt = new Date(startAt);
		endAt.setUTCHours(endAt.getUTCHours() + definition.durationHours);
		const eventData = {
			organizerId: organization.ownerId,
			organizationId: organization.id,
			categoryId,
			title: definition.title,
			shortDescription: definition.shortDescription,
			description: definition.description,
			format: definition.format,
			visibility: EventVisibility.PUBLIC,
			venueName: definition.venueName ?? null,
			address: definition.address ?? null,
			city: definition.city,
			country: definition.country,
			onlineUrl: definition.onlineUrl ?? null,
			timezone: "Asia/Dhaka",
			startAt,
			endAt,
			status: EventStatus.PUBLISHED,
			publishedAt: new Date(),
			bannerUrl: definition.bannerUrl,
			capacity: definition.capacity,
		};
		const event = await prisma.event.upsert({
			where: { slug: definition.slug },
			update: eventData,
			create: { ...eventData, slug: definition.slug },
		});
		seededEvents.push({ event, ticketTypes: definition.ticketTypes });
		console.log(`Demo event ready: ${event.title} (${event.id})`);
	}

	return seededEvents;
};

export const seedDemoTicketTypes = async (
	event: { id: string; startAt: Date },
	ticketTypes: ReadonlyArray<{
		name: string;
		price: number;
		totalQuantity: number;
		maxPerBooking: number;
	}>,
) => {
	const result = [];

	for (const ticketType of ticketTypes) {
		result.push(
			await prisma.ticketType.upsert({
				where: {
					eventId_name: { eventId: event.id, name: ticketType.name },
				},
				update: {
					description: `${ticketType.name} admission`,
					price: ticketType.price,
					totalQuantity: ticketType.totalQuantity,
					maxPerBooking: ticketType.maxPerBooking,
					saleStartsAt: new Date(),
					saleEndsAt: event.startAt,
					status: "ACTIVE",
				},
				create: {
					...ticketType,
					description: `${ticketType.name} admission`,
					eventId: event.id,
					minPerBooking: 1,
					saleStartsAt: new Date(),
					saleEndsAt: event.startAt,
				},
			}),
		);
	}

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
	const events = await seedDemoEvents(organization);
	for (const { event, ticketTypes } of events) {
		await seedDemoTicketTypes(event, ticketTypes);
	}
	await seedDemoPromoCode(events[0].event);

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
