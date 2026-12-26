
import type { TicketTypeStatus } from "../../../generated/prisma/enums";

export interface ICreateTicketTypePayload {
    eventId: string;
    name: string;
    description?: string;
    price: number;
    totalQuantity: number;
    saleStartsAt?: string;
    saleEndsAt?: string;
    minPerBooking?: number;
    maxPerBooking?: number;
    status?: TicketTypeStatus;
}

export interface IUpdateTicketTypePayload {
    name?: string;
    description?: string | null;
    price?: number;
    totalQuantity?: number;
    saleStartsAt?: string | null;
    saleEndsAt?: string | null;
    minPerBooking?: number;
    maxPerBooking?: number;
    status?: TicketTypeStatus;
}
