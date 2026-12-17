import type { Request, Response } from "express";
import httpStatus from "http-status";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { ExampleService } from "./example.service";

const createExample = catchAsync(async (req: Request, res: Response) => {
	const result = await ExampleService.createExample(req.body);

	sendResponse(res, {
		statusCode: httpStatus.CREATED,
		success: true,
		message: "Created successfully",
		data: result,
	});
});

const getAllExamples = catchAsync(async (req: Request, res: Response) => {
	const result = await ExampleService.getAllExamples(req.query);

	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Records fetched successfully",
		data: result.data,
		meta: result.meta,
	});
});

const getExampleById = catchAsync(async (req: Request, res: Response) => {
	const result = await ExampleService.getExampleById(String(req.params.id));

	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Record fetched successfully",
		data: result,
	});
});

const updateExample = catchAsync(async (req: Request, res: Response) => {
	const result = await ExampleService.updateExample(
		String(req.params.id),
		req.body,
	);

	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Updated successfully",
		data: result,
	});
});

const deleteExample = catchAsync(async (req: Request, res: Response) => {
	const result = await ExampleService.deleteExample(String(req.params.id));

	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Deleted successfully",
		data: result,
	});
});

export const ExampleController = {
	createExample,
	getAllExamples,
	getExampleById,
	updateExample,
	deleteExample,
};
