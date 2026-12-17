import httpStatus from "http-status";
import multer from "multer";
import { AppError } from "../errors/AppError";

const ALLOWED_IMAGE_MIME_TYPES = new Set([
	"image/jpeg",
	"image/jpg",
	"image/png",
	"image/webp",
	"image/avif",
]);

const storage = multer.memoryStorage();

export const upload = multer({
	storage,
	limits: {
		fileSize: 10 * 1024 * 1024, // 10MB
	},
	fileFilter: (_req, file, cb) => {
		if (!ALLOWED_IMAGE_MIME_TYPES.has(file.mimetype)) {
			return cb(
				new AppError(
					httpStatus.BAD_REQUEST,
					"Only JPEG, PNG, WEBP, and AVIF image files are allowed",
				),
			);
		}
		cb(null, true);
	},
});
