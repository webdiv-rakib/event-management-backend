import httpStatus from "http-status";
import {
	Prisma,
	type Prisma as PrismaTypes,
} from "../../../generated/prisma/client";
import {
	EventStatus,
	EventVisibility,
	OrganizationStatus,
	Role,
	UserStatus,
} from "../../../generated/prisma/enums";
import { AppError } from "../../errors/AppError";
import { prisma } from "../../lib/prisma";
import { slugify } from "../../utils/slug";

export interface CategoryListQuery {
	page: number;
	limit: number;
	search?: string;
	sort:
		| "name_asc"
		| "name_desc"
		| "sortOrder_asc"
		| "sortOrder_desc"
		| "createdAt_asc"
		| "createdAt_desc";
}

type CategoryPayload = {
	name: string;
	slug?: string;
	description?: string | null;
	imageUrl?: string | null;
	sortOrder?: number;
};

const publicCategorySelect = {
	id: true,
	name: true,
	slug: true,
	description: true,
	imageUrl: true,
	sortOrder: true,
	_count: {
		select: {
			events: {
				where: {
					status: EventStatus.PUBLISHED,
					visibility: EventVisibility.PUBLIC,
					organizer: {
						is: {
							role: Role.ORGANIZER,
							status: UserStatus.ACTIVE,
							deletedAt: null,
						},
					},
					OR: [
						{ organizationId: null },
						{
							organization: {
								is: {
									status: OrganizationStatus.ACTIVE,
									deletedAt: null,
								},
							},
						},
					],
				},
			},
		},
	},
} satisfies PrismaTypes.EventCategorySelect;

const adminCategorySelect = {
	id: true,
	name: true,
	slug: true,
	description: true,
	imageUrl: true,
	isActive: true,
	sortOrder: true,
	createdAt: true,
	updatedAt: true,
} satisfies PrismaTypes.EventCategorySelect;

const withPublishedEventCount = <T extends { _count: { events: number } }>(
	category: T,
) => {
	const { _count, ...categoryDetails } = category;
	return {
		...categoryDetails,
		publishedEventCount: _count.events,
	};
};

const throwCategoryWriteError = (error: unknown): never => {
	if (error instanceof Prisma.PrismaClientKnownRequestError) {
		if (error.code === "P2002") {
			throw new AppError(
				httpStatus.CONFLICT,
				"A category with this name or slug already exists",
			);
		}
		if (error.code === "P2003") {
			throw new AppError(
				httpStatus.CONFLICT,
				"Category cannot be deleted while events are assigned to it",
			);
		}
		if (error.code === "P2025") {
			throw new AppError(httpStatus.NOT_FOUND, "Category not found");
		}
	}
	throw error;
};

const ensureNameAvailable = async (name: string, excludeId?: string) => {
	const existing = await prisma.eventCategory.findUnique({
		where: { name },
		select: { id: true },
	});
	if (existing && existing.id !== excludeId) {
		throw new AppError(
			httpStatus.CONFLICT,
			"A category with this name already exists",
		);
	}
};

const ensureExplicitSlugAvailable = async (
	slug: string,
	excludeId?: string,
) => {
	const existing = await prisma.eventCategory.findUnique({
		where: { slug },
		select: { id: true },
	});
	if (existing && existing.id !== excludeId) {
		throw new AppError(
			httpStatus.CONFLICT,
			"A category with this slug already exists",
		);
	}
	return slug;
};

const createUniqueSlug = async (base: string, excludeId?: string) => {
	const normalizedBase = slugify(base) || "category";
	let suffix = 1;
	while (true) {
		const slug = suffix === 1 ? normalizedBase : `${normalizedBase}-${suffix}`;
		const existing = await prisma.eventCategory.findUnique({
			where: { slug },
			select: { id: true },
		});
		if (!existing || existing.id === excludeId) {
			return slug;
		}
		suffix += 1;
	}
};

const getCategories = async (query: CategoryListQuery) => {
	const where: PrismaTypes.EventCategoryWhereInput = {
		isActive: true,
		...(query.search
			? { name: { contains: query.search, mode: "insensitive" } }
			: {}),
	};
	const [categories, total] = await Promise.all([
		prisma.eventCategory.findMany({
			where,
			skip: (query.page - 1) * query.limit,
			take: query.limit,
			orderBy: [
				{
					[query.sort.startsWith("name_")
						? "name"
						: query.sort.startsWith("sortOrder_")
							? "sortOrder"
							: "createdAt"]: query.sort.endsWith("_asc") ? "asc" : "desc",
				},
				{ id: "asc" },
			],
			select: publicCategorySelect,
		}),
		prisma.eventCategory.count({ where }),
	]);
	return {
		categories: categories.map(withPublishedEventCount),
		meta: {
			page: query.page,
			limit: query.limit,
			total,
			totalPages: Math.max(1, Math.ceil(total / query.limit)),
		},
	};
};

const getCategoryBySlug = async (slug: string) => {
	const category = await prisma.eventCategory.findFirst({
		where: { slug, isActive: true },
		select: publicCategorySelect,
	});
	if (!category) {
		throw new AppError(httpStatus.NOT_FOUND, "Category not found");
	}
	return withPublishedEventCount(category);
};

const createCategory = async (payload: CategoryPayload) => {
	await ensureNameAvailable(payload.name);
	const slug = payload.slug
		? await ensureExplicitSlugAvailable(payload.slug)
		: await createUniqueSlug(payload.name);
	try {
		return await prisma.eventCategory.create({
			data: { ...payload, slug },
			select: adminCategorySelect,
		});
	} catch (error) {
		throwCategoryWriteError(error);
	}
};

const updateCategory = async (
	id: string,
	payload: Partial<CategoryPayload>,
) => {
	const existing = await prisma.eventCategory.findUnique({
		where: { id },
		select: { id: true, name: true, slug: true },
	});
	if (!existing) {
		throw new AppError(httpStatus.NOT_FOUND, "Category not found");
	}

	if (payload.name !== undefined) {
		await ensureNameAvailable(payload.name, id);
	}
	const slug =
		payload.slug !== undefined
			? await ensureExplicitSlugAvailable(payload.slug, id)
			: payload.name !== undefined && payload.name !== existing.name
				? await createUniqueSlug(payload.name, id)
				: undefined;

	try {
		return await prisma.eventCategory.update({
			where: { id },
			data: { ...payload, slug },
			select: adminCategorySelect,
		});
	} catch (error) {
		throwCategoryWriteError(error);
	}
};

const updateCategoryStatus = async (id: string, isActive: boolean) => {
	try {
		return await prisma.eventCategory.update({
			where: { id },
			data: { isActive },
			select: adminCategorySelect,
		});
	} catch (error) {
		throwCategoryWriteError(error);
	}
};

const deleteCategory = async (id: string) => {
	const category = await prisma.eventCategory.findUnique({
		where: { id },
		select: { id: true },
	});
	if (!category) {
		throw new AppError(httpStatus.NOT_FOUND, "Category not found");
	}
	const eventCount = await prisma.event.count({ where: { categoryId: id } });
	if (eventCount > 0) {
		throw new AppError(
			httpStatus.CONFLICT,
			"Category cannot be deleted while events are assigned to it; deactivate it instead",
		);
	}
	try {
		await prisma.eventCategory.delete({ where: { id } });
	} catch (error) {
		throwCategoryWriteError(error);
	}
};

export const CategoryService = {
	getCategories,
	getCategoryBySlug,
	createCategory,
	updateCategory,
	updateCategoryStatus,
	deleteCategory,
};
