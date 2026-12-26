import { createHmac, createHash, randomBytes } from "node:crypto";
import config from "../../config";

const getSecret = () => {
  const secret = config.qr_token_secret;

  if (!secret) {
    throw new Error("QR_TOKEN_SECRET is missing");
  }

  return secret;
};

const generateTicketNumber = (): string => {
  const random = randomBytes(4).toString("hex").toUpperCase();

  return `TKT-${new Date().getFullYear()}-${random}`;
};

const generateQrToken = (ticketId: string, eventId: string) => {
  const payload = Buffer.from(
    JSON.stringify({ ticketId, eventId, version: 1 }),
  ).toString("base64url");

  const signature = createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");

  const token = `${payload}.${signature}`;

  const tokenHash = createHash("sha256").update(token).digest("hex");

  return { token, tokenHash };
};

// Verify QR token
const verifyQrToken = (token: string) => {
  const [payload, signature] = token.split(".");

  if (!payload || !signature || token.split(".").length !== 2) {
    return null;
  }

  const expectedSignature = createHmac("sha256", getSecret())
    .update(payload)
    .digest();

  let receivedSignature: Buffer;

  try {
    receivedSignature = Buffer.from(signature, "base64url");
  } catch {
    return null;
  }

  if (
    receivedSignature.length !== expectedSignature.length ||
    !expectedSignature.equals(receivedSignature)
  ) {
    return null;
  }

  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      ticketId: string;
      eventId: string;
      version: number;
    };
  } catch {
    return null;
  }
};

export const ticketUtils = {
  generateTicketNumber,
  generateQrToken,
  verifyQrToken,
};
