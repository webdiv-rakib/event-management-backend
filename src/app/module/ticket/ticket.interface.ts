import type {
	EventFormat,
	TicketStatus,
} from "../../../generated/prisma/enums";

export interface ITicketPdfEvent {
	id: string;
	title: string;
	format: EventFormat;
	venueName: string | null;
	address: string | null;
	city: string | null;
	country: string;
	onlineUrl: string | null;
	startAt: Date;
	endAt: Date;
	timezone: string;
}

export interface ITicketPdfData {
	id: string;
	eventId: string;
	ticketNumber: string;
	status: TicketStatus;
	issuedAt: Date;
	event: ITicketPdfEvent;
	ticketType: {
		name: string;
		price: { toString(): string };
	};
	booking: {
		bookingNumber: string;
		currency: string;
	};
	owner: {
		id: string;
		name: string;
		email: string;
	};
}

export interface ITicketPdfResult {
	buffer: Buffer;
	fileName: string;
}
