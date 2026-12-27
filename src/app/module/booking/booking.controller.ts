import httpStatus from "http-status";
import { AppError } from "../../errors/AppError";
import { getAuthUser } from "../../middleware/checkAuth";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { BookingService } from "./booking.service";
import { BookingValidation } from "./booking.validation";

const createBooking = catchAsync(async (req, res) => {
	const idempotencyKey = req.get("Idempotency-Key");

	if (
		!idempotencyKey ||
		idempotencyKey.length < 8 ||
		idempotencyKey.length > 160
	) {
		throw new AppError(
			400,
			"A valid Idempotency-Key header (8-160 characters) is required",
		);
	}

	const result = await BookingService.createBooking(
		req.user!.userId,
		req.body,
		idempotencyKey,
	);

	sendResponse(res, {
		statusCode: httpStatus.CREATED,
		success: true,
		message:
			"Booking created successfully. You have 10 minutes to complete payment.",
		data: result,
	});
});

const getMyBookings = catchAsync(async (req, res) => {
	const parsed = BookingValidation.bookingQuerySchema.safeParse(req.query);

	if (!parsed.success) {
		throw new AppError(
			400,
			parsed.error.issues[0]?.message || "Invalid query parameters",
		);
	}

	const result = await BookingService.getMyBookings(
		req.user!.userId,
		parsed.data,
	);

	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "My bookings retrieved successfully",
		data: result,
	});
});

const getBookingDetails = catchAsync(async (req, res) => {
	const parsed = BookingValidation.bookingIdSchema.safeParse(req.params.id);

	if (!parsed.success) {
		throw new AppError(400, "Invalid booking ID");
	}

	const result = await BookingService.getBookingDetails(
		req.user!.userId,
		parsed.data,
	);

	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Booking details retrieved successfully",
		data: result,
	});
});

const cancelBooking = catchAsync(async (req, res) => {
	const parsed = BookingValidation.bookingIdSchema.safeParse(req.params.id);

	if (!parsed.success) {
		throw new AppError(400, "Invalid booking ID");
	}

	const result = await BookingService.cancelBooking(
		req.user!.userId,
		parsed.data,
	);

	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Booking cancelled successfully and reserved stock released",
		data: result,
	});
});

const getOrganizerBookings = catchAsync(async (req, res) => {
	const parsed = BookingValidation.organizerBookingQuerySchema.safeParse(
		req.query,
	);

	if (!parsed.success) {
		throw new AppError(
			400,
			parsed.error.issues[0]?.message || "Invalid query parameters",
		);
	}

	const result = await BookingService.getOrganizerBookings(
		getAuthUser(req),
		parsed.data,
	);

	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Organizer bookings retrieved successfully",
		data: result.items,
		meta: result.meta,
	});
});

export const BookingController = {
	createBooking,
	getMyBookings,
	getBookingDetails,
	getOrganizerBookings,
	cancelBooking,
};
