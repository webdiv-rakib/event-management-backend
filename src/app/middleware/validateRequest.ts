import type { NextFunction, Request, Response } from "express";
import type { z } from "zod";
import { catchAsync } from "../utils/catchAsync";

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
