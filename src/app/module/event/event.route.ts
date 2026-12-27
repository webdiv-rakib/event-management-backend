import { Router } from "express";
import { Role } from "../../../generated/prisma/enums";
import { verifyRole, verifyToken } from "../../middleware/checkAuth";
import {
	validateParams,
	validateQuery,
	validateRequest,
} from "../../middleware/validateRequest";
import { EventController } from "./event.controller";
import { EventValidation } from "./event.validation";

const router = Router();
const MANAGING_ROLES = [Role.ORGANIZER, Role.ADMIN, Role.SUPER_ADMIN];

router.get(
	"/",
	validateQuery(EventValidation.PublicEventsQueryZodSchema),
	EventController.getPublicEvents,
);

router.post(
	"/",
	verifyToken(),
	verifyRole(...MANAGING_ROLES),
	validateRequest(EventValidation.CreateEventZodSchema),
	EventController.createEvent,
);

router.get(
	"/my",
	verifyToken(),
	verifyRole(...MANAGING_ROLES),
	validateQuery(EventValidation.MyEventsQueryZodSchema),
	EventController.getMyEvents,
);

router.patch(
	"/:id",
	verifyToken(),
	verifyRole(...MANAGING_ROLES),
	validateParams(EventValidation.EventIdParamsZodSchema),
	validateRequest(EventValidation.UpdateEventZodSchema),
	EventController.updateEvent,
);

router.delete(
	"/:id",
	verifyToken(),
	verifyRole(...MANAGING_ROLES),
	validateParams(EventValidation.EventIdParamsZodSchema),
	EventController.deleteEvent,
);

router.get(
	"/:id",
	validateParams(EventValidation.EventIdParamsZodSchema),
	EventController.getPublicEvent,
);

export const EventRoutes = router;
