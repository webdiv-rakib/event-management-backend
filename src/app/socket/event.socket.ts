import type { Server, Socket } from "socket.io";
import { z } from "zod";
import { prisma } from "../lib/prisma";

const eventRoomSchema = z.object({ eventId: z.string().uuid() });

export const registerEventSocket = (io: Server) => {
	io.on("connection", (socket: Socket) => {
		// Join Event Room
		socket.on("join:event", async (payload: unknown) => {
			const parsed = eventRoomSchema.safeParse(payload);

			if (!parsed.success) {
				socket.emit("error", { message: "Invalid eventId provided" });
				return;
			}

			const { eventId } = parsed.data;

			try {
				const event = await prisma.event.findUnique({
					where: { id: eventId },
					select: { status: true },
				});

				if (!event) {
					socket.emit("error", { message: "Event not found" });
					return;
				}

				if (event.status !== "PUBLISHED") {
					socket.emit("error", {
						message: "Event is not available for booking",
					});
					return;
				}

				await socket.join(`event:${eventId}`);
			} catch (error) {
				console.error("Failed to join event room:", error);
				socket.emit("error", { message: "Could not join the event" });
			}
		});

		// Leave Event Room
		socket.on("leave:event", async (payload: unknown) => {
			const parsed = eventRoomSchema.safeParse(payload);

			if (!parsed.success) {
				socket.emit("error", { message: "Invalid eventId provided" });
				return;
			}

			await socket.leave(`event:${parsed.data.eventId}`);
		});
	});
};
