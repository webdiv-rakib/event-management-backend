
import type {
    PaymentProvider,
    PaymentStatus,
    WebhookStatus,
} from "../../../generated/prisma/enums";

export interface IInitiatePaymentPayload {
    bookingId: string;
}

export interface ISSLCOMMERZSessionRequest {
    store_id: string;
    store_passwd: string;
    total_amount: string;
    currency: string;
    tran_id: string;
    success_url: string;
    fail_url: string;
    cancel_url: string;
    ipn_url: string;
    cus_name: string;
    cus_email: string;
    cus_phone: string;
    cus_add1: string;
    cus_city: string;
    cus_country: string;
    shipping_method: "NO";
    product_name: string;
    product_category: string;
    product_profile: "general";
    num_of_item: number;
    emi_option: 0;
}

export interface ISSLCOMMERZSessionResponse {
    status?: string;
    failedreason?: string;
    sessionkey?: string;
    GatewayPageURL?: string;
    redirectGatewayURL?: string;
    tran_id?: string;
    [key: string]: unknown;
}

export interface ISSLCOMMERZValidationResponse {
    status?: string;
    tran_id?: string;
    val_id?: string;
    amount?: string;
    store_amount?: string;
    currency?: string;
    bank_tran_id?: string;
    card_type?: string;
    risk_level?: string;
    risk_title?: string;
    [key: string]: unknown;
}

export interface ISSLCOMMERZCallbackPayload {
    tran_id: string;
    val_id?: string;
    amount?: string;
    currency?: string;
    status?: string;
    bank_tran_id?: string;
    card_type?: string;
    [key: string]: unknown;
}

export interface IPaymentQuery {
    page?: string;
    limit?: string;
    status?: PaymentStatus;
}

export interface IPaymentGatewayConfig {
    storeId: string;
    storePassword: string;
    isLive: boolean;
}

export interface IPaymentRecord {
    id: string;
    bookingId: string;
    provider: PaymentProvider;
    status: PaymentStatus;
    transactionId: string | null;
    gatewaySessionId: string | null;
    checkoutUrl: string | null;
}

export interface IPaymentWebhookRecord {
    providerEventId: string;
    status: WebhookStatus;
}
