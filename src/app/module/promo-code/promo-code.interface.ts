
import type {
    PromoCodeStatus,
    PromoDiscountType,
} from "../../../generated/prisma/enums";

export interface ICreatePromoCodePayload {
    organizationId: string;
    eventId?: string;
    code: string;
    description?: string;
    discountType: PromoDiscountType;
    discountValue: number;
    minOrderAmount?: number;
    maxDiscountAmount?: number;
    usageLimit?: number;
    perUserLimit?: number;
    startsAt?: string;
    expiresAt?: string;
}

export interface IUpdatePromoCodePayload {
    description?: string;
    discountValue?: number;
    minOrderAmount?: number;
    maxDiscountAmount?: number | null;
    usageLimit?: number | null;
    perUserLimit?: number | null;
    startsAt?: string | null;
    expiresAt?: string | null;
    status?: PromoCodeStatus;
}

export interface IPromoCodeQuery {
    organizationId: string;
    page?: string;
    limit?: string;
    status?: PromoCodeStatus;
}
