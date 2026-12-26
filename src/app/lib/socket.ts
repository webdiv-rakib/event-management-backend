import { Server } from "socket.io";
import type { Server as HttpServer } from "node:http";
import config from "../config";

let io: Server | undefined;

export const initSocket = (httpServer: HttpServer): Server => {
	const allowedOrigins = new Set([
		config.frontend_url,
		...config.allowed_origins,
	]);

	io = new Server(httpServer, {
		cors: {
			origin: (origin, callback) => {
				if (!origin || allowedOrigins.has(origin.replace(/\/+$/, ""))) {
					callback(null, true);
					return;
				}

				callback(
					new Error(`Origin ${origin} is not allowed by Socket.IO CORS`),
				);
			},
			methods: ["GET", "POST"],
			credentials: true,
		},
	});

	console.log("Socket.IO server initialized successfully.");

	return io;
};

export const getIO = (): Server => {
	if (!io) {
		throw new Error("Socket.IO has not been initialized yet.");
	}

	return io;
};

// Realtime updates are best effort: they must never break the API request.
export const emitToEvent = (
	eventId: string,
	name: string,
	payload: unknown,
): void => {
	io?.to(`event:${eventId}`).emit(name, payload);
};
