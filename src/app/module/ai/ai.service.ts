import type { Request, Response } from "express";
import httpStatus from "http-status";
import {
	BookingStatus,
	EventFormat,
	EventStatus,
	EventVisibility,
	Role,
	TicketStatus,
	TicketTypeStatus,
} from "../../../generated/prisma/enums";
import { AppError } from "../../errors/AppError";
import { getAuthUser } from "../../middleware/checkAuth";
import { prisma } from "../../lib/prisma";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";

interface GenerateDescriptionInput {
	title: string;
	category?: string;
	categoryId?: string;
	format?: "IN_PERSON" | "ONLINE" | "HYBRID";
	date?: string;
	location?: string;
	highlights?: string[];
	targetAudience?: string;
	tone?: string;
}

interface ParsedFeedbackSummary {
	summary: string;
	positiveFeedback: string[];
	negativeFeedback: string[];
	suggestions: string[];
}

function formatEventFormatLabel(format?: string): string {
	switch (format) {
		case "ONLINE":
			return "online";
		case "HYBRID":
			return "hybrid (in-person and online)";
		case "IN_PERSON":
			return "in-person";
		default:
			return "";
	}
}

function stripJsonCodeFences(raw: string): string {
	return raw
		.trim()
		.replace(/^```(?:json)?\s*/i, "")
		.replace(/\s*```$/, "")
		.trim();
}

function cleanStringArray(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	return value
		.map((item) => (typeof item === "string" ? item.trim() : ""))
		.filter(Boolean);
}

type ChatMessage = {
	role: "system" | "user" | "assistant";
	content: string;
};

interface ChatHistoryItem {
	role: "user" | "assistant";
	content: string;
}

interface ChatInput {
	message: string;
	history?: ChatHistoryItem[];
	currentPath?: string;
}

interface ChatEventCandidate {
	id: string;
	title: string;
	categoryName: string;
	categorySlug: string;
	format: EventFormat;
	city: string | null;
	venueName: string | null;
	startAt: string;
	minPrice: number | null;
	bannerUrl: string | null;
	availableSeats: number | null;
	searchText: string;
	startMs: number;
}

interface ChatQuickAction {
	label: string;
	href: string;
}

interface ParsedChatIntent {
	matchedCategories: string[];
	matchedLocations: string[];
	matchedFormat: EventFormat | null;
	isFree: boolean;
	maxPrice: number | null;
	timeframe: "today" | "weekend" | "upcoming" | null;
	isEventDiscovery: boolean;
	isBookingHowTo: boolean;
	isMyTickets: boolean;
	isRefund: boolean;
	isBecomeOrganizer: boolean;
	isOrganizerCreateEvent: boolean;
	isOrganizerPromo: boolean;
	isOrganizerCheckIn: boolean;
	isOrganizerAnalyticsAi: boolean;
	isAdminHelp: boolean;
	isGreeting: boolean;
}

const CATEGORY_SYNONYMS: Record<string, string[]> = {
	music: ["music", "concert", "concerts", "gig", "band", "live show", "গান", "কনসার্ট"],
	concert: ["concert", "concerts", "music", "gig", "band", "কনসার্ট", "গান"],
	tech: ["tech", "technology", "coding", "developer", "ai", "hackathon", "software", "programming", "টেক"],
	workshop: ["workshop", "workshops", "seminar", "bootcamp", "training", "class", "ওয়ার্কশপ"],
	sport: ["sport", "sports", "football", "cricket", "marathon", "tournament", "খেলা"],
	campus: ["campus", "fest", "university", "college", "student", "ক্যাম্পাস"],
	business: ["business", "conference", "startup", "networking", "summit", "entrepreneur", "কনফারেন্স"],
	art: ["art", "exhibition", "gallery", "culture", "cultural", "drama", "theatre", "আর্ট"],
	food: ["food", "culinary", "festival", "dining", "cafe", "খাবার"],
	comedy: ["comedy", "standup", "stand-up", "show", "কমেডি"],
};

const LOCATION_ALIASES: Array<{ canonical: string; terms: string[] }> = [
	{ canonical: "dhaka", terms: ["dhaka", "ঢাকা"] },
	{ canonical: "chattogram", terms: ["chattogram", "chittagong", "ctg", "চট্টগ্রাম"] },
	{ canonical: "sylhet", terms: ["sylhet", "সিলেট"] },
	{ canonical: "rajshahi", terms: ["rajshahi", "রাজশাহী"] },
	{ canonical: "khulna", terms: ["khulna", "খুলনা"] },
	{ canonical: "cox's bazar", terms: ["cox's bazar", "coxs bazar", "cox bazar", "কক্সবাজার"] },
	{ canonical: "gazipur", terms: ["gazipur", "গাজীপুর"] },
	{ canonical: "uttara", terms: ["uttara", "উত্তরা"] },
	{ canonical: "banani", terms: ["banani", "বনানী"] },
	{ canonical: "gulshan", terms: ["gulshan", "গুলশান"] },
	{ canonical: "dhanmondi", terms: ["dhanmondi", "ধানমন্ডি"] },
	{ canonical: "mirpur", terms: ["mirpur", "মিরপুর"] },
	{ canonical: "bashundhara", terms: ["bashundhara", "iccb", "বসুন্ধরা"] },
];

async function callOpenRouterMessages(
	messages: ChatMessage[],
	timeoutMsOverride?: number,
): Promise<string | null> {
	const apiKey = process.env.OPENROUTER_API_KEY?.trim();
	if (!apiKey) return null;

	const model = process.env.OPENROUTER_MODEL?.trim() || "openrouter/free";
	const baseUrl = (
		process.env.OPENROUTER_BASE_URL?.trim() || "https://openrouter.ai/api/v1"
	).replace(/\/+$/, "");
	const defaultTimeout = Number.parseInt(
		process.env.AI_TIMEOUT_MS || "20000",
		10,
	);
	const timeoutMs =
		timeoutMsOverride ??
		(Number.isFinite(defaultTimeout) && defaultTimeout > 0
			? defaultTimeout
			: 20000);

	const controller = new AbortController();
	const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

	try {
		const response = await fetch(`${baseUrl}/chat/completions`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Authorization: `Bearer ${apiKey}`,
			},
			body: JSON.stringify({
				model,
				messages,
			}),
			signal: controller.signal,
		});

		if (!response.ok) {
			return null;
		}

		const data = (await response.json()) as {
			choices?: Array<{ message?: { content?: string } }>;
		};
		const content = data.choices?.[0]?.message?.content?.trim();
		return content || null;
	} catch {
		return null;
	} finally {
		clearTimeout(timeoutId);
	}
}

async function callOpenRouter(prompt: string): Promise<string | null> {
	return callOpenRouterMessages([{ role: "user", content: prompt }], 30000);
}

/**
 * Fallback description built strictly from the supplied event details
 * (never invents fake dates, venues, or speakers).
 */
function buildFallbackDescription(input: GenerateDescriptionInput): string {
	const title = input.title.trim();
	const category = input.category?.trim();
	const formatLabel = formatEventFormatLabel(input.format);
	const tone = input.tone?.trim().toLowerCase() || "professional";
	const highlights = (input.highlights ?? [])
		.map((h) => h.trim())
		.filter(Boolean);

	const eventKind = [formatLabel, category].filter(Boolean).join(" ");
	const qualifier = eventKind ? ` ${eventKind} event` : " event";

	let opening: string;
	if (tone === "casual") {
		opening = `Join us for ${title} — a lively${qualifier} designed to bring people together for a memorable experience.`;
	} else if (tone === "creative") {
		opening = `Step into ${title}, a distinctive${qualifier} where energy, ideas, and community come together.`;
	} else {
		opening = `Welcome to ${title}, an engaging${qualifier} crafted to deliver a seamless and memorable experience for every attendee.`;
	}

	const scheduleParts: string[] = [];
	if (input.date?.trim()) scheduleParts.push(`on ${input.date.trim()}`);
	if (input.location?.trim()) scheduleParts.push(`at ${input.location.trim()}`);
	if (scheduleParts.length > 0) {
		opening += ` Happening ${scheduleParts.join(" ")}.`;
	}

	const paragraphs: string[] = [opening];

	if (highlights.length > 0) {
		paragraphs.push(`Key highlights include: ${highlights.join(", ")}.`);
	} else if (category) {
		paragraphs.push(
			`Expect a thoughtfully organized ${category.toLowerCase()} experience featuring clear schedules, smooth entry, and dedicated attendee support.`,
		);
	}

	const audienceLine = input.targetAudience?.trim()
		? `Ideal for ${input.targetAudience.trim()}.`
		: "Open to everyone looking to be part of this experience.";
	const closingLine =
		input.format === "ONLINE"
			? `${audienceLine} Reserve your spot now and receive your access details instantly upon confirmation.`
			: `${audienceLine} Reserve your tickets early and get instant QR digital passes delivered right after checkout for fast gate check-in.`;

	paragraphs.push(closingLine);

	return paragraphs.join("\n\n");
}

async function generateEventDescription(
	input: GenerateDescriptionInput,
): Promise<string> {
	const details: string[] = [`- Title: ${input.title}`];
	if (input.category) details.push(`- Category: ${input.category}`);
	if (input.format) details.push(`- Format: ${input.format}`);
	if (input.date) details.push(`- Date: ${input.date}`);
	if (input.location) details.push(`- Location: ${input.location}`);
	if (input.targetAudience)
		details.push(`- Target audience: ${input.targetAudience}`);
	if (input.tone) details.push(`- Tone: ${input.tone}`);
	if (input.highlights?.length) {
		details.push(`- Highlights: ${input.highlights.join(", ")}`);
	}

	const prompt = [
		"Write a compelling, clean, 2 to 3 paragraph event description for an event ticketing platform.",
		"Use ONLY the provided details below. Do NOT invent specific dates, venues, ticket prices, or speaker names that were not provided.",
		"Return plain text only (no markdown headings or quotes).",
		"",
		"Event details:",
		...details,
	].join("\n");

	const aiText = await callOpenRouter(prompt);
	return aiText ?? buildFallbackDescription(input);
}

function buildDeterministicSummary(
	averageRating: number,
	totalReviews: number,
	positiveFeedback: string[],
	negativeFeedback: string[],
): string {
	if (totalReviews === 0) {
		return "No approved attendee reviews are available for this event yet. Once attendees submit reviews after the event, insights will appear here.";
	}

	const parts: string[] = [
		`Based on ${totalReviews} approved ${
			totalReviews === 1 ? "review" : "reviews"
		}, the average rating is ${averageRating.toFixed(1)}/5.`,
	];

	if (positiveFeedback.length > 0 && negativeFeedback.length > 0) {
		parts.push(
			"Attendees shared strong positive feedback alongside a few areas that can be improved in future editions.",
		);
	} else if (positiveFeedback.length > 0) {
		parts.push("Overall sentiment is strongly positive.");
	} else if (negativeFeedback.length > 0) {
		parts.push(
			"Several attendees raised concerns that are worth reviewing before the next event.",
		);
	}

	return parts.join(" ");
}

async function generateAiFeedbackSummary(input: {
	averageRating: number;
	totalReviews: number;
	positiveCount: number;
	negativeCount: number;
	comments: string[];
}): Promise<ParsedFeedbackSummary | null> {
	if (input.totalReviews === 0 || input.comments.length === 0) {
		return null;
	}

	const commentsText = input.comments.map((c) => `- "${c}"`).join("\n");
	const prompt = `
You are an event feedback summarizer. Based on the following approved review data, generate a concise, meaningful summary in pure JSON format.

Review Data:
- Average Rating: ${input.averageRating.toFixed(1)} / 5
- Total Approved Reviews: ${input.totalReviews}
- Positive Reviews (>=4 stars): ${input.positiveCount}
- Negative Reviews (<=2 stars): ${input.negativeCount}
- Sample Comments:
${commentsText}

Return ONLY a valid JSON object with these exact fields (no markdown fences, no extra text):
{
  "summary": "string",
  "positiveFeedback": ["string"],
  "negativeFeedback": ["string"],
  "suggestions": ["string"]
}`.trim();

	const raw = await callOpenRouter(prompt);
	if (!raw) return null;

	try {
		const parsed = JSON.parse(stripJsonCodeFences(raw)) as Record<
			string,
			unknown
		>;
		if (typeof parsed.summary !== "string" || !parsed.summary.trim()) {
			return null;
		}
		return {
			summary: parsed.summary.trim(),
			positiveFeedback: cleanStringArray(parsed.positiveFeedback),
			negativeFeedback: cleanStringArray(parsed.negativeFeedback),
			suggestions: cleanStringArray(parsed.suggestions),
		};
	} catch {
		return null;
	}
}

const summarizeEventFeedback = async (
	eventId: string,
	authUserRole: Role,
	authUserId: string,
) => {
	const event = await prisma.event.findUnique({
		where: { id: eventId },
		select: { id: true, organizerId: true, title: true },
	});

	if (!event) {
		throw new AppError(httpStatus.NOT_FOUND, "Event not found");
	}

	const isAdmin =
		authUserRole === Role.ADMIN || authUserRole === Role.SUPER_ADMIN;
	if (!isAdmin && event.organizerId !== authUserId) {
		throw new AppError(
			httpStatus.FORBIDDEN,
			"You are not authorized to access this event's feedback",
		);
	}

	const approvedReviews = await prisma.review.findMany({
		where: {
			eventId,
			status: "APPROVED",
		},
		select: {
			rating: true,
			comment: true,
		},
	});

	const totalReviews = approvedReviews.length;
	const averageRating =
		totalReviews > 0
			? Number(
					(
						approvedReviews.reduce((sum, r) => sum + r.rating, 0) / totalReviews
					).toFixed(2),
				)
			: 0;

	const positiveCount = approvedReviews.filter((r) => r.rating >= 4).length;
	const neutralCount = approvedReviews.filter((r) => r.rating === 3).length;
	const negativeCount = approvedReviews.filter((r) => r.rating <= 2).length;

	const toPct = (count: number) =>
		totalReviews > 0 ? Math.round((count / totalReviews) * 100) : 0;

	const sentimentLabel =
		totalReviews === 0
			? "No reviews yet"
			: positiveCount >= negativeCount && positiveCount >= neutralCount
				? "Positive"
				: negativeCount > positiveCount
					? "Needs attention"
					: "Mixed";

	const fallbackPositive = approvedReviews
		.filter((r) => r.rating >= 4)
		.map((r) => r.comment?.trim() ?? "")
		.filter(Boolean)
		.slice(0, 3);

	const fallbackNegative = approvedReviews
		.filter((r) => r.rating <= 2)
		.map((r) => r.comment?.trim() ?? "")
		.filter(Boolean)
		.slice(0, 3);

	const comments = approvedReviews
		.map((r) => r.comment?.trim() ?? "")
		.filter(Boolean)
		.slice(0, 10);

	const aiParsed = await generateAiFeedbackSummary({
		averageRating,
		totalReviews,
		positiveCount,
		negativeCount,
		comments,
	});

	const summary =
		aiParsed?.summary ??
		buildDeterministicSummary(
			averageRating,
			totalReviews,
			fallbackPositive,
			fallbackNegative,
		);
	const positiveFeedback = aiParsed?.positiveFeedback ?? fallbackPositive;
	const negativeFeedback = aiParsed?.negativeFeedback ?? fallbackNegative;
	const suggestions = aiParsed?.suggestions ?? [];
	const ratingSummary =
		totalReviews > 0
			? `${averageRating.toFixed(1)} / 5 from ${totalReviews} approved ${
					totalReviews === 1 ? "review" : "reviews"
				}`
			: "No approved reviews yet";

	return {
		eventId,
		averageRating,
		totalReviews,
		ratingSummary,
		sentiment: {
			positive: toPct(positiveCount),
			neutral: toPct(neutralCount),
			negative: toPct(negativeCount),
			label: sentimentLabel,
		},
		summary,
		highlights: positiveFeedback,
		improvements: [...negativeFeedback, ...suggestions],
		positiveFeedback,
		negativeFeedback,
		suggestions,
	};
};

function parseChatIntent(
	rawMessage: string,
	categories: Array<{ name: string; slug: string }>,
	cities: string[],
	events: ChatEventCandidate[],
): ParsedChatIntent {
	const msg = rawMessage.toLowerCase();

	const matchedCategories: string[] = [];
	for (const cat of categories) {
		const nameLower = cat.name.toLowerCase();
		const slugLower = cat.slug.toLowerCase();
		let matched = msg.includes(nameLower) || msg.includes(slugLower);
		if (!matched) {
			for (const [key, terms] of Object.entries(CATEGORY_SYNONYMS)) {
				if (nameLower.includes(key) || slugLower.includes(key)) {
					if (terms.some((term) => msg.includes(term))) {
						matched = true;
						break;
					}
				}
			}
		}
		if (matched && !matchedCategories.includes(cat.name)) {
			matchedCategories.push(cat.name);
		}
	}

	const matchedLocations: string[] = [];
	for (const city of cities) {
		const cityLower = city.toLowerCase();
		if (cityLower && msg.includes(cityLower)) {
			matchedLocations.push(cityLower);
		}
	}
	for (const alias of LOCATION_ALIASES) {
		if (
			alias.terms.some((term) => msg.includes(term)) &&
			!matchedLocations.includes(alias.canonical)
		) {
			matchedLocations.push(alias.canonical);
		}
	}

	let matchedFormat: EventFormat | null = null;
	if (/\b(online|virtual|zoom|remote|অনলাইন)\b/i.test(rawMessage)) {
		matchedFormat = EventFormat.ONLINE;
	} else if (/\b(hybrid|হাইব্রিড)\b/i.test(rawMessage)) {
		matchedFormat = EventFormat.HYBRID;
	} else if (/\b(in[\s-]?person|offline|venue|অফলাইন)\b/i.test(rawMessage)) {
		matchedFormat = EventFormat.IN_PERSON;
	}

	const isFree = /\b(free|ফ্রি)\b|৳\s*0\b|\b0\s*(tk|bdt)\b/i.test(rawMessage);
	const budgetMatch = rawMessage.match(
		/(?:under|below|less than|max|within|budget|কম|নিচে)\s*(?:bdt|tk|৳)?\s*(\d{2,6})/i,
	);
	const maxPrice = budgetMatch?.[1] ? Number.parseInt(budgetMatch[1], 10) : null;

	let timeframe: "today" | "weekend" | "upcoming" | null = null;
	if (/\b(today|tonight|আজ|আজকে)\b/i.test(rawMessage)) {
		timeframe = "today";
	} else if (/\b(weekend|friday|saturday|উইকেন্ড|শুক্রবার|শনিবার)\b/i.test(rawMessage)) {
		timeframe = "weekend";
	} else if (/\b(upcoming|soon|next|আসন্ন|সামনে)\b/i.test(rawMessage)) {
		timeframe = "upcoming";
	}

	const matchesEventTitle = events.some((ev) => {
		const titleLower = ev.title.toLowerCase();
		return titleLower.length >= 4 && msg.includes(titleLower);
	});

	const isBookingHowTo =
		/\b(book|booking|buy|purchase|checkout|payment|bkash|sslcommerz|pay|order)\b|টিকেট কিন|পেমেন্ট|বিকাশ/i.test(
			rawMessage,
		);
	const isMyTickets =
		/\b(my ticket|my tickets|qr pass|qr code|download ticket|where is my ticket|ticket id)\b|আমার টিকেট/i.test(
			rawMessage,
		);
	const isRefund =
		/\b(refund|cancel booking|cancellation|money back)\b|রিফান্ড|ক্যানসেল/i.test(
			rawMessage,
		);
	const isBecomeOrganizer =
		/\b(become.*organizer|register.*organizer|apply.*organizer|organizer account|host an event|start organizing)\b|অর্গানাইজার হতে|অর্গানাইজার একাউন্ট/i.test(
			rawMessage,
		);
	const isOrganizerCreateEvent =
		/\b(create event|create an event|new event|publish event|event wizard|add event|event approval)\b|ইভেন্ট তৈরি|ইভেন্ট ক্রিয়েট/i.test(
			rawMessage,
		);
	const isOrganizerPromo =
		/\b(promo|promo code|coupon|discount|voucher)\b|প্রোমো|ডিসকাউন্ট/i.test(
			rawMessage,
		);
	const isOrganizerCheckIn =
		/\b(check[\s-]?in|scanner|scan qr|socket|live attendee|gate|verify ticket)\b|চেক[\s-]?ইন|স্ক্যান/i.test(
			rawMessage,
		);
	const isOrganizerAnalyticsAi =
		/\b(analytic|revenue|report|ai description|feedback summary|ai assistant|summarize feedback)\b/i.test(
			rawMessage,
		);
	const isAdminHelp =
		/\b(admin|moderate|moderation|approve organizer|super admin|audit)\b|অ্যাডমিন/i.test(
			rawMessage,
		);
	const isGreeting =
		/^(hi|hello|hey|salam|assalam|good\s+(morning|afternoon|evening)|হাই|হ্যালো|সালাম)\b/i.test(
			rawMessage.trim(),
		);

	const asksForEvents =
		/\b(event|events|show|suggest|recommend|find|list|what'?s on|popular|featured|category|categories|location|city|near|where)\b|ইভেন্ট|সাজেস্ট|কোথায়/i.test(
			rawMessage,
		);

	const hasStrongSpecificHelp =
		isBookingHowTo ||
		isMyTickets ||
		isRefund ||
		isBecomeOrganizer ||
		isOrganizerCreateEvent ||
		isOrganizerPromo ||
		isOrganizerCheckIn ||
		isOrganizerAnalyticsAi ||
		isAdminHelp;

	const isEventDiscovery =
		matchesEventTitle ||
		matchedCategories.length > 0 ||
		matchedLocations.length > 0 ||
		matchedFormat !== null ||
		isFree ||
		maxPrice !== null ||
		timeframe !== null ||
		(asksForEvents && !hasStrongSpecificHelp);

	return {
		matchedCategories,
		matchedLocations,
		matchedFormat,
		isFree,
		maxPrice,
		timeframe,
		isEventDiscovery,
		isBookingHowTo,
		isMyTickets,
		isRefund,
		isBecomeOrganizer,
		isOrganizerCreateEvent,
		isOrganizerPromo,
		isOrganizerCheckIn,
		isOrganizerAnalyticsAi,
		isAdminHelp,
		isGreeting,
	};
}

function selectSuggestedEvents(
	events: ChatEventCandidate[],
	intent: ParsedChatIntent,
): { suggested: ChatEventCandidate[]; strictMatchFound: boolean } {
	if (!intent.isEventDiscovery || events.length === 0) {
		return { suggested: [], strictMatchFound: false };
	}

	const nowMs = Date.now();
	const hasExplicitFilter =
		intent.matchedCategories.length > 0 ||
		intent.matchedLocations.length > 0 ||
		intent.matchedFormat !== null ||
		intent.isFree ||
		intent.maxPrice !== null;

	const scored = events.map((ev) => {
		let score = 0;
		let matchesAllFilters = true;

		if (ev.startMs >= nowMs) {
			score += 3;
		}

		if (intent.matchedCategories.length > 0) {
			const catHit = intent.matchedCategories.some(
				(c) => c.toLowerCase() === ev.categoryName.toLowerCase(),
			);
			if (catHit) {
				score += 12;
			} else {
				matchesAllFilters = false;
			}
		}

		if (intent.matchedLocations.length > 0) {
			const locHit = intent.matchedLocations.some((loc) =>
				ev.searchText.includes(loc),
			);
			if (locHit) {
				score += 12;
			} else {
				matchesAllFilters = false;
			}
		}

		if (intent.matchedFormat) {
			if (ev.format === intent.matchedFormat) {
				score += 8;
			} else {
				matchesAllFilters = false;
			}
		}

		if (intent.isFree) {
			if (ev.minPrice !== null && ev.minPrice <= 0) {
				score += 10;
			} else {
				matchesAllFilters = false;
			}
		} else if (intent.maxPrice !== null) {
			if (ev.minPrice !== null && ev.minPrice <= intent.maxPrice) {
				score += 8;
			} else {
				matchesAllFilters = false;
			}
		}

		if (intent.timeframe === "today") {
			const today = new Date();
			const start = new Date(ev.startMs);
			if (
				start.getUTCFullYear() === today.getUTCFullYear() &&
				start.getUTCMonth() === today.getUTCMonth() &&
				start.getUTCDate() === today.getUTCDate()
			) {
				score += 8;
			}
		} else if (intent.timeframe === "weekend") {
			const day = new Date(ev.startMs).getDay();
			if (day === 5 || day === 6) {
				score += 6;
			}
		}

		return { ev, score, matchesAllFilters };
	});

	if (hasExplicitFilter) {
		const strictMatches = scored
			.filter((item) => item.matchesAllFilters)
			.sort((a, b) => b.score - a.score || a.ev.startMs - b.ev.startMs)
			.slice(0, 3)
			.map((item) => item.ev);

		if (strictMatches.length > 0) {
			return { suggested: strictMatches, strictMatchFound: true };
		}

		const fallbackUpcoming = scored
			.sort((a, b) => b.score - a.score || a.ev.startMs - b.ev.startMs)
			.slice(0, 3)
			.map((item) => item.ev);
		return { suggested: fallbackUpcoming, strictMatchFound: false };
	}

	const topUpcoming = scored
		.sort((a, b) => b.score - a.score || a.ev.startMs - b.ev.startMs)
		.slice(0, 3)
		.map((item) => item.ev);

	return { suggested: topUpcoming, strictMatchFound: true };
}

function getQuickActionsForRole(
	role: "GUEST" | Role,
	intent: ParsedChatIntent,
): ChatQuickAction[] {
	const actions: ChatQuickAction[] = [];
	const pushUnique = (label: string, href: string) => {
		if (!actions.some((a) => a.href === href) && actions.length < 3) {
			actions.push({ label, href });
		}
	};

	if (role === Role.ADMIN || role === Role.SUPER_ADMIN) {
		if (intent.isAdminHelp) {
			pushUnique("Admin Dashboard", "/admin");
			pushUnique("Organizer Approvals", "/admin/organizers");
			pushUnique("Event Moderation", "/admin/events");
		} else if (intent.isRefund) {
			pushUnique("Refund Queue", "/admin/refunds");
			pushUnique("Admin Dashboard", "/admin");
		} else {
			pushUnique("Admin Dashboard", "/admin");
			pushUnique("Explore Events", "/events");
			pushUnique("Event Moderation", "/admin/events");
		}
		return actions;
	}

	if (role === Role.ORGANIZER) {
		if (intent.isOrganizerCreateEvent) {
			pushUnique("Create Event", "/organizer/events/new");
			pushUnique("My Events", "/organizer/events");
		} else if (intent.isOrganizerPromo) {
			pushUnique("Promo Codes", "/organizer/promos");
			pushUnique("Organizer Dashboard", "/organizer");
		} else if (intent.isOrganizerCheckIn) {
			pushUnique("QR Check-in", "/organizer/check-in");
			pushUnique("Gate Scanner", "/scanner");
		} else if (intent.isOrganizerAnalyticsAi) {
			pushUnique("AI Assistant", "/organizer/ai-assistant");
			pushUnique("Analytics", "/organizer/analytics");
		} else {
			pushUnique("Organizer Dashboard", "/organizer");
			pushUnique("Create Event", "/organizer/events/new");
			pushUnique("Explore Events", "/events");
		}
		return actions;
	}

	if (role === Role.EVENT_STAFF) {
		pushUnique("QR Check-in Scanner", "/scanner");
		pushUnique("Explore Events", "/events");
		return actions;
	}

	if (role === Role.ATTENDEE) {
		if (intent.isMyTickets || intent.isRefund) {
			pushUnique("My Tickets", "/my-tickets");
			pushUnique("Profile & Orders", "/dashboard");
		} else if (intent.isBecomeOrganizer) {
			pushUnique("Apply as Organizer", "/register?role=organizer");
			pushUnique("Explore Events", "/events");
		} else {
			pushUnique("Explore Events", "/events");
			pushUnique("My Tickets", "/my-tickets");
			pushUnique("Profile & Orders", "/dashboard");
		}
		return actions;
	}

	// GUEST
	if (intent.isBecomeOrganizer) {
		pushUnique("Apply as Organizer", "/register?role=organizer");
		pushUnique("Sign In", "/login");
	} else {
		pushUnique("Explore Events", "/events");
		pushUnique("Apply as Organizer", "/register?role=organizer");
		pushUnique("Sign In", "/login");
	}
	return actions;
}

function formatShortDate(iso: string): string {
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return iso;
	return d.toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		year: "numeric",
	});
}

function formatEventLine(ev: ChatEventCandidate): string {
	const price =
		ev.minPrice === null
			? "See tiers"
			: ev.minPrice <= 0
				? "Free"
				: `From ৳${ev.minPrice.toLocaleString("en-US")}`;
	const place = [ev.venueName, ev.city].filter(Boolean).join(", ") || ev.format;
	return `• ${ev.title} (${ev.categoryName}) — ${formatShortDate(ev.startAt)} • ${place} • ${price}`;
}

function buildSmartFallbackReply(input: {
	role: "GUEST" | Role;
	userName: string | null;
	intent: ParsedChatIntent;
	suggested: ChatEventCandidate[];
	strictMatchFound: boolean;
	availableCategories: string[];
	availableCities: string[];
	userStats: {
		confirmedBookingsCount: number;
		validTicketsCount: number;
		myEventsCount: number;
	};
}): string {
	const {
		role,
		userName,
		intent,
		suggested,
		strictMatchFound,
		availableCategories,
		availableCities,
		userStats,
	} = input;

	const greetingName = userName ? ` ${userName.split(" ")[0]}` : "";

	if (intent.isBecomeOrganizer) {
		return [
			"To become an Organizer on EventSphere:",
			"1. Click 'Apply as Organizer' below (opens /register?role=organizer).",
			"2. Select the Organizer account type, enter your Organization Name, and verify your email via OTP.",
			"3. Once an Admin approves your organization, you can publish events, set ticket tiers, create promo codes, and run live QR check-ins.",
		].join("\n");
	}

	if (intent.isOrganizerCreateEvent) {
		return [
			"You can launch an event in 5 quick steps from Create Event (/organizer/events/new):",
			"1. Basics — title, category, visibility, description (use 'Generate with AI'!), and banner URL.",
			"2. Venue & schedule — in-person/online/hybrid location and start/end dates.",
			"3. Tickets — multi-tier ticket pricing and capacity.",
			"4. Promo codes — optional percentage or fixed discounts.",
			"5. Review & submit — submit for approval and publish once approved.",
		].join("\n");
	}

	if (intent.isOrganizerPromo) {
		return [
			"Manage promo codes from Organizer → Promo Codes (/organizer/promos):",
			"• Create percentage or fixed-amount discount codes per event.",
			"• Set usage limits and validity dates so checkout validates discounts automatically.",
		].join("\n");
	}

	if (intent.isOrganizerCheckIn) {
		return [
			"EventSphere supports fast gate check-in with real-time Socket.IO updates:",
			"• Open /organizer/check-in or /scanner to scan attendee QR passes or verify by manual Ticket ID (TKT-2026-...).",
			"• Every scan instantly flags valid, already used, cancelled, refunded, or invalid tickets and updates the live attendee counter.",
		].join("\n");
	}

	if (intent.isOrganizerAnalyticsAi) {
		return [
			"Organizer analytics & AI tools:",
			"• Analytics (/organizer/analytics): track ticket sales, revenue, and event performance.",
			"• AI Assistant (/organizer/ai-assistant): generate polished event descriptions and summarize approved attendee feedback automatically.",
		].join("\n");
	}

	if (intent.isAdminHelp) {
		return [
			"Admin Console shortcuts (/admin):",
			"• Organizer Approvals (/admin/organizers): approve or reject pending organizer profiles.",
			"• Event Moderation (/admin/events): review, approve, or reject submitted events.",
			"• Refund Requests (/admin/refunds): process attendee refund requests.",
		].join("\n");
	}

	if (intent.isMyTickets) {
		const statsLine =
			role === "GUEST"
				? "Sign in first, then open My Tickets (/my-tickets) to view all your passes."
				: `You currently have ${userStats.validTicketsCount} valid ticket(s) and ${userStats.confirmedBookingsCount} confirmed booking(s). Open My Tickets (/my-tickets) to view your QR pass and Ticket ID.`;
		return `${statsLine}\nYou can show your QR code or Ticket ID at the event gate for quick entry.`;
	}

	if (intent.isRefund) {
		return [
			"To request a refund:",
			"1. Go to My Tickets (/my-tickets) or Profile & Orders (/dashboard).",
			"2. Select the confirmed booking and submit a refund request.",
			"3. Admins review requests in the Refund Queue (/admin/refunds) and update your booking status.",
		].join("\n");
	}

	if (intent.isBookingHowTo) {
		return [
			"Booking a ticket on EventSphere takes under a minute:",
			"1. Open any event from Explore Events (/events) and choose your ticket tier and quantity.",
			"2. Apply a promo code if you have one.",
			"3. Complete checkout via SSLCommerz (bKash, cards, mobile banking).",
			"4. Your digital QR ticket is issued instantly in My Tickets (/my-tickets).",
		].join("\n");
	}

	if (intent.isEventDiscovery) {
		if (suggested.length === 0) {
			return [
				"I couldn't find any published events right now.",
				availableCategories.length > 0
					? `Active categories: ${availableCategories.join(", ")}.`
					: "",
				"Check Explore Events (/events) or check back soon as organizers publish new events.",
			]
				.filter(Boolean)
				.join("\n");
		}

		const header = strictMatchFound
			? "Here are live events matching your request:"
			: "I didn't find an exact match for that filter, so here are our closest live upcoming events:";
		const lines = suggested.map(formatEventLine);
		const meta: string[] = [];
		if (availableCategories.length > 0) {
			meta.push(`Categories: ${availableCategories.slice(0, 6).join(", ")}`);
		}
		if (availableCities.length > 0) {
			meta.push(`Cities: ${availableCities.slice(0, 6).join(", ")}`);
		}

		return [header, ...lines, meta.length ? `\n${meta.join(" • ")}` : ""]
			.filter(Boolean)
			.join("\n");
	}

	if (intent.isGreeting) {
		const roleTip =
			role === Role.ORGANIZER
				? "Ask me about creating events, promo codes, QR check-in, analytics, or live event listings."
				: role === Role.ADMIN || role === Role.SUPER_ADMIN
					? "Ask me about organizer approvals, event moderation, refund queues, or live events."
					: role === Role.ATTENDEE
						? "Ask me for event suggestions by city or category, booking steps, your QR tickets, or refunds."
						: "Ask me for event suggestions by location or category, ticket booking steps, or how to become an organizer.";
		return `Hi${greetingName}! I'm EventSphere AI.\n${roleTip}`;
	}

	const summaryParts: string[] = [
		`I can help you with EventSphere (${role.toLowerCase().replace("_", " ")} view):`,
		"• Find live events by city (e.g. Dhaka, Chattogram), category (e.g. Music, Tech, Workshop), format (Online), or budget (Free / under 1000).",
		"• Ticket booking, QR passes, and refund steps.",
	];
	if (role === Role.ORGANIZER || role === Role.ADMIN || role === Role.SUPER_ADMIN) {
		summaryParts.push(
			"• Creating events, promo codes, QR gate check-in, live Socket.IO tracking, and AI tools.",
		);
	} else {
		summaryParts.push("• Applying for an Organizer account.");
	}
	if (availableCategories.length > 0) {
		summaryParts.push(`\nAvailable categories: ${availableCategories.slice(0, 6).join(", ")}`);
	}
	return summaryParts.join("\n");
}

const runSmartChat = async (input: ChatInput, req: Request) => {
	const userRole: "GUEST" | Role = req.user?.role ?? "GUEST";
	const userName = req.user?.name ?? null;
	const userId = req.user?.userId ?? null;

	const [categories, rawEvents, userStats] = await Promise.all([
		prisma.eventCategory.findMany({
			where: { isActive: true },
			orderBy: { sortOrder: "asc" },
			select: { name: true, slug: true },
		}),
		prisma.event.findMany({
			where: {
				status: EventStatus.PUBLISHED,
				visibility: EventVisibility.PUBLIC,
			},
			orderBy: { startAt: "asc" },
			take: 40,
			select: {
				id: true,
				title: true,
				shortDescription: true,
				bannerUrl: true,
				format: true,
				venueName: true,
				address: true,
				city: true,
				startAt: true,
				category: {
					select: { name: true, slug: true },
				},
				ticketTypes: {
					where: { status: TicketTypeStatus.ACTIVE },
					select: {
						price: true,
						totalQuantity: true,
						soldQuantity: true,
						reservedQuantity: true,
					},
				},
			},
		}),
		userId
			? Promise.all([
					prisma.booking.count({
						where: { userId, status: BookingStatus.CONFIRMED },
					}),
					prisma.ticket.count({
						where: { userId, status: TicketStatus.VALID },
					}),
					userRole === Role.ORGANIZER ||
					userRole === Role.ADMIN ||
					userRole === Role.SUPER_ADMIN
						? prisma.event.count({ where: { organizerId: userId } })
						: Promise.resolve(0),
				]).then(
					([confirmedBookingsCount, validTicketsCount, myEventsCount]) => ({
						confirmedBookingsCount,
						validTicketsCount,
						myEventsCount,
					}),
				)
			: Promise.resolve({
					confirmedBookingsCount: 0,
					validTicketsCount: 0,
					myEventsCount: 0,
				}),
	]);

	const events: ChatEventCandidate[] = rawEvents.map((ev) => {
		const prices = ev.ticketTypes.map((t) => Number(t.price));
		const minPrice = prices.length > 0 ? Math.min(...prices) : null;
		const availableSeats =
			ev.ticketTypes.length > 0
				? ev.ticketTypes.reduce(
						(sum, t) =>
							sum + Math.max(0, t.totalQuantity - t.soldQuantity - t.reservedQuantity),
						0,
					)
				: null;

		const searchText = [
			ev.title,
			ev.shortDescription ?? "",
			ev.category.name,
			ev.category.slug,
			ev.city ?? "",
			ev.venueName ?? "",
			ev.address ?? "",
			ev.format,
		]
			.join(" ")
			.toLowerCase();

		return {
			id: ev.id,
			title: ev.title,
			categoryName: ev.category.name,
			categorySlug: ev.category.slug,
			format: ev.format,
			city: ev.city,
			venueName: ev.venueName,
			startAt: ev.startAt.toISOString(),
			minPrice,
			bannerUrl: ev.bannerUrl,
			availableSeats,
			searchText,
			startMs: ev.startAt.getTime(),
		};
	});

	const availableCategories = categories.map((c) => c.name);
	const availableCities = Array.from(
		new Set(
			events
				.map((e) => e.city?.trim())
				.filter((city): city is string => Boolean(city)),
		),
	);

	const intent = parseChatIntent(
		input.message,
		categories,
		availableCities,
		events,
	);
	const { suggested, strictMatchFound } = selectSuggestedEvents(events, intent);
	const quickActions = getQuickActionsForRole(userRole, intent);

	const catalogPreview = events
		.slice(0, 12)
		.map(formatEventLine)
		.join("\n");

	const systemPrompt = [
		"You are EventSphere AI, a helpful, concise, role-aware assistant for EventSphere (an event management and ticketing platform in Bangladesh).",
		`Current user role: ${userRole}${userName ? ` (Name: ${userName})` : ""}.`,
		userId
			? `User stats: ${userStats.validTicketsCount} valid tickets, ${userStats.confirmedBookingsCount} confirmed bookings${
					userStats.myEventsCount > 0
						? `, ${userStats.myEventsCount} created events`
						: ""
				}.`
			: "User is browsing as a Guest (not signed in).",
		input.currentPath ? `User current page: ${input.currentPath}` : "",
		`Active categories: ${availableCategories.join(", ") || "None yet"}.`,
		`Active cities: ${availableCities.join(", ") || "None yet"}.`,
		"Live published events (ONLY reference events from this list; NEVER invent fake events):",
		catalogPreview || "(No published events currently in the database.)",
		"Platform facts:",
		"- Ticket checkout uses SSLCommerz (bKash, cards, mobile banking). QR tickets appear in /my-tickets.",
		"- Guests can register as an Organizer at /register?role=organizer (requires Organization Name + email OTP + admin approval).",
		"- Organizers create events at /organizer/events/new (5-step wizard with AI description button), manage promos at /organizer/promos, scan QR passes or manual Ticket IDs at /organizer/check-in or /scanner (with Socket.IO live counts), and summarize feedback at /organizer/ai-assistant.",
		"- Admins approve organizers (/admin/organizers), moderate events (/admin/events), and process refunds (/admin/refunds).",
		"Rules:",
		"- Reply in the same language as the user (English, Bangla, or Banglish).",
		"- Keep replies concise (2-6 short lines). Plain text only (no markdown headings).",
		"- Never fabricate events, prices, or venues.",
	]
		.filter(Boolean)
		.join("\n");

	const historyMessages: ChatMessage[] = (input.history ?? [])
		.slice(-6)
		.map((item) => ({
			role: item.role,
			content: item.content,
		}));

	const aiReply = await callOpenRouterMessages(
		[
			{ role: "system", content: systemPrompt },
			...historyMessages,
			{ role: "user", content: input.message },
		],
		20000,
	);

	const reply =
		aiReply ??
		buildSmartFallbackReply({
			role: userRole,
			userName,
			intent,
			suggested,
			strictMatchFound,
			availableCategories,
			availableCities,
			userStats,
		});

	const suggestedEvents = suggested.map((ev) => ({
		id: ev.id,
		title: ev.title,
		categoryName: ev.categoryName,
		categorySlug: ev.categorySlug,
		format: ev.format,
		city: ev.city,
		venueName: ev.venueName,
		startAt: ev.startAt,
		minPrice: ev.minPrice,
		bannerUrl: ev.bannerUrl,
		availableSeats: ev.availableSeats,
	}));

	return {
		reply,
		role: userRole,
		source: aiReply ? ("ai" as const) : ("fallback" as const),
		suggestedEvents,
		quickActions,
		availableCategories,
		availableCities,
	};
};

export const aiService = {
	generateDescription: catchAsync(async (req: Request, res: Response) => {
		const payload = req.body as GenerateDescriptionInput;
		const description = await generateEventDescription(payload);

		sendResponse(res, {
			statusCode: httpStatus.OK,
			success: true,
			message: "Event description generated successfully",
			data: { description },
		});
	}),

	summarizeFeedback: catchAsync(async (req: Request, res: Response) => {
		const eventId = String(req.params.eventId);
		const authUser = getAuthUser(req);
		const result = await summarizeEventFeedback(
			eventId,
			authUser.role,
			authUser.userId,
		);

		sendResponse(res, {
			statusCode: httpStatus.OK,
			success: true,
			message: "Feedback summarized successfully",
			data: result,
		});
	}),

	chat: catchAsync(async (req: Request, res: Response) => {
		const payload = req.body as ChatInput;
		const result = await runSmartChat(payload, req);

		sendResponse(res, {
			statusCode: httpStatus.OK,
			success: true,
			message: "Chat response generated successfully",
			data: result,
		});
	}),
};
