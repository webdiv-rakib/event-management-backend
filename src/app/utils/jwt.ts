import jwt, { type JwtPayload, type SignOptions } from "jsonwebtoken";

export interface AccessTokenPayload extends JwtPayload {
	userId: string;
	role: string;
	email: string;
	name: string;
}

const createToken = (
	payload: JwtPayload,
	secret: string,
	expiresIn: SignOptions["expiresIn"],
) => {
	return jwt.sign(payload, secret, { expiresIn });
};

const verifyToken = (token: string, secret: string) => {
	try {
		const verifiedToken = jwt.verify(token, secret);
		if (typeof verifiedToken === "string") {
			return { success: false, error: "Invalid token payload." };
		}
		return {
			success: true,
			data: verifiedToken,
		};
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Token verification failed";
		return {
			success: false,
			error: message,
		};
	}
};

export const jwtUtils = {
	createToken,
	verifyToken,
};
