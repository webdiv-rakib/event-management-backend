import { randomBytes } from "node:crypto";

export const generateTicketNumber = (): string => {
  const random = randomBytes(4)
    .toString("hex")
    .toUpperCase();

  return `TKT-${new Date().getFullYear()}-${random}`;
};