import { Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync";
import  httpStatus  from "http-status";
import { sendResponse } from "../../utils/sendResponse";

const getMyAllTickets = catchAsync(async (req: Request, res: Response) => {

	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "tickets retrive successfully",
		data: null,
	});
});

const getMySingleTicket = catchAsync(async (req: Request, res: Response) => {

	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "tickets retrive successfully",
		data: null,
	});
});

export const ticketController={
    getMyAllTickets,
    getMySingleTicket
}