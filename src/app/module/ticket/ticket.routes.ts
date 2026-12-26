import { Router } from "express";
import { ticketController } from "./ticket.controller";
import { auth } from "../../middleware/checkAuth";

const router = Router();

router.get("/my", auth("ATTENDEE"), ticketController.getMyAllTickets);
router.get("/:id", auth("ATTENDEE"), ticketController.getMySingleTicket);

export const ticketRoutes = router;
