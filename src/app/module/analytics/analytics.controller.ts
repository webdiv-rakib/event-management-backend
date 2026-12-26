import { Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import httpStatus from "http-status";
import { analyticsService } from "./analytics.service";
import type { IAuthUser } from "../auth/auth.interface";

const getEventOverview = catchAsync(
  async (req: Request, res: Response) => {
    const authUser = (req as any).user;
    const eventId = (req as any).params.eventId;

    const result = await analyticsService.getEventOverview(eventId, authUser);

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Event overview retrieved successfully",
      data: result,
    });
  }
);

const getEventSales = catchAsync(
  async (req: Request, res: Response) => {
    const authUser = (req as any).user;
    const eventId = (req as any).params.eventId;

    const result = await analyticsService.getEventSales(eventId, authUser);

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Event sales retrieved successfully",
      data: result,
    });
  }
);

const getTicketBreakdown = catchAsync(
  async (req: Request, res: Response) => {
    const authUser = (req as any).user;
    const eventId = (req as any).params.eventId;

    const result = await analyticsService.getTicketBreakdown(eventId, authUser);

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Ticket breakdown retrieved successfully",
      data: result,
    });
  }
);

const getEventAttendees = catchAsync(
  async (req: Request, res: Response) => {
    const authUser = (req as any).user;
    const eventId = (req as any).params.eventId;
    const query = {
      page: (req as any).query.page,
      limit: (req as any).query.limit,
      search: (req as any).query.search,
      ticketTypeId: (req as any).query.ticketTypeId,
      ticketStatus: (req as any).query.ticketStatus,
      checkInStatus: (req as any).query.checkInStatus,
      sortBy: (req as any).query.sortBy,
      sortOrder: (req as any).query.sortOrder,
    };

    const result = await analyticsService.getEventAttendees(eventId, authUser, query);

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Event attendees retrieved successfully",
      data: result,
    });
  }
);

export const analyticsController = {
  getEventOverview,
  getEventSales,
  getTicketBreakdown,
  getEventAttendees,
};