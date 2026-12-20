import { Router } from "express";
import { Role } from "../../../generated/prisma/enums";
import { upload } from "../../lib/multer";
import { verifyRole, verifyToken } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { AuthController } from "./auth.controller";
import { AuthValidation } from "./auth.validation";

const router = Router();
const ALL_ROLES = [
	Role.SUPER_ADMIN,
	Role.ADMIN,
	Role.ORGANIZER,
	Role.ATTENDEE,
	Role.EVENT_STAFF,
];

router.post(
	"/register",
	validateRequest(AuthValidation.RegisterZodSchema),
	AuthController.registerUser,
);

router.post(
	"/resend-otp",
	validateRequest(AuthValidation.ResendOtpZodSchema),
	AuthController.resendOtp,
);

router.post(
	"/verify-email",
	validateRequest(AuthValidation.VerifyEmailZodSchema),
	AuthController.verifyEmail,
);

router.post(
	"/login",
	validateRequest(AuthValidation.LoginZodSchema),
	AuthController.loginUser,
);

router.post("/logout", AuthController.logoutUser);

router.get(
	"/profile",
	verifyToken(),
	verifyRole(...ALL_ROLES),
	AuthController.getMe,
);
router.get(
	"/me",
	verifyToken(),
	verifyRole(...ALL_ROLES),
	AuthController.getMe,
);

router.patch(
	"/profile",
	verifyToken(),
	verifyRole(...ALL_ROLES),
	validateRequest(AuthValidation.UpdateProfileZodSchema),
	AuthController.updateProfile,
);

router.post(
	"/refresh-token",
	validateRequest(AuthValidation.RefreshTokenZodSchema),
	AuthController.refreshToken,
);

router.post(
	"/google-login",
	validateRequest(AuthValidation.GoogleLoginZodSchema),
	AuthController.googleLogin,
);

router.post(
	"/forgot-password",
	validateRequest(AuthValidation.ForgotPasswordZodSchema),
	AuthController.forgotPassword,
);

router.post(
	"/reset-password",
	validateRequest(AuthValidation.ResetPasswordZodSchema),
	AuthController.resetPassword,
);

router.patch(
	"/change-password",
	verifyToken(),
	verifyRole(...ALL_ROLES),
	validateRequest(AuthValidation.ChangePasswordZodSchema),
	AuthController.changePassword,
);

router.patch(
	"/profile-image",
	verifyToken(),
	verifyRole(...ALL_ROLES),
	upload.single("profileImage"),
	AuthController.uploadProfileImage,
);

export const AuthRoutes = router;
