import { Router } from "express";
import { Role } from "../../../generated/prisma/enums";
import { auth } from "../../middleware/checkAuth";
import { BookingController } from "./booking.controller";
import { BookingValidation } from "./booking.validation";
import { validateRequest } from "../../middleware/validateRequest";

const router = Router();

router.use(auth("ATTENDEE"));

router.post(
	"/",
	validateRequest(BookingValidation.createBookingSchema),
	BookingController.createBooking,
);

// Keep this before /:id
router.get("/my-bookings", BookingController.getMyBookings);

router.get("/:id", BookingController.getBookingDetails);

router.patch("/:id/cancel", BookingController.cancelBooking);

export const BookingRoutes = router;

const organizerBookingRouter = Router();

organizerBookingRouter.get(
	"/bookings",
	auth(Role.ORGANIZER, Role.ADMIN, Role.SUPER_ADMIN),
	BookingController.getOrganizerBookings,
);

export const OrganizerBookingRoutes = organizerBookingRouter;
