import type { Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { getAuthUser } from "../../middleware/checkAuth";
import { checkinService } from "./checkin.service";

const verifyTicket = catchAsync(async (req: Request, res: Response) => {
  const { userId, role } = getAuthUser(req);
  const assignmentId = await checkinService.authorizeScanner(
    req.body.eventId,
    userId,
    role,
  );

  const result = await checkinService.verifyAndCheckInTicket({
    qrToken: req.body.qrToken,
    eventId: req.body.eventId,
    checkedInById: userId,
    assignmentId,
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
