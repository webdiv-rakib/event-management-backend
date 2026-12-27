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

const corsMiddleware = cors({
	origin: (origin, callback) => {
		if (!origin || allowedOrigins.has(origin.replace(/\/+$/, ""))) {
			callback(null, true);
			return;
		}
		callback(new Error(`Origin ${origin} is not allowed by CORS`));
	},
	credentials: true,
});

const gatewayCallbackPattern = /\/payments\/(success|fail|cancel|ipn)\/?$/i;

app.use((req, res, next) => {
	if (req.method === "POST" && gatewayCallbackPattern.test(req.path)) {
		return next();
	}
	corsMiddleware(req, res, next);
});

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
