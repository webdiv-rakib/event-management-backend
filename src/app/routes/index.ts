import { Router } from "express";
import { AuthRoutes } from "../module/auth/auth.route";
import { EventRoutes } from "../module/event/event.route";
import { UserRoutes } from "../module/user/user.route";
import path from "node:path";
import { TicketTypeRoutes } from "../module/ticket-type/ticket-type.route";
import { BookingRoutes } from "../module/booking/booking.route";
import { ticketRoutes } from "../module/ticket/ticket.routes";
import { PromoCodeRoutes } from "../module/promo-code/promo-code.route";
import { PaymentRoutes } from "../module/payment/payment.route";
import { checkinRoutes } from "../module/checkin/checkin.route";
import { reviewsRoutes } from "../module/reviews/reviews.routes";
import { aiRoutes } from "../module/ai/ai.routes";
// import { ExampleRoutes } from "../module/_example/example.route";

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
    path: "/ticket-types",
    route: TicketTypeRoutes,
  },
  {
    path: "/bookings",
    route: BookingRoutes,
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
    path: "/tickets",
    route: ticketRoutes,
  },
  {
    path: "/checkin",
    route: checkinRoutes,
  },
  {
    path: "/events",
    route: reviewsRoutes,
  },
  {
    path: "/ai",
    route: aiRoutes,
  },

  // Register new modules here:
  // { path: "/examples", route: ExampleRoutes },
];

for (const route of moduleRoutes) {
  router.use(route.path, route.route);
}

export const AppRoutes = router;
