import type { NextFunction, Request, Response } from "express";
import type { z } from "zod";
import { catchAsync } from "../utils/catchAsync";

declare global {
	namespace Express {
		interface Request {
			validatedQuery?: Record<string, unknown>;
		}
	}
}

export const validateRequest = (zodSchema: z.ZodType) => {
	return catchAsync((req: Request, _res: Response, next: NextFunction) => {
		const payload = req.body ?? {};
		const result = zodSchema.safeParse(payload);
		if (!result.success) {
			return next(result.error);
		}
		req.body = result.data;
		next();
	});
};

export const validateQuery = (zodSchema: z.ZodType) => {
	return catchAsync((req: Request, _res: Response, next: NextFunction) => {
		const result = zodSchema.safeParse(req.query);
		if (!result.success) {
			return next(result.error);
		}
		req.validatedQuery = result.data as Record<string, unknown>;
		next();
	});
};

export const validateParams = (zodSchema: z.ZodType) => {
	return catchAsync((req: Request, _res: Response, next: NextFunction) => {
		const result = zodSchema.safeParse(req.params);
		if (!result.success) {
			return next(result.error);
		}
		req.params = result.data as Request["params"];
		next();
	});
};
