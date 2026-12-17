import type { CookieOptions, Response } from "express";
import config from "../config";

const baseCookieOptions = (): CookieOptions => {
	const isProduction = config.node_env === "production";
	return {
		httpOnly: true,
		secure: isProduction,
		sameSite: isProduction ? "none" : "lax",
	};
};

export const setAuthCookies = (
	res: Response,
	accessToken: string,
	refreshToken: string,
) => {
	const base = baseCookieOptions();
	res.cookie("accessToken", accessToken, {
		...base,
		maxAge: 1000 * 60 * 60 * 24,
	});
	res.cookie("refreshToken", refreshToken, {
		...base,
		maxAge: 1000 * 60 * 60 * 24 * 7,
	});
};

export const clearAuthCookies = (res: Response) => {
	const base = baseCookieOptions();
	res.clearCookie("accessToken", base);
	res.clearCookie("refreshToken", base);
};
