import type { Server, Socket } from "socket.io";
import { prisma } from "../lib/prisma";
import { getIO } from "../lib/socket";

export const registerEventSocket = (io: Server) => {
  io.on("connection", (socket: Socket) => {
    console.log(`Client connected: ${socket.id}`);

    // Join Event Room
    socket.on("join:event", async ({ eventId }) => {
      if (!eventId || typeof eventId !== "string") {
        socket.emit("error", { message: "Invalid eventId provided" });
        return;
      }

      // Validate event exists
      const event = await prisma.event.findUnique({
        where: { id: eventId },
        select: { id: true, title: true, status: true },
      });

      if (!event) {
        socket.emit("error", { message: "Event not found" });
        return;
      }

      if (event.status !== "PUBLISHED") {
        socket.emit("error", { message: "Event is not available for booking" });
        return;
      }

      const room = `event:${eventId}`;

      await socket.join(room);

      console.log(`${socket.id} joined ${room}`);
    });

    // Leave Event Room
    socket.on("leave:event", async ({ eventId }) => {
      if (!eventId || typeof eventId !== "string") {
        socket.emit("error", { message: "Invalid eventId provided" });
        return;
      }

      // Validate event exists
      const event = await prisma.event.findUnique({
        where: { id: eventId },
        select: { id: true },
      });

      if (!event) {
        socket.emit("error", { message: "Event not found" });
        return;
      }

      const room = `event:${eventId}`;

      await socket.leave(room);

      console.log(`${socket.id} left ${room}`);
    });

    // Disconnect
    socket.on("disconnect", () => {
      console.log(`Client disconnected: ${socket.id}`);
    });
  });
};