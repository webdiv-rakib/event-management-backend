import type { z } from "zod";

export interface IGenerateDescriptionRequest {
	title: string;
	category: string;
	date: string;
	location: string;
	highlights: string[];
	targetAudience: string;
	tone: string;
}

export interface IGenerateDescriptionResponse {
	description: string;
}

export interface ISummarizeFeedbackRequest {
	eventId: string;
}

export interface ISummarizeFeedbackResponse {
	averageRating: number;
	totalReviews: number;
	summary: string;
	positiveFeedback: string[];
	negativeFeedback: string[];
	suggestions: string[];
}

export interface AiServiceConfig {
	openRouterApiKey?: string;
	openRouterModel?: string;
	openRouterBaseUrl?: string;
	aiTimeoutMs?: number;
	geminiApiKey?: string;
	geminiModel?: string;
}

export type { z };
