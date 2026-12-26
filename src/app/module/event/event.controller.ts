import type { Request, Response } from "express";
import httpStatus from "http-status";
import { getAuthUser } from "../../middleware/checkAuth";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import type {
	CreateEventPayload,
	MyEventsQuery,
	PublicEventsQuery,
	UpdateEventPayload,
} from "./event.interface";
import { EventService } from "./event.service";

const getEventId = (req: Request): string => {
	const id = req.params.id;
	if (typeof id !== "string") {
		throw new Error("Invalid event ID");
	}
	return id;
};

const createEvent = catchAsync(async (req: Request, res: Response) => {
	const event = await EventService.createEvent(
		getAuthUser(req),
		req.body as CreateEventPayload,
	);
	sendResponse(res, {
		statusCode: httpStatus.CREATED,
		success: true,
		message: "Event created successfully",
		data: event,
	});
});

const updateEvent = catchAsync(async (req: Request, res: Response) => {
	const event = await EventService.updateEvent(
		getEventId(req),
		getAuthUser(req),
		req.body as UpdateEventPayload,
	);
	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Event updated successfully",
		data: event,
	});
});

const deleteEvent = catchAsync(async (req: Request, res: Response) => {
	await EventService.deleteEvent(getEventId(req), getAuthUser(req));
	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Event deleted successfully",
		data: null,
	});
});

const getMyEvents = catchAsync(async (req: Request, res: Response) => {
	const result = await EventService.getMyEvents(
		getAuthUser(req),
		req.validatedQuery as unknown as MyEventsQuery,
	);
	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Organizer events fetched successfully",
		data: result.events,
		meta: result.meta,
	});
});

const getPublicEvent = catchAsync(async (req: Request, res: Response) => {
	const event = await EventService.getPublicEvent(getEventId(req));
	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Event details fetched successfully",
		data: event,
	});
});

const getPublicEvents = catchAsync(async (req: Request, res: Response) => {
	const result = await EventService.getPublicEvents(
		req.validatedQuery as unknown as PublicEventsQuery,
	);
	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Events retrieved successfully",
		data: result.events,
		meta: result.meta,
	});
});

export const EventController = {
	createEvent,
	updateEvent,
	deleteEvent,
	getMyEvents,
	getPublicEvent,
	getPublicEvents,
};
