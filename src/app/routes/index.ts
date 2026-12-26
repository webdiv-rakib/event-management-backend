import { Router } from "express";
import { AuthRoutes } from "../module/auth/auth.route";
import { AdminRoutes } from "../module/admin/admin.route";
import { EventRoutes } from "../module/event/event.route";
import { UserRoutes } from "../module/user/user.route";
import { PromoCodeRoutes } from "../module/promo-code/promo-code.route";
import { BookingRoutes } from "../module/booking/booking.route";
import { TicketTypeRoutes } from "../module/ticket-type/ticket-type.route";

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
		path: "/promo-codes",
		route: PromoCodeRoutes
	},
	{
		path: "/bookings",
		route: BookingRoutes
	},
	{
		path: "/admin",
		route: AdminRoutes,
	},
	{
		path: "/ticket-type",
		route: TicketTypeRoutes,
	},
	// Register new modules here:
	// { path: "/examples", route: ExampleRoutes },
];

for (const route of moduleRoutes) {
	router.use(route.path, route.route);
}

export const AppRoutes = router;
