import type { Role, UserStatus } from "../../../generated/prisma/enums";

export interface IUpdateUserStatusPayload {
	status: UserStatus;
}

export interface IUpdateUserRolePayload {
	role: Role;
}
