import type { CookieOptions, Response } from "express";
import config from "../config";

const baseCookieOptions = (): CookieOptions => {
	const isProduction = config.node_env === "production";
	return {
		httpOnly: true,
		secure: isProduction,
		sameSite: isProduction ? "none" : "lax",
		path: "/",
	};
};

export const setAuthCookies = (
	res: Response,
	accessToken: string,
	refreshToken: string,
) => {
	const base = baseCookieOptions();
	res.cookie(config.jwt_access_cookie_name, accessToken, {
		...base,
		maxAge: config.jwt_access_cookie_max_age,
	});
	res.cookie(config.jwt_refresh_cookie_name, refreshToken, {
		...base,
		maxAge: config.jwt_refresh_cookie_max_age,
	});
};

export const clearAuthCookies = (res: Response) => {
	const base = baseCookieOptions();
	res.clearCookie(config.jwt_access_cookie_name, base);
	res.clearCookie(config.jwt_refresh_cookie_name, base);
};
