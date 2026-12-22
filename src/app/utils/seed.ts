
import bcrypt from "bcryptjs";
import { AuthProvider, Role, UserStatus } from "../../generated/prisma/enums";
import config from "../config";
import { prisma } from "../lib/prisma";

type SeedUserInput = {
	name: string;
	email?: string;
	password?: string;
	role: Role;
};

const seedUserByRole = async ({
	name,
	email,
	password,
	role,
}: SeedUserInput) => {
	const normalizedEmail = email?.trim().toLowerCase();

	if (!normalizedEmail || !password) {
		return;
	}

	const existing = await prisma.user.findUnique({
		where: { email: normalizedEmail },
	});
	if (existing) {
		return;
	}

	const hashedPassword = await bcrypt.hash(password, config.bcrypt_salt_rounds);

	await prisma.user.create({
		data: {
			name,
			email: normalizedEmail,
			password: hashedPassword,
			role,
			status: UserStatus.ACTIVE,
			authProvider: AuthProvider.CREDENTIAL,
			emailVerified: true,
		},
	});

	console.log(`Seeded ${role} account: ${normalizedEmail}`);
};

export const seedSuperAdmin = async () => {
	await seedUserByRole({
		name: config.super_admin_name || "Super Admin",
		email: config.super_admin_email,
		password: config.super_admin_password,
		role: Role.SUPER_ADMIN,
	});
};

export const seedAdmin = async () => {
	await seedUserByRole({
		name: config.admin_name || "Admin",
		email: config.admin_email,
		password: config.admin_password,
		role: Role.ADMIN,
	});
};

export const seedDefaultUser = async () => {
	await seedUserByRole({
		name: config.user_name || "User",
		email: config.user_email,
		password: config.user_password,
		role: Role.ATTENDEE,
	});
};

export const seedDefaultAccounts = async () => {
	await seedSuperAdmin();
	await seedAdmin();
	await seedDefaultUser();
};

