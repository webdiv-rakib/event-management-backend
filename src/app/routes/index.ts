import { Router } from "express";
import { AdminRoutes } from "../module/admin/admin.route";
import { aiRoutes } from "../module/ai/ai.routes";
import { analyticsRoutes } from "../module/analytics/analytics.routes";
import { AuthRoutes } from "../module/auth/auth.route";
import {
	BookingRoutes,
	OrganizerBookingRoutes,
} from "../module/booking/booking.route";
import { CategoryRoutes } from "../module/category/category.route";
import { checkinRoutes } from "../module/checkin/checkin.route";
import { EventRoutes } from "../module/event/event.route";
import { PaymentRoutes } from "../module/payment/payment.route";
import { PromoCodeRoutes } from "../module/promo-code/promo-code.route";
import { RefundRoutes } from "../module/refund/refund.route";
import { reviewsRoutes } from "../module/reviews/reviews.routes";
import { ticketRoutes } from "../module/ticket/ticket.routes";
import { TicketTypeRoutes } from "../module/ticket-type/ticket-type.route";
import { UserRoutes } from "../module/user/user.route";

const router = Router();

const moduleRoutes = [
	{
		path: "/auth",
		route: AuthRoutes,
	},
	{
		path: "/users",
		route: UserRoutes,
	},
	{
		path: "/events",
		route: EventRoutes,
	},
	{
		path: "/categories",
		route: CategoryRoutes,
	},
	{
		path: "/ticket-types",
		route: TicketTypeRoutes,
	},
	{
		// Alias used by the QR tickets branch.
		path: "/ticket-type",
		route: TicketTypeRoutes,
	},
	{
		path: "/bookings",
		route: BookingRoutes,
	},
	{
		path: "/organizer",
		route: OrganizerBookingRoutes,
	},
	{
		path: "/promo-codes",
		route: PromoCodeRoutes,
	},
	{
		path: "/payments",
		route: PaymentRoutes,
	},
	{
		path: "/admin",
		route: AdminRoutes,
	},
	{
		path: "/refunds",
		route: RefundRoutes,
	},
	{
		path: "/tickets",
		route: ticketRoutes,
	},
	{
		path: "/checkin",
		route: checkinRoutes,
	},
	{
		path: "/analytics",
		route: analyticsRoutes,
	},
	{
		path: "/events",
		route: reviewsRoutes,
	},
	{
		path: "/ai",
		route: aiRoutes,
	},
];

for (const route of moduleRoutes) {
	router.use(route.path, route.route);
}

export const AppRoutes = router;
