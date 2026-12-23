import { io } from "socket.io-client";

const socket = io("http://localhost:5000", {
  transports: ["websocket"],
});

socket.on("connect", () => {
  console.log("Connected:", socket.id);

  socket.emit("join:event", {
    eventId: "test-event-123",
  });

  console.log("Join event request sent.");
});

socket.on("connect_error", (error) => {
  console.error("Connection error:", error.message);
});

socket.on("disconnect", (reason) => {
  console.log("Disconnected:", reason);
});

setTimeout(() => {
  socket.emit("leave:event", {
    eventId: "test-event-123",
  });

  console.log("Leave event request sent.");

  setTimeout(() => {
    socket.disconnect();
    process.exit(0);
  }, 1000);
}, 3000);
