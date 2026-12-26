import { Router } from "express";
import { Role } from "../../../generated/prisma/enums";
import { auth } from "../../middleware/checkAuth";
import { validateParams } from "../../middleware/validateRequest";
import { ticketController } from "./ticket.controller";
import { ticketValidation } from "./ticket.validation";

const router = Router();

router.get("/my", auth(Role.ATTENDEE), ticketController.getMyAllTickets);
router.get(
	"/:id",
	auth(Role.ATTENDEE),
	validateParams(ticketValidation.ticketIdParamSchema),
	ticketController.getMySingleTicket,
);
router.get(
	"/:id/pdf",
	auth(Role.ATTENDEE),
	validateParams(ticketValidation.ticketIdParamSchema),
	ticketController.getMyTicketsPdf,
);

export const ticketRoutes = router;
