import httpStatus from "http-status";
import { createClient } from "redis";
import config from "../config";
import { AppError } from "../errors/AppError";

export const isRedisConfigured = (): boolean => Boolean(config.redis_host);

export const redisClient = createClient({
	username: config.redis_user,
	password: config.redis_password || undefined,
	socket: config.redis_tls
		? {
				host: config.redis_host || "localhost",
				port: Number(config.redis_port),
				tls: true,
			}
		: {
				host: config.redis_host || "localhost",
				port: Number(config.redis_port),
			},
});

redisClient.on("error", (err) => {
	if (isRedisConfigured()) {
		console.error("Redis client error:", err);
	}
});

let connectPromise: Promise<void> | null = null;

/**
 * Ensures the shared Redis client is connected before executing cache/OTP commands.
 */
export const ensureRedisConnected = async (): Promise<void> => {
	if (!isRedisConfigured()) {
		throw new AppError(
			httpStatus.SERVICE_UNAVAILABLE,
			"Redis is not configured. Set REDIS_HOST in your .env file.",
		);
	}
	if (redisClient.isOpen) return;
	if (!connectPromise) {
		connectPromise = redisClient
			.connect()
			.then(() => undefined)
			.finally(() => {
				connectPromise = null;
			});
	}
	await connectPromise;
};
