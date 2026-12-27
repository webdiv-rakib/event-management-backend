import type { Request, Response } from "express";
import httpStatus from "http-status";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import type { CategoryListQuery } from "./category.service";
import { CategoryService } from "./category.service";

const getParam = (req: Request, key: "id" | "slug") => {
	const value = req.params[key];
	if (typeof value !== "string") {
		throw new Error(`Invalid category ${key}`);
	}
	return value;
};

export const CategoryController = {
	getCategories: catchAsync(async (req: Request, res: Response) => {
		const result = await CategoryService.getCategories(
			req.validatedQuery as unknown as CategoryListQuery,
		);
		sendResponse(res, {
			statusCode: httpStatus.OK,
			success: true,
			message: "Categories retrieved successfully",
			data: result.categories,
			meta: result.meta,
		});
	}),
	getCategoryBySlug: catchAsync(async (req: Request, res: Response) => {
		const category = await CategoryService.getCategoryBySlug(
			getParam(req, "slug"),
		);
		sendResponse(res, {
			statusCode: httpStatus.OK,
			success: true,
			message: "Category retrieved successfully",
			data: category,
		});
	}),
	createCategory: catchAsync(async (req: Request, res: Response) => {
		const category = await CategoryService.createCategory(req.body);
		sendResponse(res, {
			statusCode: httpStatus.CREATED,
			success: true,
			message: "Category created successfully",
			data: category,
		});
	}),
	updateCategory: catchAsync(async (req: Request, res: Response) => {
		const category = await CategoryService.updateCategory(
			getParam(req, "id"),
			req.body,
		);
		sendResponse(res, {
			statusCode: httpStatus.OK,
			success: true,
			message: "Category updated successfully",
			data: category,
		});
	}),
	updateCategoryStatus: catchAsync(async (req: Request, res: Response) => {
		const category = await CategoryService.updateCategoryStatus(
			getParam(req, "id"),
			req.body.isActive,
		);
		sendResponse(res, {
			statusCode: httpStatus.OK,
			success: true,
			message: "Category status updated successfully",
			data: category,
		});
	}),
	deleteCategory: catchAsync(async (req: Request, res: Response) => {
		await CategoryService.deleteCategory(getParam(req, "id"));
		sendResponse(res, {
			statusCode: httpStatus.OK,
			success: true,
			message: "Category deleted successfully",
			data: null,
		});
	}),
};
