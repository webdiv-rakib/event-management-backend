import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EventFormat } from "../src/generated/prisma/enums";
import {
	EventValidation,
	getEventLocationError,
} from "../src/app/module/event/event.validation";

describe("public event query validation", () => {
	it("requires a location matching the event format", () => {
		assert.equal(
			getEventLocationError(EventFormat.IN_PERSON, null, undefined),
			"Physical and hybrid events require a venueName",
		);
		assert.equal(
			getEventLocationError(EventFormat.HYBRID, undefined, undefined),
			"Physical and hybrid events require a venueName",
		);
		assert.equal(
			getEventLocationError(
				EventFormat.ONLINE,
				undefined,
				"https://example.com/meeting",
			),
			undefined,
		);
	});

	it("applies public discovery defaults", () => {
		const result = EventValidation.PublicEventsQueryZodSchema.parse({});

		assert.equal(result.sort, "date");
		assert.equal(result.page, 1);
		assert.equal(result.limit, 10);
	});

	it("accepts slug categories, ISO date ranges, prices, and pagination", () => {
		const result = EventValidation.PublicEventsQueryZodSchema.safeParse({
			search: " music ",
			category: "live-music",
			from: "2026-12-25",
			to: "2027-01-15",
			minPrice: "0",
			maxPrice: "250.50",
			type: "paid",
			sort: "price_asc",
			page: "2",
			limit: "25",
		});

		assert.equal(result.success, true);
		if (result.success) {
			assert.equal(result.data.search, "music");
			assert.equal(result.data.minPrice, 0);
			assert.equal(result.data.page, 2);
		}
	});

	it("rejects reversed ranges, malformed numbers, and unsupported parameters", () => {
		for (const query of [
			{ from: "2027-01-02", to: "2027-01-01" },
			{ minPrice: "10", maxPrice: "9" },
			{ minPrice: "-1" },
			{ limit: "1.5" },
			{ type: "complimentary" },
			{ unsupported: "true" },
		]) {
			assert.equal(
				EventValidation.PublicEventsQueryZodSchema.safeParse(query).success,
				false,
			);
		}
	});
});
