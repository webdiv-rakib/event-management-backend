import type {
	EventFormat,
	EventVisibility,
} from "../../../generated/prisma/enums";

export interface CreateEventPayload {
	title: string;
	shortDescription?: string;
	description?: string;
	categoryId: string;
	organizationId?: string;
	format: EventFormat;
	visibility: EventVisibility;
	venueName?: string;
	address?: string;
	city?: string;
	country: string;
	onlineUrl?: string;
	startAt: string;
	endAt: string;
	timezone: string;
	bannerUrl?: string;
	capacity?: number;
	status: "DRAFT" | "PUBLISHED";
}

export type UpdateEventPayload = Partial<Omit<CreateEventPayload, "status">> & {
	status?: "DRAFT" | "PUBLISHED" | "CANCELLED";
};

export interface MyEventsQuery {
	page: number;
	limit: number;
	status?:
		| "DRAFT"
		| "PENDING_APPROVAL"
		| "PUBLISHED"
		| "REJECTED"
		| "CANCELLED"
		| "COMPLETED";
	search?: string;
	sortBy: "title" | "startAt" | "createdAt" | "updatedAt";
	sortOrder: "asc" | "desc";
}
