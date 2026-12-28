import type { Role } from "../../../generated/prisma/enums";

export interface IRegisterUserPayload {
	name: string;
	email: string;
	password: string;
	phone?: string;
	role?: "ATTENDEE" | "ORGANIZER";
	organizationName?: string;
}

export interface IVerifyEmailPayload {
	email: string;
	otp: string;
}

export interface IResendOtpPayload {
	email: string;
}

export interface ILoginUserPayload {
	email: string;
	password: string;
}

export interface IGoogleLoginPayload {
	idToken: string;
}

export interface IForgotPasswordPayload {
	email: string;
}

export interface IResetPasswordPayload {
	email: string;
	otp: string;
	newPassword: string;
}

export interface IChangePasswordPayload {
	currentPassword: string;
	newPassword: string;
}

export interface IUpdateProfilePayload {
	name?: string;
	phone?: string;
}

export interface IAuthUser {
	userId: string;
	email: string;
	name: string;
	role: Role;
}
