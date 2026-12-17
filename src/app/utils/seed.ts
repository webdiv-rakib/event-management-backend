import bcrypt from "bcryptjs";
import { AuthProvider, Role, UserStatus } from "../../generated/prisma/enums";
import config from "../config";
import { prisma } from "../lib/prisma";

export const seedSuperAdmin = async () => {
	const email = config.super_admin_email?.trim().toLowerCase();
	const password = config.super_admin_password;

	if (!email || !password) {
		return;
	}

	const existing = await prisma.user.findUnique({ where: { email } });
	if (existing) {
		return;
	}

	const hashedPassword = await bcrypt.hash(password, config.bcrypt_salt_rounds);

	await prisma.user.create({
		data: {
			name: config.super_admin_name || "Super Admin",
			email,
			password: hashedPassword,
			role: Role.SUPER_ADMIN,
			status: UserStatus.ACTIVE,
			authProvider: AuthProvider.CREDENTIAL,
			emailVerified: true,
		},
	});

	console.log(`Seeded SUPER_ADMIN account: ${email}`);
};
