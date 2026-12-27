import { Router } from "express";
import { auth } from "../../middleware/checkAuth";
import { Role } from "../../../generated/prisma/enums";
import { validateRequest } from "../../middleware/validateRequest";
import { catchAsync } from "../../utils/catchAsync";
import { AiValidation } from "./ai.validation";
import { aiService } from "./ai.service";

const router = Router();

// Feature 1: AI Event Description Generator
// POST /ai/generate-description
// Authorization: User must be authenticated with ORGANIZER role
router.post(
  "/generate-description",
  auth(Role.ORGANIZER),
  validateRequest(AiValidation.generateDescriptionZodSchema),
  catchAsync(aiService.generateDescription as any),
);

// Feature 2: AI Post-Event Feedback Summarizer
// POST /ai/summarize-feedback/:eventId
// Authorization: User must be authenticated with ORGANIZER role
// Verifies that the requested event belongs to the authenticated organizer
router.post(
  "/summarize-feedback/:eventId",
  auth(Role.ORGANIZER),
  validateRequest(AiValidation.summarizeFeedbackZodSchema),
  catchAsync(aiService.summarizeFeedback as any),
);

export const aiRoutes = router;
