import httpStatus from "http-status";
import type { Prisma } from "../../../generated/prisma/client";
import { Role, UserStatus } from "../../../generated/prisma/enums";
import { AppError } from "../../errors/AppError";
import { prisma } from "../../lib/prisma";
import { buildMeta, parsePagination } from "../../utils/pagination";

const getAllUsers = async (query: Record<string, unknown>) => {
	const { page, limit, skip } = parsePagination(query);

	const role =
		typeof query.role === "string" &&
		Object.values(Role).includes(query.role as Role)
			? (query.role as Role)
			: undefined;

	const status =
		typeof query.status === "string" &&
		Object.values(UserStatus).includes(query.status as UserStatus)
			? (query.status as UserStatus)
			: undefined;

	const search =
		typeof query.search === "string" ? query.search.trim() : undefined;

	const where: Prisma.UserWhereInput = {
		isDeleted: false,
		...(role ? { role } : {}),
		...(status ? { status } : {}),
		...(search
			? {
					OR: [
						{ name: { contains: search, mode: "insensitive" } },
						{ email: { contains: search, mode: "insensitive" } },
						{ phone: { contains: search, mode: "insensitive" } },
					],
				}
			: {}),
	};

	const [users, total] = await Promise.all([
		prisma.user.findMany({
			where,
			skip,
			take: limit,
			orderBy: { createdAt: "desc" },
			omit: { password: true },
		}),
		prisma.user.count({ where }),
	]);

	return {
		data: users,
		meta: buildMeta(page, limit, total),
	};
};

const getUserById = async (id: string) => {
	const user = await prisma.user.findFirst({
		where: { id, isDeleted: false },
		omit: { password: true },
	});

	if (!user) {
		throw new AppError(httpStatus.NOT_FOUND, "User not found");
	}

	return user;
};

const updateUserStatus = async (id: string, status: UserStatus) => {
	const user = await prisma.user.findFirst({
		where: { id, isDeleted: false },
	});

	if (!user) {
		throw new AppError(httpStatus.NOT_FOUND, "User not found");
	}

	return prisma.user.update({
		where: { id },
		data: {
			status,
			...(status === UserStatus.DELETED
				? { isDeleted: true, deletedAt: new Date() }
				: {}),
		},
		omit: { password: true },
	});
};

const updateUserRole = async (id: string, role: Role) => {
	const user = await prisma.user.findFirst({
		where: { id, isDeleted: false },
	});

	if (!user) {
		throw new AppError(httpStatus.NOT_FOUND, "User not found");
	}

	return prisma.user.update({
		where: { id },
		data: { role },
		omit: { password: true },
	});
};

const softDeleteUser = async (id: string) => {
	const user = await prisma.user.findFirst({
		where: { id, isDeleted: false },
	});

	if (!user) {
		throw new AppError(httpStatus.NOT_FOUND, "User not found");
	}

	return prisma.user.update({
		where: { id },
		data: {
			isDeleted: true,
			status: UserStatus.DELETED,
			deletedAt: new Date(),
		},
		omit: { password: true },
	});
};

export const UserService = {
	getAllUsers,
	getUserById,
	updateUserStatus,
	updateUserRole,
	softDeleteUser,
};
