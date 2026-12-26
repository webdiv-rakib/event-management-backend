import { Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync";
import httpStatus from "http-status";
import { sendResponse } from "../../utils/sendResponse";
import { ticketService } from "./ticket.service";

const getMyAllTickets = catchAsync(async (req: Request, res: Response) => {
  const userId = req.user?.userId;
  const result = await ticketService.getMyAllTickets(userId as string);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "tickets retrive successfully",
    data: result,
  });
});

const getMySingleTicket = catchAsync(async (req: Request, res: Response) => {
  const userId = req.user?.userId;
  const ticketId = req.params.id;
  const result = await ticketService.getMySingleTicket(
    userId as string,
    ticketId as string,
  );
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "tickets retrive successfully",
    data: result,
  });
});

export const ticketController = {
  getMyAllTickets,
  getMySingleTicket,
};
