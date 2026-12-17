import { Router } from "express";
import { Role } from "../../../generated/prisma/enums";
import { auth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { ExampleController } from "./example.controller";
import { ExampleValidation } from "./example.validation";

const router = Router();

router.get("/", ExampleController.getAllExamples);
router.get("/:id", ExampleController.getExampleById);

router.post(
	"/",
	auth(Role.SUPER_ADMIN, Role.ADMIN),
	validateRequest(ExampleValidation.CreateExampleZodSchema),
	ExampleController.createExample,
);

router.patch(
	"/:id",
	auth(Role.SUPER_ADMIN, Role.ADMIN),
	validateRequest(ExampleValidation.UpdateExampleZodSchema),
	ExampleController.updateExample,
);

router.delete(
	"/:id",
	auth(Role.SUPER_ADMIN, Role.ADMIN),
	ExampleController.deleteExample,
);

export const ExampleRoutes = router;
