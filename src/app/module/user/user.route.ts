import { Router } from "express";
import { Role } from "../../../generated/prisma/enums";
import { auth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { UserController } from "./user.controller";
import { UserValidation } from "./user.validation";

const router = Router();

router.get(
	"/",
	auth(Role.SUPER_ADMIN, Role.ADMIN),
	UserController.getAllUsers,
);

router.get(
	"/:id",
	auth(Role.SUPER_ADMIN, Role.ADMIN),
	UserController.getUserById,
);

router.patch(
	"/:id/status",
	auth(Role.SUPER_ADMIN, Role.ADMIN),
	validateRequest(UserValidation.UpdateUserStatusZodSchema),
	UserController.updateUserStatus,
);

router.patch(
	"/:id/role",
	auth(Role.SUPER_ADMIN),
	validateRequest(UserValidation.UpdateUserRoleZodSchema),
	UserController.updateUserRole,
);

router.delete("/:id", auth(Role.SUPER_ADMIN), UserController.softDeleteUser);

export const UserRoutes = router;
