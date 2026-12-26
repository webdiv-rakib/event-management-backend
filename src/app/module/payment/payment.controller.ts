
import type { Request, Response } from "express";
import httpStatus from "http-status";
import config from "../../config";
import { AppError } from "../../errors/AppError";
import { getAuthUser } from "../../middleware/checkAuth";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { PaymentService } from "./payment.service";

const initiatePayment = catchAsync(async (req: Request, res: Response) => {
    const user = getAuthUser(req);

    const result = await PaymentService.initiatePayment(
        user.userId,
        req.body,
    );

    sendResponse(res, {
        statusCode: httpStatus.CREATED,
        success: true,
        message: "Payment session created successfully",
        data: result,
    });
});

const getPaymentDetails = catchAsync(async (req: Request, res: Response) => {
    const user = getAuthUser(req);

    const result = await PaymentService.getPaymentDetails(
        req.params.id as string,
        user.userId,
        user.role,
    );

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Payment details retrieved successfully",
        data: result,
    });
});

const handleSuccess = catchAsync(async (req: Request, res: Response) => {
    
    await PaymentService.processGatewayCallback(req.body);

    const transactionId = String(req.body.tran_id ?? "");

    res.redirect(
        `${config.frontend_url}/payment/success?transactionId=${encodeURIComponent(transactionId)}`,
    );
});

const handleFail = catchAsync(async (req: Request, res: Response) => {
    await PaymentService.processGatewayCallback(req.body);

    const transactionId = String(req.body.tran_id ?? "");

    res.redirect(
        `${config.frontend_url}/payment/failed?transactionId=${encodeURIComponent(transactionId)}`,
    );
});

const handleCancel = catchAsync(async (req: Request, res: Response) => {
    await PaymentService.processGatewayCallback(req.body);

    const transactionId = String(req.body.tran_id ?? "");

    res.redirect(
        `${config.frontend_url}/payment/cancelled?transactionId=${encodeURIComponent(transactionId)}`,
    );
});

const handleIPN = catchAsync(async (req: Request, res: Response) => {
    await PaymentService.processGatewayCallback(req.body);

    res.status(httpStatus.OK).json({
        success: true,
        message: "IPN received and processed",
    });
});

export const PaymentController = {
    initiatePayment,
    getPaymentDetails,
    handleSuccess,
    handleFail,
    handleCancel,
    handleIPN,
};
