
import { Router } from "express";
import { Role } from "../../../generated/prisma/enums";
import { auth } from "../../middleware/checkAuth";
import { validateParams, validateRequest } from "../../middleware/validateRequest";
import { RefundController } from "./refund.controller";
import { RefundValidation } from "./refund.validation";

const router = Router();

// Attendee: Request a refund
router.post(
    "/request",
    auth(Role.ATTENDEE),
    validateRequest(RefundValidation.requestRefundSchema),
    RefundController.requestRefund,
);

// Attendee: View own refund requests
router.get(
    "/my-refunds",
    auth(Role.ATTENDEE),
    validateRequest(RefundValidation.refundQuerySchema),
    RefundController.getMyRefunds,
);

// Admin: View all refund requests
router.get(
    "/",
    auth(Role.ADMIN, Role.SUPER_ADMIN),
    validateRequest(RefundValidation.refundQuerySchema),
    RefundController.getAllRefunds,
);

// Attendee/Admin: View refund details
router.get(
    "/:id",
    auth(Role.ATTENDEE, Role.ADMIN, Role.SUPER_ADMIN),
    validateRequest(RefundValidation.refundIdSchema),
    RefundController.getRefundDetails,
);

// Admin: Approve or reject a refund
router.patch(
    "/:id/review",
    auth(Role.ADMIN, Role.SUPER_ADMIN),
    validateRequest(RefundValidation.reviewRefundSchema),
    RefundController.reviewRefund,
);

router.post(
    "/:id/process",
    auth(Role.ADMIN, Role.SUPER_ADMIN),
    validateParams(RefundValidation.refundIdSchema),
    RefundController.initiateGatewayRefund,
);

router.get(
    "/:id/gateway-status",
    auth(Role.ADMIN, Role.SUPER_ADMIN),
    // validateRequest(RefundValidation.refundIdSchema),
    validateParams(RefundValidation.refundIdSchema),
    RefundController.queryGatewayRefundStatus,
);

export const RefundRoutes = router;
