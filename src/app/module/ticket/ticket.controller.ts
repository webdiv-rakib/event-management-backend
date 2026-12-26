import type { Request, Response } from "express";
import httpStatus from "http-status";
import { getAuthUser } from "../../middleware/checkAuth";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { ticketService } from "./ticket.service";

const getMyAllTickets = catchAsync(async (req: Request, res: Response) => {
	const { userId } = getAuthUser(req);
	const result = await ticketService.getMyAllTickets(userId);
	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "tickets retrive successfully",
		data: result,
	});
});

const getMySingleTicket = catchAsync(async (req: Request, res: Response) => {
	const { userId } = getAuthUser(req);
	const ticketId = req.params.id as string;
	const result = await ticketService.getMySingleTicket(userId, ticketId);
	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "tickets retrive successfully",
		data: result,
	});
});

const getMyTicketsPdf = catchAsync(async (req: Request, res: Response) => {
	const { userId } = getAuthUser(req);
	const ticketId = req.params.id as string;
	const { buffer, fileName } = await ticketService.getMyTicketsPdf(
		userId,
		ticketId,
	);

	res.setHeader("Content-Type", "application/pdf");
	res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
	res.setHeader("Content-Length", buffer.length);
	res.status(httpStatus.OK).send(buffer);
});

export const ticketController = {
	getMyAllTickets,
	getMySingleTicket,
	getMyTicketsPdf,
};
