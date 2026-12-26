import { z } from "zod";

const verifyTicketSchema = z.object({
  qrToken: z
    .string({
      error: "QR token is required",
    })
    .trim()
    .min(1, "QR token cannot be empty"),
  eventId: z
    .string({
      error: "Event ID is required",
    })
    .trim()
    .uuid("Invalid event ID format"),
  assignmentId: z
    .string()
    .trim()
    .uuid("Invalid assignment ID format")
    .optional(),
});

export const checkInValidation = {
  verifyTicketSchema,
};
