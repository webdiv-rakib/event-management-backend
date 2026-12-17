import cookieParser from "cookie-parser";
import cors from "cors";
import express, {
	type Application,
	type Request,
	type Response,
} from "express";
import httpStatus from "http-status";
import config from "./app/config";
import { globalErrorHandler } from "./app/middleware/globalErrorHandler";
import { notFound } from "./app/middleware/notFound";
import { AppRoutes } from "./app/routes";

const app: Application = express();

const allowedOrigins = new Set(
	[config.frontend_url, ...config.allowed_origins]
		.map((origin) => origin.replace(/\/+$/, ""))
		.filter(Boolean),
);

app.use(
	cors({
		origin: (origin, callback) => {
			if (!origin) {
				callback(null, true);
				return;
			}
			const normalized = origin.replace(/\/+$/, "");
			if (allowedOrigins.has(normalized)) {
				callback(null, true);
				return;
			}
			callback(new Error(`Origin ${origin} is not allowed by CORS`));
		},
		credentials: true,
	}),
);

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(cookieParser());

app.use("/api/v1", AppRoutes);

app.get("/health", (_req: Request, res: Response) => {
	res.status(httpStatus.OK).json({
		success: true,
		message: `${config.app_name} API is healthy`,
		timestamp: new Date().toISOString(),
	});
});

app.get("/", (_req: Request, res: Response) => {
	res.status(httpStatus.OK).json({
		success: true,
		message: `Welcome to ${config.app_name} Backend API`,
	});
});

app.use(notFound);
app.use(globalErrorHandler);

export default app;
