
import { Router } from "express";
import { Role } from "../../../generated/prisma/enums";
import { TicketTypeController } from "./ticket-type.controller";
import { TicketTypeValidation } from "./ticket-type.validation";
import { validateRequest } from "../../middleware/validateRequest";
import { auth } from "../../middleware/checkAuth";

const router = Router();

// Organizer, Admin and Super Admin can create ticket types
router.post(
    "/",
    auth(Role.ORGANIZER, Role.ADMIN, Role.SUPER_ADMIN),
    validateRequest(TicketTypeValidation.CreateTicketTypeZodSchema),
    TicketTypeController.createTicketType
);

// Public: Get ticket types of an event
router.get(
    "/events/:eventId",
    TicketTypeController.getTicketTypesByEvent
);

// Public: Get single ticket type
router.get(
    "/:id",
    TicketTypeController.getTicketTypeById
);

// Organizer, Admin and Super Admin can update ticket types
router.patch(
    "/:id",
    auth(Role.ORGANIZER, Role.ADMIN, Role.SUPER_ADMIN),
    validateRequest(TicketTypeValidation.UpdateTicketTypeZodSchema),
    TicketTypeController.updateTicketType
);

// Organizer, Admin and Super Admin can deactivate ticket types
router.delete(
    "/:id",
    auth(Role.ORGANIZER, Role.ADMIN, Role.SUPER_ADMIN),
    TicketTypeController.deleteTicketType
);

export const TicketTypeRoutes = router;
