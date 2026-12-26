import { z } from "zod";

const ticketIdParamSchema = z.object({
	id: z.string().uuid("Invalid ticket ID"),
});

export const ticketValidation = {
	ticketIdParamSchema,
};
