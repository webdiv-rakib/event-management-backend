import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import type { TokenPayload } from "google-auth-library";
import httpStatus from "http-status";
import type { JwtPayload, SignOptions } from "jsonwebtoken";
import {
	AuthProvider,
	MembershipRole,
	MembershipStatus,
	OrganizationStatus,
	Role,
	UserStatus,
} from "../../../generated/prisma/enums";
import config from "../../config";
import { AppError } from "../../errors/AppError";
import {
	deleteFromCloudinary,
	uploadBufferToCloudinary,
} from "../../lib/cloudinary";
import { googleClient } from "../../lib/googleAuth";
import { prisma } from "../../lib/prisma";
import { ensureRedisConnected, redisClient } from "../../lib/redis";
import { jwtUtils } from "../../utils/jwt";
import { sendEmail } from "../../utils/sendEmail";
import { slugify } from "../../utils/slug";
import type {
	IAuthUser,
	IChangePasswordPayload,
	IForgotPasswordPayload,
	IGoogleLoginPayload,
	ILoginUserPayload,
	IRegisterUserPayload,
	IResendOtpPayload,
	IResetPasswordPayload,
	IUpdateProfilePayload,
	IVerifyEmailPayload,
} from "./auth.interface";

const OTP_TTL_SECONDS = 5 * 60;

const issueAuthTokens = (user: {
	id: string;
	name: string;
	email: string;
	role: Role;
}) => {
	const jwtPayload = {
		userId: user.id,
		name: user.name,
		email: user.email,
		role: user.role,
	};

	const accessToken = jwtUtils.createToken(
		jwtPayload,
		config.jwt_access_secret,
		config.jwt_access_expires_in as SignOptions["expiresIn"],
	);

	const refreshToken = jwtUtils.createToken(
		jwtPayload,
		config.jwt_refresh_secret,
		config.jwt_refresh_expires_in as SignOptions["expiresIn"],
	);

	return { accessToken, refreshToken };
};

const registerUser = async (payload: IRegisterUserPayload) => {
	const email = payload.email.trim().toLowerCase();
	const name = payload.name.trim();

	const existing = await prisma.user.findUnique({ where: { email } });
	if (existing) {
		throw new AppError(
			httpStatus.CONFLICT,
			"User with this email already exists",
		);
	}

	const hashedPassword = await bcrypt.hash(
		payload.password,
		config.bcrypt_salt_rounds,
	);
	const otpValue = crypto.randomInt(100000, 1000000).toString();
	const otpKey = `registration-otp:${email}`;
	const dataKey = `registration-data:${email}`;

	await ensureRedisConnected();
	await redisClient.set(otpKey, otpValue, {
		expiration: { type: "EX", value: OTP_TTL_SECONDS },
	});
	await redisClient.set(
		dataKey,
		JSON.stringify({
			name,
			email,
			password: hashedPassword,
			phone: payload.phone?.trim() || null,
			role: payload.role === "ORGANIZER" ? Role.ORGANIZER : Role.ATTENDEE,
			organizationName: payload.organizationName?.trim() || null,
		}),
		{
			expiration: { type: "EX", value: OTP_TTL_SECONDS },
		},
	);

	await sendEmail({
		to: email,
		subject: `Verify Your ${config.app_name} Account`,
		templateName: "registration-otp",
		templateData: {
			name,
			email,
			otp: otpValue,
			expirationMinutes: OTP_TTL_SECONDS / 60,
		},
	});
};

const resendRegistrationOtp = async (payload: IResendOtpPayload) => {
	const email = payload.email.trim().toLowerCase();

	const existing = await prisma.user.findUnique({ where: { email } });
	if (existing) {
		throw new AppError(
			httpStatus.CONFLICT,
			"Account with this email is already registered",
		);
	}

	await ensureRedisConnected();
	const dataKey = `registration-data:${email}`;
	const stored = await redisClient.get(dataKey);
	if (!stored) {
		throw new AppError(
			httpStatus.BAD_REQUEST,
			"Registration session expired. Please register again.",
		);
	}

	const parsed = JSON.parse(stored) as { name: string };
	const otpValue = crypto.randomInt(100000, 1000000).toString();
	const otpKey = `registration-otp:${email}`;

	await redisClient.set(otpKey, otpValue, {
		expiration: { type: "EX", value: OTP_TTL_SECONDS },
	});
	await redisClient.expire(dataKey, OTP_TTL_SECONDS);

	await sendEmail({
		to: email,
		subject: `Your New Verification OTP — ${config.app_name}`,
		templateName: "registration-otp",
		templateData: {
			name: parsed.name,
			email,
			otp: otpValue,
			expirationMinutes: OTP_TTL_SECONDS / 60,
		},
	});
};

const verifyEmail = async (payload: IVerifyEmailPayload) => {
	const otp = payload.otp.trim();
	const email = payload.email.trim().toLowerCase();

	const existing = await prisma.user.findUnique({ where: { email } });
	if (existing) {
		if (existing.deletedAt || existing.status === UserStatus.DELETED) {
			throw new AppError(httpStatus.FORBIDDEN, "User is deleted");
		}
		if (existing.status !== UserStatus.ACTIVE) {
			throw new AppError(httpStatus.FORBIDDEN, "This user is not active");
		}
		if (existing.emailVerified) {
			throw new AppError(httpStatus.CONFLICT, "Email is already verified");
		}
	}

	await ensureRedisConnected();
	const otpKey = `registration-otp:${email}`;
	const dataKey = `registration-data:${email}`;

	const redisOtp = await redisClient.get(otpKey);
	if (!redisOtp) {
		throw new AppError(httpStatus.BAD_REQUEST, "OTP has expired or is invalid");
	}
	if (redisOtp !== otp) {
		throw new AppError(httpStatus.BAD_REQUEST, "OTP does not match");
	}

	const storedData = await redisClient.get(dataKey);
	if (!storedData) {
		throw new AppError(
			httpStatus.BAD_REQUEST,
			"Registration session expired. Please register again.",
		);
	}

	const regData = JSON.parse(storedData) as {
		name: string;
		email: string;
		password: string;
		phone: string | null;
		role?: Role;
		organizationName?: string | null;
	};

	const targetRole =
		regData.role === Role.ORGANIZER ? Role.ORGANIZER : Role.ATTENDEE;
	const orgName = regData.organizationName?.trim() || `${regData.name}'s Events`;

	const createdUser = await prisma.$transaction(async (tx) => {
		const user = await tx.user.create({
			data: {
				name: regData.name,
				email: regData.email,
				password: regData.password,
				phone: regData.phone,
				role: targetRole,
				status: UserStatus.ACTIVE,
				emailVerified: true,
			},
			omit: { password: true },
		});

		if (targetRole === Role.ORGANIZER) {
			const org = await tx.organization.create({
				data: {
					name: orgName,
					slug: `${slugify(orgName) || "org"}-${crypto.randomBytes(3).toString("hex")}`,
					ownerId: user.id,
					contactEmail: user.email,
					contactPhone: user.phone,
					status: OrganizationStatus.PENDING,
				},
			});

			await tx.organizationMember.create({
				data: {
					organizationId: org.id,
					userId: user.id,
					membershipRole: MembershipRole.OWNER,
					status: MembershipStatus.ACTIVE,
					joinedAt: new Date(),
				},
			});
		}

		return user;
	});

	await redisClient.del([otpKey, dataKey]);

	await sendEmail({
		to: email,
		subject: `Welcome to ${config.app_name}`,
		templateName: "welcome-email",
		templateData: { name: createdUser.name },
		silent: true,
	});

	const { accessToken, refreshToken } = issueAuthTokens(createdUser);

	return {
		user: createdUser,
		accessToken,
		refreshToken,
	};
};

const loginUser = async (payload: ILoginUserPayload) => {
	const email = payload.email.trim().toLowerCase();

	const user = await prisma.user.findUnique({ where: { email } });
	if (!user) {
		throw new AppError(httpStatus.UNAUTHORIZED, "Invalid email or password");
	}
	if (user.deletedAt || user.status === UserStatus.DELETED) {
		throw new AppError(httpStatus.FORBIDDEN, "User account is deleted");
	}
	if (user.status !== UserStatus.ACTIVE) {
		throw new AppError(httpStatus.FORBIDDEN, "User account is not active");
	}
	if (!user.password && user.authProvider === AuthProvider.GOOGLE) {
		throw new AppError(
			httpStatus.BAD_REQUEST,
			"This account is registered with Google. Please sign in with Google.",
		);
	}

	const isPasswordMatched = await bcrypt.compare(
		payload.password,
		user.password || "",
	);
	if (!isPasswordMatched) {
		throw new AppError(httpStatus.UNAUTHORIZED, "Invalid email or password");
	}

	const { accessToken, refreshToken } = issueAuthTokens(user);

	return {
		accessToken,
		refreshToken,
		user: {
			id: user.id,
			name: user.name,
			email: user.email,
			role: user.role,
			status: user.status,
			imageUrl: user.imageUrl,
		},
	};
};

const getMe = async (authUser: IAuthUser) => {
	const user = await prisma.user.findUnique({
		where: { id: authUser.userId },
		omit: { password: true },
	});

	if (!user || user.deletedAt) {
		throw new AppError(httpStatus.NOT_FOUND, "User not found");
	}

	return user;
};

const refreshToken = async (token: string) => {
	const verified = jwtUtils.verifyToken(token, config.jwt_refresh_secret);
	if (!verified.success || !verified.data) {
		throw new AppError(
			httpStatus.UNAUTHORIZED,
			config.node_env === "development"
				? verified.error || "Invalid refresh token"
				: "Invalid refresh token",
		);
	}

	const data = verified.data as JwtPayload;
	const user = await prisma.user.findUnique({ where: { id: data.userId } });

	if (!user || user.deletedAt || user.status !== UserStatus.ACTIVE) {
		throw new AppError(
			httpStatus.UNAUTHORIZED,
			"User is inactive or not found",
		);
	}

	const tokens = issueAuthTokens(user);
	return {
		...tokens,
		user: {
			id: user.id,
			name: user.name,
			email: user.email,
			role: user.role,
			status: user.status,
		},
	};
};

const googleLogin = async (payload: IGoogleLoginPayload) => {
	if (!config.google_client_id) {
		throw new AppError(
			httpStatus.SERVICE_UNAVAILABLE,
			"Google OAuth is not configured. Set GOOGLE_CLIENT_ID in your .env file.",
		);
	}

	let googlePayload: TokenPayload | undefined;
	try {
		const ticket = await googleClient.verifyIdToken({
			idToken: payload.idToken,
			audience: config.google_client_id,
		});
		googlePayload = ticket.getPayload();
	} catch {
		throw new AppError(
			httpStatus.UNAUTHORIZED,
			"Invalid or expired Google ID token",
		);
	}

	if (!googlePayload?.email || !googlePayload.name) {
		throw new AppError(
			httpStatus.BAD_REQUEST,
			"Google account email and name are required",
		);
	}

	const email = googlePayload.email.trim().toLowerCase();
	const name = googlePayload.name.trim();

	if (!googlePayload.email_verified) {
		throw new AppError(
			httpStatus.FORBIDDEN,
			"Google account email must be verified",
		);
	}

	const account = await prisma.authAccount.findUnique({
		where: {
			provider_providerUserId: {
				provider: AuthProvider.GOOGLE,
				providerUserId: googlePayload.sub,
			},
		},
		include: { user: true },
	});

	let user = account?.user;
	let isNewUser = false;

	if (!user) {
		const existingUser = await prisma.user.findUnique({ where: { email } });
		if (existingUser) {
			if (
				existingUser.deletedAt ||
				existingUser.status === UserStatus.DELETED
			) {
				throw new AppError(httpStatus.FORBIDDEN, "User account is deleted");
			}
			if (existingUser.status !== UserStatus.ACTIVE) {
				throw new AppError(httpStatus.FORBIDDEN, "User account is not active");
			}

			user = await prisma.$transaction(async (transaction) => {
				const updatedUser = await transaction.user.update({
					where: { id: existingUser.id },
					data: { emailVerified: true },
				});
				await transaction.authAccount.create({
					data: {
						userId: updatedUser.id,
						provider: AuthProvider.GOOGLE,
						providerUserId: googlePayload.sub,
						providerEmail: email,
					},
				});
				return updatedUser;
			});
		} else {
			user = await prisma.user.create({
				data: {
					name,
					email,
					role: Role.ATTENDEE,
					authProvider: AuthProvider.GOOGLE,
					emailVerified: true,
					imageUrl: googlePayload.picture || null,
					authAccounts: {
						create: {
							provider: AuthProvider.GOOGLE,
							providerUserId: googlePayload.sub,
							providerEmail: email,
						},
					},
				},
			});
			isNewUser = true;
		}
	}

	if (user.status !== UserStatus.ACTIVE || user.deletedAt) {
		throw new AppError(httpStatus.FORBIDDEN, "User account is not active");
	}

	if (isNewUser) {
		await sendEmail({
			to: user.email,
			subject: `Welcome to ${config.app_name}`,
			templateName: "welcome-email",
			templateData: { name: user.name },
			silent: true,
		});
	}

	const { accessToken, refreshToken } = issueAuthTokens(user);
	return {
		accessToken,
		refreshToken,
		user: {
			id: user.id,
			name: user.name,
			email: user.email,
			role: user.role,
			status: user.status,
			imageUrl: user.imageUrl,
		},
	};
};

const forgotPassword = async (payload: IForgotPasswordPayload) => {
	const email = payload.email.trim().toLowerCase();
	const user = await prisma.user.findUnique({ where: { email } });

	if (!user) {
		throw new AppError(httpStatus.NOT_FOUND, "No user found with this email");
	}
	if (user.deletedAt || user.status === UserStatus.DELETED) {
		throw new AppError(httpStatus.FORBIDDEN, "User is deleted");
	}
	if (user.status !== UserStatus.ACTIVE) {
		throw new AppError(httpStatus.FORBIDDEN, "This user is not active");
	}
	if (user.authProvider === AuthProvider.GOOGLE && !user.password) {
		throw new AppError(
			httpStatus.BAD_REQUEST,
			"This account signs in via Google and has no password",
		);
	}
	if (!user.emailVerified) {
		throw new AppError(httpStatus.BAD_REQUEST, "User email is not verified");
	}

	const otp = crypto.randomInt(100000, 1000000).toString();
	const key = `forgot-password-otp:${user.email}`;

	await ensureRedisConnected();
	await redisClient.set(key, otp, {
		expiration: { type: "EX", value: OTP_TTL_SECONDS },
	});

	await sendEmail({
		to: user.email,
		subject: `Reset Your Password — ${config.app_name}`,
		templateName: "forgot-password",
		templateData: {
			name: user.name,
			otp,
			expirationMinutes: OTP_TTL_SECONDS / 60,
		},
	});
};

const resetPassword = async (payload: IResetPasswordPayload) => {
	const email = payload.email.trim().toLowerCase();
	const otp = payload.otp.trim();

	const user = await prisma.user.findUnique({ where: { email } });
	if (!user) {
		throw new AppError(httpStatus.NOT_FOUND, "No user found with this email");
	}
	if (user.deletedAt || user.status === UserStatus.DELETED) {
		throw new AppError(httpStatus.FORBIDDEN, "User is deleted");
	}
	if (user.status !== UserStatus.ACTIVE) {
		throw new AppError(httpStatus.FORBIDDEN, "This user is not active");
	}

	await ensureRedisConnected();
	const key = `forgot-password-otp:${user.email}`;
	const redisOtp = await redisClient.get(key);
	if (!redisOtp) {
		throw new AppError(httpStatus.BAD_REQUEST, "OTP has expired or is invalid");
	}
	if (redisOtp !== otp) {
		throw new AppError(httpStatus.BAD_REQUEST, "OTP does not match");
	}

	const hashedNewPassword = await bcrypt.hash(
		payload.newPassword,
		config.bcrypt_salt_rounds,
	);

	await prisma.user.update({
		where: { id: user.id },
		data: {
			password: hashedNewPassword,
			needPasswordChange: false,
		},
	});

	await redisClient.del([key]);

	await sendEmail({
		to: user.email,
		subject: `Password Reset Successful — ${config.app_name}`,
		templateName: "reset-password-success",
		templateData: { name: user.name },
		silent: true,
	});
};

const changePassword = async (
	userId: string,
	payload: IChangePasswordPayload,
) => {
	const user = await prisma.user.findUnique({ where: { id: userId } });
	if (!user || user.deletedAt) {
		throw new AppError(httpStatus.NOT_FOUND, "User not found");
	}
	if (!user.password) {
		throw new AppError(
			httpStatus.BAD_REQUEST,
			"Password cannot be changed for Google-only accounts",
		);
	}

	const isMatched = await bcrypt.compare(
		payload.currentPassword,
		user.password,
	);
	if (!isMatched) {
		throw new AppError(
			httpStatus.UNAUTHORIZED,
			"Current password is incorrect",
		);
	}

	const hashedNewPassword = await bcrypt.hash(
		payload.newPassword,
		config.bcrypt_salt_rounds,
	);

	await prisma.user.update({
		where: { id: user.id },
		data: {
			password: hashedNewPassword,
			needPasswordChange: false,
		},
	});
};

const updateProfile = async (
	authUser: IAuthUser,
	payload: IUpdateProfilePayload,
) => {
	return prisma.user.update({
		where: { id: authUser.userId },
		data: {
			...(payload.name ? { name: payload.name } : {}),
			...(payload.phone !== undefined ? { phone: payload.phone } : {}),
		},
		omit: { password: true },
	});
};

const uploadProfileImage = async (buffer: Buffer, userId: string) => {
	const currentUser = await prisma.user.findUnique({
		where: { id: userId },
		select: { imagePublicId: true, imageUrl: true },
	});

	if (!currentUser) {
		throw new AppError(httpStatus.NOT_FOUND, "User not found");
	}

	const appFolder = slugify(config.app_name) || "app";
	const uploaded = await uploadBufferToCloudinary(
		buffer,
		`${appFolder}/profiles`,
	);

	const updatedUser = await prisma.user.update({
		where: { id: userId },
		data: {
			imageUrl: uploaded.secure_url,
			imagePublicId: uploaded.public_id,
		},
		omit: { password: true },
	});

	if (currentUser.imagePublicId && currentUser.imageUrl) {
		await deleteFromCloudinary(currentUser.imagePublicId);
	}

	return updatedUser;
};

export const AuthService = {
	registerUser,
	resendRegistrationOtp,
	verifyEmail,
	loginUser,
	getMe,
	refreshToken,
	googleLogin,
	forgotPassword,
	resetPassword,
	changePassword,
	updateProfile,
	uploadProfileImage,
};
