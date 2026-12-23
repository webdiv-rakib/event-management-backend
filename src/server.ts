import { createServer, type Server } from "node:http";
import app from "./app";
import config from "./app/config";
import { isSmtpConfigured, transporter } from "./app/lib/nodemailer";
import { prisma } from "./app/lib/prisma";
import {
  ensureRedisConnected,
  isRedisConfigured,
  redisClient,
} from "./app/lib/redis";
import { seedDefaultAccounts } from "./app/utils/seed";
import {
  startBookingExpiryWorker,
  stopBookingExpiryWorker,
} from "./app/module/booking/booking.worker";
import { initSocket } from "./app/lib/socket";
import { registerEventSocket } from "./app/socket/event.socket";

const PORT = config.port;
const httpServer = createServer(app);
const io = initSocket(httpServer);
registerEventSocket(io);
let server: Server | undefined;

const main = async () => {
  try {
    await prisma.$connect();
    console.log("Connected to PostgreSQL successfully.");

    if (isRedisConfigured()) {
      try {
        await ensureRedisConnected();
        console.log("Redis connected successfully.");
      } catch (redisError) {
        console.warn("Redis connection warning:", redisError);
      }
    } else {
      console.log("Redis not configured (skipping startup connection).");
    }

    if (isSmtpConfigured()) {
      try {
        await transporter.verify();
        console.log("Nodemailer connected successfully.");
      } catch (smtpError) {
        console.warn("Nodemailer verification warning:", smtpError);
      }
    } else {
      console.log("SMTP not configured (skipping startup verification).");
    }

    await seedDefaultAccounts();

    startBookingExpiryWorker();

    server = httpServer.listen(PORT, () => {
      console.log(`${config.app_name} server is running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Error starting the server:", error);
    await prisma.$disconnect();
    process.exit(1);
  }
};

const shutdown = async (signal: string) => {
  console.log(`Received ${signal}. Shutting down gracefully...`);

  stopBookingExpiryWorker();

  if (server) {
    server.close(async () => {
      await prisma.$disconnect();

      if (redisClient.isOpen) {
        await redisClient.quit();
      }

      process.exit(0);
    });
  } else {
    await prisma.$disconnect();
    process.exit(0);
  }
};

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

void main();
