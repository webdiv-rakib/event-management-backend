import { Router } from "express";
import { Role } from "../../../generated/prisma/enums";
import { auth, optionalAuth } from "../../middleware/checkAuth";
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

// Feature 3: Role-Aware Smart Chatbot (Guest, Attendee, Organizer, Admin)
// POST /api/v1/ai/chat
router.post(
	"/chat",
	optionalAuth,
	validateRequest(AiValidation.chatZodSchema),
	aiService.chat,
);

export const aiRoutes = router;
