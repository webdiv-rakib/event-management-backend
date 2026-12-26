
import httpStatus from "http-status";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { TicketTypeService } from "./ticket-type.service";

const createTicketType = catchAsync(async (req, res) => {
    const result = await TicketTypeService.createTicketType(
        req.body,
        req.user!.userId,
        req.user!.role
    );

    sendResponse(res, {
        statusCode: httpStatus.CREATED,
        success: true,
        message: "Ticket type created successfully",
        data: result,
    });
});

const getTicketTypesByEvent = catchAsync(async (req, res) => {
    const result = await TicketTypeService.getTicketTypesByEvent(
        req.params.eventId as string,
        req.query
    );

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Ticket types retrieved successfully",
        data: result.data,
        meta: result.meta,
    });
});

const getTicketTypeById = catchAsync(async (req, res) => {
    const result = await TicketTypeService.getTicketTypeById(
        req.params.id as string
    );

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Ticket type retrieved successfully",
        data: result,
    });
});

const updateTicketType = catchAsync(async (req, res) => {
    const result = await TicketTypeService.updateTicketType(
        req.params.id as string,
        req.body,
        req.user!.userId,
        req.user!.role
    );

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Ticket type updated successfully",
        data: result,
    });
});

const deleteTicketType = catchAsync(async (req, res) => {
    const result = await TicketTypeService.deleteTicketType(
        req.params.id as string,
        req.user!.userId,
        req.user!.role
    );

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Ticket type deactivated successfully",
        data: result,
    });
});

export const TicketTypeController = {
    createTicketType,
    getTicketTypesByEvent,
    getTicketTypeById,
    updateTicketType,
    deleteTicketType,
};
