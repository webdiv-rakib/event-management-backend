import type { Request, Response } from "express";
import httpStatus from "http-status";
import { getAuthUser } from "../../middleware/checkAuth";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { AdminService } from "./admin.service";

const getId = (req: Request) => {
	const id = req.params.id;
	if (typeof id !== "string") throw new Error("Invalid ID");
	return id;
};

export const AdminController = {
	listOrganizers: catchAsync(async (req: Request, res: Response) => {
		const result = await AdminService.listOrganizers(
			req.validatedQuery as unknown as Parameters<
				typeof AdminService.listOrganizers
			>[0],
		);
		sendResponse(res, {
			statusCode: httpStatus.OK,
			success: true,
			message: "Organizers retrieved successfully",
			data: result.organizers,
			meta: result.meta,
		});
	}),
	approveOrganizer: catchAsync(async (req: Request, res: Response) => {
		const organizer = await AdminService.approveOrganizer(
			getId(req),
			getAuthUser(req).userId,
		);
		sendResponse(res, {
			statusCode: httpStatus.OK,
			success: true,
			message: "Organizer approved successfully",
			data: organizer,
		});
	}),
	blockOrganizer: catchAsync(async (req: Request, res: Response) => {
		const organizer = await AdminService.blockOrganizer(
			getId(req),
			getAuthUser(req).userId,
		);
		sendResponse(res, {
			statusCode: httpStatus.OK,
			success: true,
			message: "Organizer blocked successfully",
			data: organizer,
		});
	}),
	unblockOrganizer: catchAsync(async (req: Request, res: Response) => {
		const organizer = await AdminService.unblockOrganizer(
			getId(req),
			getAuthUser(req).userId,
		);
		sendResponse(res, {
			statusCode: httpStatus.OK,
			success: true,
			message: "Organizer unblocked successfully",
			data: organizer,
		});
	}),
	approveEvent: catchAsync(async (req: Request, res: Response) => {
		const event = await AdminService.approveEvent(
			getId(req),
			getAuthUser(req).userId,
		);
		sendResponse(res, {
			statusCode: httpStatus.OK,
			success: true,
			message: "Event approved successfully",
			data: event,
		});
	}),
	rejectEvent: catchAsync(async (req: Request, res: Response) => {
		const event = await AdminService.rejectEvent(
			getId(req),
			getAuthUser(req).userId,
			req.body as { reason?: string },
		);
		sendResponse(res, {
			statusCode: httpStatus.OK,
			success: true,
			message: "Event rejected successfully",
			data: event,
		});
	}),
	getStats: catchAsync(async (_req: Request, res: Response) => {
		const stats = await AdminService.getStats();
		sendResponse(res, {
			statusCode: httpStatus.OK,
			success: true,
			message: "Platform statistics retrieved successfully",
			data: stats,
		});
	}),
};
