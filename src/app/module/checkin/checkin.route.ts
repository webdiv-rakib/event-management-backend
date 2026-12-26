import { Router } from "express";
import { Role } from "../../../generated/prisma/enums";
import { checkInController } from "./checkin.controller";
import { auth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { checkInValidation } from "./checkin.validation";

const router = Router();
router.post(
  "/verify",
  auth(Role.EVENT_STAFF, Role.ORGANIZER, Role.ADMIN, Role.SUPER_ADMIN),
  validateRequest(checkInValidation.verifyTicketSchema),
  checkInController.verifyTicket,
);
export const checkinRoutes = router;
