import { Router } from "express";

import { Role } from "../../../generated/prisma/enums";
import { auth } from "../../middleware/checkAuth";
import { analyticsController } from "./analytics.controller";

const router = Router();
router.use(auth(Role.ORGANIZER, Role.ADMIN, Role.SUPER_ADMIN));

router.get("/events/:eventId/overview", analyticsController.getEventOverview);

router.get("/events/:eventId/sales", analyticsController.getEventSales);

router.get(
  "/events/:eventId/ticket-breakdown",
  analyticsController.getTicketBreakdown,
);

router.get("/events/:eventId/attendees", analyticsController.getEventAttendees);

export const analyticsRoutes = router;
