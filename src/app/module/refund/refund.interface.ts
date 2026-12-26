
import type { RefundStatus } from "../../../generated/prisma/enums";

export interface IRequestRefundPayload {
    bookingId: string;
    reason: string;
    idempotencyKey?: string;
}

export interface IReviewRefundPayload {
    action: "APPROVE" | "REJECT";
    adminNote?: string;
}

export interface IRefundQuery {
    page?: string;
    limit?: string;
    status?: RefundStatus;
}


export interface ISSLCOMMERZRefundResponse {
    APIConnect?: string;
    status?: string;
    bank_tran_id?: string;
    trans_id?: string;
    tran_id?: string;
    refund_ref_id?: string;
    initiated_on?: string;
    refunded_on?: string;
    errorReason?: string;
}