import { io } from "socket.io-client";

const socket = io("http://localhost:5000", {
	transports: ["websocket"],
});

const eventId = "01a29ef3-2aad-7666-a434-af1bb5bcf104";

socket.on("connect", () => {
	console.log("Connected:", socket.id);

	socket.emit("join:event", { eventId });

	console.log("Join event request sent.");
});

socket.on("connect_error", (error) => {
	console.error("Connection error:", error.message);
});

socket.on("error", (error) => {
	console.error("Socket error:", error);
});

socket.on("disconnect", (reason) => {
	console.log("Disconnected:", reason);
});

setTimeout(() => {
	socket.emit("leave:event", { eventId });

	console.log("Leave event request sent.");

	setTimeout(() => {
		socket.disconnect();
		process.exit(0);
	}, 1000);
}, 3000);
