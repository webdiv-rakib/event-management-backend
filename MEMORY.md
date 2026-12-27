- [ai.validation](src/app/module/ai/ai.validation.ts) — Zod validation schemas for generate-description and summarize-feedback endpoints
- [ai.interface](src/app/module/ai/ai.interface.ts) — Type interfaces for request/response data
- [ai.service](src/app/module/ai/ai.service.ts) — Business logic with OpenRouter AI provider integration, error handling, and deterministic fallbacks
- [ai.routes](src/app/module/ai/ai.routes.ts) — Route registration with ORGANIZER auth middleware

Implemented endpoints:
1. POST /ai/generate-description — Generates event descriptions from organizer-provided inputs
2. POST /ai/summarize-feedback/:eventId — Summarizes approved reviews for an event

Key features:
- Zod validation for all inputs
- ORGANIZER role authentication with ownership verification
- OpenRouter AI provider with free model router
- Deterministic fallback when AI unavailable
- Graceful error handling for 429, 401, 403, 5xx, timeouts, network errors
- Only APPROVED reviews included in summaries
- No private data exposed to AI
- Type-safe TypeScript implementation

Environment variables needed:
- OPENROUTER_API_KEY (required for AI features)
- OPENROUTER_MODEL (default: openrouter/free)
- OPENROUTER_BASE_URL (default: https://openrouter.ai/api/v1)