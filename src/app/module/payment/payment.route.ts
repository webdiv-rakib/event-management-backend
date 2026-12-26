
import { Router } from "express";
import { Role } from "../../../generated/prisma/enums";
import { auth } from "../../middleware/checkAuth";
import { validateParams, validateRequest } from "../../middleware/validateRequest";
import { PaymentController } from "./payment.controller";
import { PaymentValidation } from "./payment.validation";

const router = Router();

// Attendee: Initiate a payment
router.post(
    "/initiate",
    auth(Role.ATTENDEE),
    validateRequest(PaymentValidation.initiatePaymentSchema),
    PaymentController.initiatePayment,
);

// Public: SSLCommerz callbacks
router.post(
    "/success",
    validateRequest(PaymentValidation.callbackSchema),
    PaymentController.handleSuccess,
);

router.post(
    "/fail",
    validateRequest(PaymentValidation.callbackSchema),
    PaymentController.handleFail,
);

router.post(
    "/cancel",
    validateRequest(PaymentValidation.callbackSchema),
    PaymentController.handleCancel,
);

router.post(
    "/ipn",
    validateRequest(PaymentValidation.callbackSchema),
    PaymentController.handleIPN,
);

// Payment details
router.get(
    "/:id",
    auth(Role.ATTENDEE, Role.ADMIN, Role.SUPER_ADMIN),
    validateParams(PaymentValidation.paymentIdSchema),
    PaymentController.getPaymentDetails,
);

export const PaymentRoutes = router;
