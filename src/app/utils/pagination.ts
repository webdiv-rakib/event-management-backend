export interface PaginationOptions {
	page: number;
	limit: number;
	skip: number;
}

export const parsePagination = (
	query: Record<string, unknown>,
	defaultLimit = 10,
): PaginationOptions => {
	const rawPage = Number(query.page);
	const rawLimit = Number(query.limit);

	const page =
		Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
	const limit =
		Number.isFinite(rawLimit) && rawLimit >= 1
			? Math.min(Math.floor(rawLimit), 100)
			: defaultLimit;

	return {
		page,
		limit,
		skip: (page - 1) * limit,
	};
};

export const buildMeta = (page: number, limit: number, total: number) => ({
	page,
	limit,
	total,
	totalPages: Math.max(1, Math.ceil(total / limit)),
});
