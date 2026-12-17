import path from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ path: path.join(process.cwd(), ".env") });

const envSchema = z.object({
	APP_NAME: z.string().default("MyApp"),
	NODE_ENV: z
		.enum(["development", "production", "test"])
		.default("development"),
	PORT: z.coerce.number().int().positive().default(5000),
	DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
	BACKEND_URL: z.string().default("http://localhost:5000"),
	FRONTEND_URL: z.string().default("http://localhost:3000"),
	ALLOWED_ORIGINS: z.string().default(""),
	BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(4).max(16).default(10),
	JWT_ACCESS_SECRET: z.string().min(1, "JWT_ACCESS_SECRET is required"),
	JWT_REFRESH_SECRET: z.string().min(1, "JWT_REFRESH_SECRET is required"),
	JWT_ACCESS_EXPIRES_IN: z.string().default("1d"),
	JWT_REFRESH_EXPIRES_IN: z.string().default("7d"),
	SUPER_ADMIN_NAME: z.string().default("Super Admin"),
	SUPER_ADMIN_EMAIL: z.string().optional(),
	SUPER_ADMIN_PASSWORD: z.string().optional(),
	REDIS_USER: z.string().default("default"),
	REDIS_PASSWORD: z.string().default(""),
	REDIS_HOST: z.string().default(""),
	REDIS_PORT: z.coerce.number().int().positive().default(6379),
	SMTP_USER: z.string().default(""),
	SMTP_SENDER: z.string().optional(),
	SMTP_PASSWORD: z.string().default(""),
	CLOUDINARY_CLOUD_NAME: z.string().default(""),
	CLOUDINARY_API_KEY: z.string().default(""),
	CLOUDINARY_API_SECRET: z.string().default(""),
	GOOGLE_CLIENT_ID: z.string().default(""),
	GOOGLE_CLIENT_SECRET: z.string().default(""),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
	const formattedErrors = parsedEnv.error.issues
		.map((issue) => `${issue.path.join(".")}: ${issue.message}`)
		.join("; ");
	throw new Error(`Invalid environment configuration: ${formattedErrors}`);
}

const env = parsedEnv.data;

export default {
	app_name: env.APP_NAME,
	node_env: env.NODE_ENV,
	port: env.PORT,
	database_url: env.DATABASE_URL,
	backend_url: env.BACKEND_URL.replace(/\/+$/, ""),
	frontend_url: env.FRONTEND_URL.replace(/\/+$/, ""),
	allowed_origins: env.ALLOWED_ORIGINS.split(",")
		.map((origin) => origin.trim().replace(/\/+$/, ""))
		.filter(Boolean),
	bcrypt_salt_rounds: env.BCRYPT_SALT_ROUNDS,
	jwt_access_secret: env.JWT_ACCESS_SECRET,
	jwt_refresh_secret: env.JWT_REFRESH_SECRET,
	jwt_access_expires_in: env.JWT_ACCESS_EXPIRES_IN,
	jwt_refresh_expires_in: env.JWT_REFRESH_EXPIRES_IN,
	super_admin_name: env.SUPER_ADMIN_NAME,
	super_admin_email: env.SUPER_ADMIN_EMAIL,
	super_admin_password: env.SUPER_ADMIN_PASSWORD,
	redis_user: env.REDIS_USER,
	redis_password: env.REDIS_PASSWORD,
	redis_host: env.REDIS_HOST.trim(),
	redis_port: env.REDIS_PORT,
	smtp_user: env.SMTP_USER.trim(),
	smtp_sender: (env.SMTP_SENDER ?? env.SMTP_USER).trim(),
	smtp_password: env.SMTP_PASSWORD,
	cloudinary_cloud_name: env.CLOUDINARY_CLOUD_NAME.trim(),
	cloudinary_api_key: env.CLOUDINARY_API_KEY.trim(),
	cloudinary_api_secret: env.CLOUDINARY_API_SECRET.trim(),
	google_client_id: env.GOOGLE_CLIENT_ID.trim(),
	google_client_secret: env.GOOGLE_CLIENT_SECRET.trim(),
};
