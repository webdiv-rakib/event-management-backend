
import type { Request, Response } from "express";
import httpStatus from "http-status";
import { getAuthUser } from "../../middleware/checkAuth";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { RefundService } from "./refund.service";

const requestRefund = catchAsync(async (req: Request, res: Response) => {
    const user = getAuthUser(req);

    const result = await RefundService.requestRefund(
        user.userId,
        req.body,
    );

    sendResponse(res, {
        statusCode: httpStatus.CREATED,
        success: true,
        message: "Refund request submitted successfully",
        data: result,
    });
});

const getMyRefunds = catchAsync(async (req: Request, res: Response) => {
    const user = getAuthUser(req);

    const result = await RefundService.getMyRefunds(
        user.userId,
        req.query,
    );

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Your refund requests retrieved successfully",
        meta: result.meta,
        data: result.data,
    });
});

const getRefundDetails = catchAsync(async (req: Request, res: Response) => {
    const user = getAuthUser(req);

    const result = await RefundService.getRefundDetails(
        req.params.id as string,
        user.userId,
        user.role,
    );

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Refund details retrieved successfully",
        data: result,
    });
});

const getAllRefunds = catchAsync(async (req: Request, res: Response) => {
    const result = await RefundService.getAllRefunds(req.query);

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "All refund requests retrieved successfully",
        meta: result.meta,
        data: result.data,
    });
});

const reviewRefund = catchAsync(async (req: Request, res: Response) => {
    const user = getAuthUser(req);

    const result = await RefundService.reviewRefund(
        req.params.id as string,
        user.userId,
        req.body,
    );

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: `Refund request ${req.body.action.toLowerCase()}d successfully`,
        data: result,
    });
});

const initiateGatewayRefund = catchAsync(async (req, res) => {
    const user = getAuthUser(req);

    const result = await RefundService.initiateGatewayRefund(
        req.params.id as string,
        user.userId,
    );

    sendResponse(res, {
        statusCode: httpStatus.ACCEPTED,
        success: true,
        message:
            "Refund submitted to SSLCommerz. Verify the gateway status before considering it completed.",
        data: result,
    });
});

const queryGatewayRefundStatus = catchAsync(async (req, res) => {
    const result = await RefundService.queryGatewayRefundStatus(
        req.params.id as string,
    );

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: result.message,
        data: result,
    });
});

export const RefundController = {
    requestRefund,
    getMyRefunds,
    getRefundDetails,
    getAllRefunds,
    reviewRefund,
    initiateGatewayRefund,
    queryGatewayRefundStatus
};
