import { Router } from "express";
import { AuthRoutes } from "../module/auth/auth.route";
import { EventRoutes } from "../module/event/event.route";
import { UserRoutes } from "../module/user/user.route";
import { BookingRoutes } from "../module/booking/booking.route";
import { PaymentRoutes } from "../module/payment/payment.route";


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
		path: "/bookings",
		route: BookingRoutes
	},
	{
		path: "/payments",
		route: PaymentRoutes
	}
];

for (const route of moduleRoutes) {
	router.use(route.path, route.route);
}

export const AppRoutes = router;
