import { z } from "zod";
import { Role, UserStatus } from "../../../generated/prisma/enums";

const UpdateUserStatusZodSchema = z.object({
	status: z.enum(UserStatus),
});

const UpdateUserRoleZodSchema = z.object({
	role: z.enum(Role),
});

export const UserValidation = {
	UpdateUserStatusZodSchema,
	UpdateUserRoleZodSchema,
};
