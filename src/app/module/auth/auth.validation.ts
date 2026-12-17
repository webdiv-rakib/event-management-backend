import { z } from "zod";

const passwordSchema = z
	.string()
	.min(8, "Password must be at least 8 characters long")
	.max(32, "Password cannot exceed 32 characters")
	.regex(/[A-Z]/, "Password must contain at least 1 uppercase letter")
	.regex(/[a-z]/, "Password must contain at least 1 lowercase letter")
	.regex(/[0-9]/, "Password must contain at least 1 number")
	.regex(/[^A-Za-z0-9]/, "Password must contain at least 1 special character");

const RegisterZodSchema = z.object({
	name: z
		.string()
		.trim()
		.min(2, "Name must be at least 2 characters long")
		.max(100, "Name cannot exceed 100 characters"),
	email: z.email("Please provide a valid email address"),
	password: passwordSchema,
	phone: z.string().trim().min(6).max(20).optional(),
});

const VerifyEmailZodSchema = z.object({
	email: z.email("Please provide a valid email address"),
	otp: z.string().trim().length(6, "OTP must be 6 digits"),
});

const ResendOtpZodSchema = z.object({
	email: z.email("Please provide a valid email address"),
});

const LoginZodSchema = z.object({
	email: z.email("Please provide a valid email address"),
	password: z.string().min(1, "Password is required"),
});

const RefreshTokenZodSchema = z
	.object({
		refreshToken: z.string().min(1).optional(),
	})
	.optional();

const GoogleLoginZodSchema = z.object({
	idToken: z.string().min(1, "Google idToken is required"),
});

const ForgotPasswordZodSchema = z.object({
	email: z.email("Please provide a valid email address"),
});

const ResetPasswordZodSchema = z.object({
	email: z.email("Please provide a valid email address"),
	newPassword: passwordSchema,
	otp: z.string().trim().length(6, "OTP must be 6 digits"),
});

const ChangePasswordZodSchema = z.object({
	currentPassword: z.string().min(1, "Current password is required"),
	newPassword: passwordSchema,
});

const UpdateProfileZodSchema = z.object({
	name: z
		.string()
		.trim()
		.min(2, "Name must be at least 2 characters long")
		.max(100)
		.optional(),
	phone: z.string().trim().min(6).max(20).optional(),
});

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
