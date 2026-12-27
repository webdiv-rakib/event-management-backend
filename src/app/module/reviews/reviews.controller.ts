
import { Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import httpStatus from "http-status";
import { reviewService } from "./reviews.service";

const CreateAReview = catchAsync(async (req: Request, res: Response) => {
  const userId = req.user?.userId;
  const eventId = req.params.id;

  const result = await reviewService.createAReviews(
    eventId as string,
    userId as string,
    req.body,
  );

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Review posted successfully",
    data: result,
  });
});

const eventWiseAllReview = catchAsync(async (req: Request, res: Response) => {
  const eventId = req.params.id;

  // Get pagination from query parameters
  const page = Number(req.query.page) || 1;
  const limit = Number(req.query.limit) || 10;

  const result = await reviewService.eventWiseAllReviews(
    eventId as string,
    page,
    limit,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Reviews retrieved successfully",
    data: result,
  });
});

export const reviewsController = {
  CreateAReview,
  eventWiseAllReview,
};
