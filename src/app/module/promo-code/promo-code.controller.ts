
import httpStatus from "http-status";
import { AppError } from "../../errors/AppError";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { PromoCodeService } from "./promo-code.service";
import { PromoCodeValidation } from "./promo-code.validation";

const createPromoCode = catchAsync(async (req, res) => {
    const result = await PromoCodeService.createPromoCode(
        req.user!,
        req.body,
    );

    sendResponse(res, {
        statusCode: httpStatus.CREATED,
        success: true,
        message: "Promo code created successfully",
        data: result,
    });
});

const getAllPromoCodes = catchAsync(async (req, res) => {
    const parsed = PromoCodeValidation.promoCodeQuerySchema.safeParse(
        req.query,
    );

    if (!parsed.success) {
        throw new AppError(400, "Invalid promo code query");
    }

    const result = await PromoCodeService.getAllPromoCodes(
        req.user!,
        parsed.data,
    );

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Promo codes retrieved successfully",
        data: result,
    });
});

const getPromoCodeById = catchAsync(async (req, res) => {
    const parsed = PromoCodeValidation.promoCodeIdSchema.safeParse(
        req.params.id,
    );

    if (!parsed.success) {
        throw new AppError(400, "Invalid promo code ID");
    }

    const result = await PromoCodeService.getPromoCodeById(
        req.user!,
        parsed.data,
    );

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Promo code retrieved successfully",
        data: result,
    });
});

const updatePromoCode = catchAsync(async (req, res) => {
    const parsed = PromoCodeValidation.promoCodeIdSchema.safeParse(
        req.params.id,
    );

    if (!parsed.success) {
        throw new AppError(400, "Invalid promo code ID");
    }

    const result = await PromoCodeService.updatePromoCode(
        req.user!,
        parsed.data,
        req.body,
    );

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Promo code updated successfully",
        data: result,
    });
});

const deactivatePromoCode = catchAsync(async (req, res) => {
    const parsed = PromoCodeValidation.promoCodeIdSchema.safeParse(
        req.params.id,
    );

    if (!parsed.success) {
        throw new AppError(400, "Invalid promo code ID");
    }

    const result = await PromoCodeService.deactivatePromoCode(
        req.user!,
        parsed.data,
    );

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Promo code deactivated successfully",
        data: result,
    });
});

const validatePromoCode = catchAsync(async (req, res) => {
    const result = await PromoCodeService.validatePromoCode(
        req.user!.userId,
        req.body.code,
        req.body.eventId,
        req.body.amount,
    );

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Promo code applied successfully",
        data: result,
    });
});

export const PromoCodeController = {
    createPromoCode,
    getAllPromoCodes,
    getPromoCodeById,
    updatePromoCode,
    deactivatePromoCode,
    validatePromoCode,
};
