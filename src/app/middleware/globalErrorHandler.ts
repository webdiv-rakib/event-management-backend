import type { NextFunction, Request, Response } from "express";
import httpStatus from "http-status";
import { MulterError } from "multer";
import { ZodError } from "zod";
import { Prisma } from "../../generated/prisma/client";
import config from "../config";
import { AppError } from "../errors/AppError";

interface ErrorSource {
	path: string;
	message: string;
}

export const globalErrorHandler = (
	err: unknown,
	_req: Request,
	res: Response,
	_next: NextFunction,
) => {
	if (config.node_env === "development") {
		console.error("Error from Global Error Handler:", err);
	}

	let statusCode: number = httpStatus.INTERNAL_SERVER_ERROR;
	let errorMessage = "Internal Server Error";
	let errorName = "InternalServerError";
	let errorSources: ErrorSource[] | undefined;

	if (err instanceof AppError) {
		statusCode = err.statusCode;
		errorMessage = err.message;
		errorName = err.name;
	} else if (
		err instanceof SyntaxError &&
		"status" in err &&
		err.status === 400 &&
		"type" in err &&
		err.type === "entity.parse.failed"
	) {
		statusCode = httpStatus.BAD_REQUEST;
		errorName = "InvalidJson";
		errorMessage = "Request body contains invalid JSON";
	} else if (err instanceof ZodError) {
		statusCode = httpStatus.BAD_REQUEST;
		errorName = "ValidationError";
		errorSources = err.issues.map((issue) => ({
			path: issue.path.join(".") || "body",
			message: issue.message,
		}));
		errorMessage = errorSources.map((s) => s.message).join("; ");
	} else if (err instanceof MulterError) {
		statusCode = httpStatus.BAD_REQUEST;
		errorName = "FileUploadError";
		errorMessage =
			err.code === "LIMIT_FILE_SIZE"
				? "Uploaded file size exceeds the 10MB limit"
				: err.message;
	} else if (err instanceof Prisma.PrismaClientValidationError) {
		statusCode = httpStatus.BAD_REQUEST;
		errorName = "PrismaValidationError";
		errorMessage = "You have provided incorrect field type or missing fields";
	} else if (err instanceof Prisma.PrismaClientKnownRequestError) {
		errorName = "PrismaKnownRequestError";
		if (err.code === "P2002") {
			statusCode = httpStatus.CONFLICT;
			errorMessage = "Duplicate value violates a unique constraint";
		} else if (err.code === "P2003") {
			statusCode = httpStatus.BAD_REQUEST;
			errorMessage = "Referenced record does not exist";
		} else if (err.code === "P2025") {
			statusCode = httpStatus.NOT_FOUND;
			errorMessage = "Requested record was not found";
		} else {
			statusCode = httpStatus.BAD_REQUEST;
			errorMessage = "Database request failed";
		}
	} else if (err instanceof Prisma.PrismaClientInitializationError) {
		errorName = "PrismaInitializationError";
		if (err.errorCode === "P1000") {
			statusCode = httpStatus.UNAUTHORIZED;
			errorMessage =
				"Authentication failed against database server. Please check your credentials";
		} else if (err.errorCode === "P1001") {
			statusCode = httpStatus.SERVICE_UNAVAILABLE;
			errorMessage = "Can't reach database server";
		}
	} else if (err instanceof Prisma.PrismaClientUnknownRequestError) {
		statusCode = httpStatus.INTERNAL_SERVER_ERROR;
		errorName = "PrismaUnknownRequestError";
		errorMessage = "Error occurred during query execution";
	} else if (err instanceof Error) {
		errorName = err.name || "Error";
		if (err.name === "JsonWebTokenError" || err.name === "TokenExpiredError") {
			statusCode = httpStatus.UNAUTHORIZED;
			errorMessage = err.message;
		} else {
			errorMessage = err.message || "Internal Server Error";
		}
	}

	const isProd = config.node_env === "production";
	const exposeMessage = !isProd || statusCode < 500;

	res.status(statusCode).json({
		success: false,
		statusCode,
		name: exposeMessage ? errorName : "InternalServerError",
		message: exposeMessage ? errorMessage : "Internal Server Error",
		...(errorSources ? { errorSources } : {}),
		...(config.node_env === "development" && err instanceof Error
			? { stack: err.stack }
			: {}),
	});
};
