import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CategoryValidation } from "../src/app/module/category/category.validation";

describe("public category validation", () => {
	it("applies list defaults and accepts search and sorting", () => {
		assert.deepEqual(CategoryValidation.CategoryListQueryZodSchema.parse({}), {
			page: 1,
			limit: 10,
			sort: "sortOrder_asc",
		});

		const result = CategoryValidation.CategoryListQueryZodSchema.parse({
			search: "  tech ",
			page: "2",
			limit: "25",
			sort: "name_desc",
		});
		assert.equal(result.search, "tech");
		assert.equal(result.page, 2);
		assert.equal(result.limit, 25);
		assert.equal(result.sort, "name_desc");
	});

	it("rejects invalid pagination, sorting, and slugs", () => {
		assert.equal(
			CategoryValidation.CategoryListQueryZodSchema.safeParse({
				page: "0",
			}).success,
			false,
		);
		assert.equal(
			CategoryValidation.CategoryListQueryZodSchema.safeParse({
				sort: "random",
			}).success,
			false,
		);
		assert.equal(
			CategoryValidation.CategorySlugParamsZodSchema.safeParse({
				slug: "Not A Slug",
			}).success,
			false,
		);
	});
});

describe("admin category validation", () => {
	it("accepts a category with optional metadata and validates status", () => {
		const result = CategoryValidation.CreateCategoryZodSchema.parse({
			name: "  Arts & Culture ",
			imageUrl: "https://example.com/arts.jpg",
			sortOrder: 7,
		});
		assert.equal(result.name, "Arts & Culture");
		assert.equal(result.slug, undefined);
		assert.equal(
			CategoryValidation.UpdateCategoryStatusZodSchema.parse({
				isActive: false,
			}).isActive,
			false,
		);
	});

	it("rejects malformed slugs, image URLs, and empty updates", () => {
		for (const payload of [
			{ name: "Technology", slug: "Technology Category" },
			{ name: "Technology", imageUrl: "javascript:alert(1)" },
			{ name: "Technology", sortOrder: -1 },
		]) {
			assert.equal(
				CategoryValidation.CreateCategoryZodSchema.safeParse(payload).success,
				false,
			);
		}
		assert.equal(
			CategoryValidation.UpdateCategoryZodSchema.safeParse({}).success,
			false,
		);
		assert.equal(
			CategoryValidation.UpdateCategoryStatusZodSchema.safeParse({
				isActive: "false",
			}).success,
			false,
		);
	});
});
