import { Router } from "express";
import { Role } from "../../../generated/prisma/enums";
import { verifyRole, verifyToken } from "../../middleware/checkAuth";
import {
	validateParams,
	validateQuery,
	validateRequest,
} from "../../middleware/validateRequest";
import { CategoryController } from "./category.controller";
import { CategoryValidation } from "./category.validation";

const router = Router();
const ADMIN_ROLES = [Role.ADMIN, Role.SUPER_ADMIN];

router.get(
	"/",
	validateQuery(CategoryValidation.CategoryListQueryZodSchema),
	CategoryController.getCategories,
);
router.get(
	"/:slug",
	validateParams(CategoryValidation.CategorySlugParamsZodSchema),
	CategoryController.getCategoryBySlug,
);

router.post(
	"/",
	verifyToken(),
	verifyRole(...ADMIN_ROLES),
	validateRequest(CategoryValidation.CreateCategoryZodSchema),
	CategoryController.createCategory,
);
router.patch(
	"/:id/status",
	verifyToken(),
	verifyRole(...ADMIN_ROLES),
	validateParams(CategoryValidation.CategoryIdParamsZodSchema),
	validateRequest(CategoryValidation.UpdateCategoryStatusZodSchema),
	CategoryController.updateCategoryStatus,
);
router.patch(
	"/:id",
	verifyToken(),
	verifyRole(...ADMIN_ROLES),
	validateParams(CategoryValidation.CategoryIdParamsZodSchema),
	validateRequest(CategoryValidation.UpdateCategoryZodSchema),
	CategoryController.updateCategory,
);
router.delete(
	"/:id",
	verifyToken(),
	verifyRole(...ADMIN_ROLES),
	validateParams(CategoryValidation.CategoryIdParamsZodSchema),
	CategoryController.deleteCategory,
);

export const CategoryRoutes = router;
