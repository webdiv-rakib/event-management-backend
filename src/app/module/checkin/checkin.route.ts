import { Router } from "express";
import { checkInController } from "./checkin.controller";
import { auth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { checkInValidation } from "./checkin.validation";

const router = Router();
router.post(
  "/verify",
  auth("ATTENDEE"),
  validateRequest(checkInValidation.verifyTicketSchema),
  checkInController.verifyTicket,
);
export const checkinRoutes = router;
