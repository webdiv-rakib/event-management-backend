
import type { BookingStatus } from "../../../generated/prisma/enums";

export interface ICreateBookingItemPayload {
    ticketTypeId: string;
    quantity: number;
}

export interface ICreateBookingPayload {
    eventId: string;
    items: ICreateBookingItemPayload[];
    attendeeNote?: string;
    promoCode?: string;
}

export interface IBookingQuery {
    page?: string;
    limit?: string;
    status?: BookingStatus;
}
