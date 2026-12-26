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
	JWT_ACCESS_COOKIE_NAME: z.string().trim().min(1).default("accessToken"),
	JWT_REFRESH_COOKIE_NAME: z.string().trim().min(1).default("refreshToken"),
	JWT_ACCESS_COOKIE_MAX_AGE: z.coerce
		.number()
		.int()
		.positive()
		.default(86400000),
	JWT_REFRESH_COOKIE_MAX_AGE: z.coerce
		.number()
		.int()
		.positive()
		.default(604800000),
	SUPER_ADMIN_NAME: z.string().default("Super Admin"),
	SUPER_ADMIN_EMAIL: z.string().optional(),
	SUPER_ADMIN_PASSWORD: z.string().optional(),
	ADMIN_NAME: z.string().default("Admin"),
	ADMIN_EMAIL: z.string().optional(),
	ADMIN_PASSWORD: z.string().optional(),
	ORGANIZER_NAME: z.string().default("Organizer"),
	ORGANIZER_EMAIL: z.string().optional(),
	ORGANIZER_PASSWORD: z.string().optional(),
	EVENT_STAFF_NAME: z.string().default("Event Staff"),
	EVENT_STAFF_EMAIL: z.string().optional(),
	EVENT_STAFF_PASSWORD: z.string().optional(),
	USER_NAME: z.string().default("User"),
	USER_EMAIL: z.string().optional(),
	USER_PASSWORD: z.string().optional(),
	REDIS_USER: z.string().default("default"),
	REDIS_PASSWORD: z.string().default(""),
	REDIS_HOST: z.string().default(""),
	REDIS_PORT: z.coerce.number().int().positive().default(6379),
	REDIS_TLS: z.enum(["true", "false"]).default("false"),
	SMTP_USER: z.string().default(""),
	SMTP_SENDER: z.string().optional(),
	SMTP_PASSWORD: z.string().default(""),
	BREVO_API_KEY: z.string().default(""),
	CLOUDINARY_CLOUD_NAME: z.string().default(""),
	CLOUDINARY_API_KEY: z.string().default(""),
	CLOUDINARY_API_SECRET: z.string().default(""),
	GOOGLE_CLIENT_ID: z.string().default(""),
	GOOGLE_CLIENT_SECRET: z.string().default(""),
	QR_TOKEN_SECRET: z.string().default(""),
	STORE_ID: z.string().trim().default(""),
	STORE_PASSWORD: z.string().trim().default(""),
	SSL_COMMERZ_IS_LIVE: z
    .enum(["true", "false"])
    .default("false"),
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
	jwt_access_cookie_name: env.JWT_ACCESS_COOKIE_NAME,
	jwt_refresh_cookie_name: env.JWT_REFRESH_COOKIE_NAME,
	jwt_access_cookie_max_age: env.JWT_ACCESS_COOKIE_MAX_AGE,
	jwt_refresh_cookie_max_age: env.JWT_REFRESH_COOKIE_MAX_AGE,
	super_admin_name: env.SUPER_ADMIN_NAME,
	super_admin_email: env.SUPER_ADMIN_EMAIL,
	super_admin_password: env.SUPER_ADMIN_PASSWORD,
	admin_name: env.ADMIN_NAME,
	admin_email: env.ADMIN_EMAIL,
	admin_password: env.ADMIN_PASSWORD,
	organizer_name: env.ORGANIZER_NAME,
	organizer_email: env.ORGANIZER_EMAIL,
	organizer_password: env.ORGANIZER_PASSWORD,
	event_staff_name: env.EVENT_STAFF_NAME,
	event_staff_email: env.EVENT_STAFF_EMAIL,
	event_staff_password: env.EVENT_STAFF_PASSWORD,
	user_name: env.USER_NAME,
	user_email: env.USER_EMAIL,
	user_password: env.USER_PASSWORD,
	redis_user: env.REDIS_USER,
	redis_password: env.REDIS_PASSWORD,
	redis_host: env.REDIS_HOST.trim(),
	redis_port: env.REDIS_PORT,
	redis_tls: env.REDIS_TLS === "true",
	smtp_user: env.SMTP_USER.trim(),
	smtp_sender: (env.SMTP_SENDER ?? env.SMTP_USER).trim(),
	smtp_password: env.SMTP_PASSWORD,
	brevo_api_key: env.BREVO_API_KEY.trim(),
	cloudinary_cloud_name: env.CLOUDINARY_CLOUD_NAME.trim(),
	cloudinary_api_key: env.CLOUDINARY_API_KEY.trim(),
	cloudinary_api_secret: env.CLOUDINARY_API_SECRET.trim(),
	google_client_id: env.GOOGLE_CLIENT_ID.trim(),
	google_client_secret: env.GOOGLE_CLIENT_SECRET.trim(),
	qr_token_secret: env.QR_TOKEN_SECRET.trim(),
	sslcommerz_store_id: env.STORE_ID.trim(),
	sslcommerz_store_password: env.STORE_PASSWORD.trim(),
	sslcommerz_is_live: env.SSL_COMMERZ_IS_LIVE === "true",
};
