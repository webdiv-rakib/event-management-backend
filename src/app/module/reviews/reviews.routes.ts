import { Router } from "express";
import { auth } from "../../middleware/checkAuth";
import { reviewsController } from "./reviews.controller";
import { validateRequest } from "../../middleware/validateRequest";
import { reviewValidation } from "./reviews.validation";

const router = Router();
router.post(
	"/:id/reviews",
	auth("ATTENDEE"),
	validateRequest(reviewValidation.createReviewValidationSchema),
	reviewsController.CreateAReview,
);
router.get("/:id/reviews", reviewsController.eventWiseAllReview);

export const reviewsRoutes = router;
