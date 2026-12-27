import { Router } from "express";
import { Role } from "../../../generated/prisma/enums";
import { auth } from "../../middleware/checkAuth";
import {
	validateParams,
	validateRequest,
} from "../../middleware/validateRequest";
import { aiService } from "./ai.service";
import { AiValidation } from "./ai.validation";

const router = Router();

// Feature 1: AI Event Description Generator
// POST /api/v1/ai/generate-description
router.post(
	"/generate-description",
	auth(Role.ORGANIZER, Role.ADMIN, Role.SUPER_ADMIN),
	validateRequest(AiValidation.generateDescriptionZodSchema),
	aiService.generateDescription,
);

// Feature 2: AI Post-Event Feedback Summarizer
// POST /api/v1/ai/summarize-feedback/:eventId
router.post(
	"/summarize-feedback/:eventId",
	auth(Role.ORGANIZER, Role.ADMIN, Role.SUPER_ADMIN),
	validateParams(AiValidation.summarizeFeedbackZodSchema),
	aiService.summarizeFeedback,
);

export const aiRoutes = router;
