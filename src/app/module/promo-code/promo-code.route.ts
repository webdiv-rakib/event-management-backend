
import { Router } from "express";
import { auth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { PromoCodeController } from "./promo-code.controller";
import { PromoCodeValidation } from "./promo-code.validation";

const router = Router();

// Organization owner/manager and platform admins
router.post(
    "/",
    auth("ORGANIZER", "ADMIN", "SUPER_ADMIN"),
    validateRequest(PromoCodeValidation.createPromoCodeSchema),
    PromoCodeController.createPromoCode,
);

router.get(
    "/",
    auth("ORGANIZER", "ADMIN", "SUPER_ADMIN"),
    PromoCodeController.getAllPromoCodes,
);

router.get(
    "/:id",
    auth("ORGANIZER", "ADMIN", "SUPER_ADMIN"),
    PromoCodeController.getPromoCodeById,
);

router.patch(
    "/:id",
    auth("ORGANIZER", "ADMIN", "SUPER_ADMIN"),
    validateRequest(PromoCodeValidation.updatePromoCodeSchema),
    PromoCodeController.updatePromoCode,
);

router.patch(
    "/:id/deactivate",
    auth("ORGANIZER", "ADMIN", "SUPER_ADMIN"),
    PromoCodeController.deactivatePromoCode,
);

// Attendee validation
router.post(
    "/validate",
    auth("ATTENDEE"),
    validateRequest(PromoCodeValidation.validatePromoCodeSchema),
    PromoCodeController.validatePromoCode,
);

export const PromoCodeRoutes = router;
