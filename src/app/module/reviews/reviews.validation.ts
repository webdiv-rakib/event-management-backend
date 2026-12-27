
import { z } from "zod";

const createReviewValidationSchema = z.object({
  body: z.object({
    ticketId: z.string().uuid(),
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().max(2000).optional(),
  }),
});

export const reviewValidation = {
  createReviewValidationSchema,
};
