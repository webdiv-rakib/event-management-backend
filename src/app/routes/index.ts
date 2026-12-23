import { Router } from "express";
import { AuthRoutes } from "../module/auth/auth.route";
import { EventRoutes } from "../module/event/event.route";
import { UserRoutes } from "../module/user/user.route";
import path from "node:path";
import { RefundRoutes } from "../module/refund/refund.route";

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
		path: "/refunds",
		route: RefundRoutes
	}
];

for (const route of moduleRoutes) {
	router.use(route.path, route.route);
}

export const AppRoutes = router;
