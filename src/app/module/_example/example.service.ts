import httpStatus from "http-status";
import { AppError } from "../../errors/AppError";
import { buildMeta, parsePagination } from "../../utils/pagination";
import type {
	ICreateExamplePayload,
	IUpdateExamplePayload,
} from "./example.interface";

/**
 * Copy this `_example` folder to scaffold any new resource module.
 * Replace the placeholder return values below with Prisma queries (e.g. `prisma.<model>.findMany(...)`).
 */

const createExample = async (payload: ICreateExamplePayload) => {
	return {
		id: "replace-with-prisma-create",
		title: payload.title,
		description: payload.description ?? null,
		isActive: payload.isActive ?? true,
	};
};

const getAllExamples = async (query: Record<string, unknown>) => {
	const { page, limit } = parsePagination(query);
	const items: Array<Record<string, unknown>> = [];
	const total = 0;

	return {
		data: items,
		meta: buildMeta(page, limit, total),
	};
};

const getExampleById = async (id: string) => {
	if (!id) {
		throw new AppError(httpStatus.NOT_FOUND, "Record not found");
	}
	return { id };
};

const updateExample = async (id: string, payload: IUpdateExamplePayload) => {
	return { id, ...payload };
};

const deleteExample = async (id: string) => {
	return { id, deleted: true };
};

export const ExampleService = {
	createExample,
	getAllExamples,
	getExampleById,
	updateExample,
	deleteExample,
};
