import type { NextFunction, Request, Response } from "express";
import httpStatus from "http-status";
import { type Role, UserStatus } from "../../generated/prisma/enums";
import config from "../config";
import { AppError } from "../errors/AppError";
import { prisma } from "../lib/prisma";
import { catchAsync } from "../utils/catchAsync";
import { jwtUtils, type AccessTokenPayload } from "../utils/jwt";

export interface RequestUser {
	email: string;
	name: string;
	userId: string;
	role: Role;
}

declare global {
	namespace Express {
		interface Request {
			user?: RequestUser;
		}
	}
}

export const getAuthUser = (req: Request): RequestUser => {
	if (!req.user) {
		throw new AppError(
			httpStatus.UNAUTHORIZED,
			"User authentication context is missing",
		);
	}
	return req.user;
};

export const auth = (...requiredRoles: Role[]) => {
	return catchAsync(
		async (req: Request, _res: Response, next: NextFunction) => {
			const token = req.cookies?.[config.jwt_access_cookie_name]
				? req.cookies[config.jwt_access_cookie_name]
				: req.headers.authorization?.startsWith("Bearer ")
					? req.headers.authorization.split(" ")[1]
					: req.headers.authorization;

			if (!token) {
				throw new AppError(
					httpStatus.UNAUTHORIZED,
					"You are not logged in. Please log in to access this resource.",
				);
			}

			const verifiedToken = jwtUtils.verifyToken(
				token,
				config.jwt_access_secret,
			);

			if (!verifiedToken.success || !verifiedToken.data) {
				throw new AppError(
					httpStatus.UNAUTHORIZED,
					verifiedToken.error || "Invalid or expired access token.",
				);
			}

			const { userId } = verifiedToken.data as AccessTokenPayload;

			if (!userId) {
				throw new AppError(httpStatus.UNAUTHORIZED, "Invalid token payload.");
			}

			const user = await prisma.user.findUnique({
				where: { id: userId },
			});

			if (!user || user.deletedAt || user.status === UserStatus.DELETED) {
				throw new AppError(
					httpStatus.UNAUTHORIZED,
					"User not found. Please log in again.",
				);
			}

			if (user.status !== UserStatus.ACTIVE) {
				throw new AppError(
					httpStatus.FORBIDDEN,
					"Your account is not active. Please contact support.",
				);
			}

			if (requiredRoles.length && !requiredRoles.includes(user.role)) {
				throw new AppError(
					httpStatus.FORBIDDEN,
					"Forbidden. You don't have permission to access this resource.",
				);
			}

			req.user = {
				email: user.email,
				name: user.name,
				userId: user.id,
				role: user.role,
			};

			next();
		},
	);
};

export const verifyToken = () =>
	catchAsync(async (req: Request, _res: Response, next: NextFunction) => {
		await auth()(req, _res, next);
	});

export const verifyRole =
	(...requiredRoles: Role[]) =>
	(req: Request, _res: Response, next: NextFunction) => {
		const authUser = req.user;
		if (!authUser) {
			throw new AppError(
				httpStatus.UNAUTHORIZED,
				"User authentication context is missing",
			);
		}
		if (requiredRoles.length && !requiredRoles.includes(authUser.role)) {
			throw new AppError(
				httpStatus.FORBIDDEN,
				"Forbidden. You don't have permission to access this resource.",
			);
		}
		next();
	};
