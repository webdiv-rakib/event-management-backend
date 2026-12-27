import { Router } from "express";
import { Role } from "../../../generated/prisma/enums";
import { verifyRole, verifyToken } from "../../middleware/checkAuth";
import {
	validateParams,
	validateQuery,
	validateRequest,
} from "../../middleware/validateRequest";
import { AdminController } from "./admin.controller";
import { AdminValidation } from "./admin.validation";

const router = Router();

router.use(verifyToken(), verifyRole(Role.ADMIN, Role.SUPER_ADMIN));

router.get(
	"/organizers",
	validateQuery(AdminValidation.OrganizerListQueryZodSchema),
	AdminController.listOrganizers,
);
router.patch(
	"/organizers/:id/approve",
	validateParams(AdminValidation.OrganizerIdParamsZodSchema),
	AdminController.approveOrganizer,
);
router.patch(
	"/organizers/:id/block",
	validateParams(AdminValidation.OrganizerIdParamsZodSchema),
	AdminController.blockOrganizer,
);
router.patch(
	"/organizers/:id/unblock",
	validateParams(AdminValidation.OrganizerIdParamsZodSchema),
	AdminController.unblockOrganizer,
);
router.patch(
	"/events/:id/approve",
	validateParams(AdminValidation.EventIdParamsZodSchema),
	AdminController.approveEvent,
);
router.patch(
	"/events/:id/reject",
	validateParams(AdminValidation.EventIdParamsZodSchema),
	validateRequest(AdminValidation.EventRejectZodSchema),
	AdminController.rejectEvent,
);
router.get("/stats", AdminController.getStats);

export const AdminRoutes = router;
