import { Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import httpStatus from "http-status";
import { checkinService } from "./checkin.service";

const verifyTicket = catchAsync(async (req: Request, res: Response) => {
  const result = await checkinService.verifyAndCheckInTicket({
    qrToken: req.body.qrToken,
    eventId: req.body.eventId,
    checkedInById: req.user!.userId,
    assignmentId: req.body.assignmentId,
  });

  sendResponse(res, {
    statusCode: result.status === "VALID" ? 200 : 409,
    success: result.status === "VALID",
    message: result.message,
    data: result,
  });
});

export const checkInController = {
  verifyTicket,
};
