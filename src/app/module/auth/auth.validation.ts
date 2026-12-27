import { z } from "zod";

const passwordSchema = z
	.string()
	.min(8, "Password must be at least 8 characters long")
	.max(32, "Password cannot exceed 32 characters")
	.regex(/[A-Z]/, "Password must contain at least 1 uppercase letter")
	.regex(/[a-z]/, "Password must contain at least 1 lowercase letter")
	.regex(/[0-9]/, "Password must contain at least 1 number")
	.regex(/[^A-Za-z0-9]/, "Password must contain at least 1 special character");

const RegisterZodSchema = z
	.object({
		name: z
			.string()
			.trim()
			.min(2, "Name must be at least 2 characters long")
			.max(100, "Name cannot exceed 100 characters"),
		email: z
			.string()
			.trim()
			.toLowerCase()
			.pipe(z.email("Please provide a valid email address")),
		password: passwordSchema,
		phone: z.string().trim().min(6).max(20).optional(),
		role: z.enum(["ATTENDEE", "ORGANIZER"]).default("ATTENDEE"),
		organizationName: z
			.string()
			.trim()
			.min(2, "Organization name must be at least 2 characters long")
			.max(180, "Organization name cannot exceed 180 characters")
			.optional(),
	})
	.strict()
	.superRefine((data, ctx) => {
		if (data.role === "ORGANIZER" && !data.organizationName) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				path: ["organizationName"],
				message: "Organization name is required for organizer accounts",
			});
		}
	});

const VerifyEmailZodSchema = z
	.object({
		email: z
			.string()
			.trim()
			.toLowerCase()
			.pipe(z.email("Please provide a valid email address")),
		otp: z
			.string()
			.trim()
			.regex(/^\d{6}$/, "OTP must be 6 digits"),
	})
	.strict();

const ResendOtpZodSchema = z
	.object({
		email: z
			.string()
			.trim()
			.toLowerCase()
			.pipe(z.email("Please provide a valid email address")),
	})
	.strict();

const LoginZodSchema = z
	.object({
		email: z
			.string()
			.trim()
			.toLowerCase()
			.pipe(z.email("Please provide a valid email address")),
		password: z.string().min(1, "Password is required"),
	})
	.strict();

const RefreshTokenZodSchema = z
	.object({
		refreshToken: z.string().min(1).optional(),
	})
	.strict()
	.optional();

const GoogleLoginZodSchema = z
	.object({
		idToken: z.string().min(1, "Google idToken is required"),
	})
	.strict();

const ForgotPasswordZodSchema = z
	.object({
		email: z
			.string()
			.trim()
			.toLowerCase()
			.pipe(z.email("Please provide a valid email address")),
	})
	.strict();

const ResetPasswordZodSchema = z
	.object({
		email: z
			.string()
			.trim()
			.toLowerCase()
			.pipe(z.email("Please provide a valid email address")),
		newPassword: passwordSchema,
		otp: z.string().trim().length(6, "OTP must be 6 digits"),
	})
	.strict();

const ChangePasswordZodSchema = z
	.object({
		currentPassword: z.string().min(1, "Current password is required"),
		newPassword: passwordSchema,
	})
	.strict();

const UpdateProfileZodSchema = z
	.object({
		name: z
			.string()
			.trim()
			.min(2, "Name must be at least 2 characters long")
			.max(100)
			.optional(),
		phone: z.string().trim().min(6).max(20).optional(),
	})
	.strict();

export const AuthValidation = {
	RegisterZodSchema,
	VerifyEmailZodSchema,
	ResendOtpZodSchema,
	LoginZodSchema,
	RefreshTokenZodSchema,
	GoogleLoginZodSchema,
	ForgotPasswordZodSchema,
	ResetPasswordZodSchema,
	ChangePasswordZodSchema,
	UpdateProfileZodSchema,
};
