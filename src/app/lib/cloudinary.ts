import { v2 as Cloudinary, type UploadApiResponse } from "cloudinary";
import httpStatus from "http-status";
import config from "../config";
import { AppError } from "../errors/AppError";
import { slugify } from "../utils/slug";

export const isCloudinaryConfigured = (): boolean =>
	Boolean(
		config.cloudinary_cloud_name &&
			config.cloudinary_api_key &&
			config.cloudinary_api_secret,
	);

if (isCloudinaryConfigured()) {
	Cloudinary.config({
		cloud_name: config.cloudinary_cloud_name,
		api_key: config.cloudinary_api_key,
		api_secret: config.cloudinary_api_secret,
	});
}

export const cloudinary = Cloudinary;

const defaultRootFolder = () => slugify(config.app_name) || "app-uploads";

export const uploadBufferToCloudinary = (
	buffer: Buffer,
	folder = defaultRootFolder(),
): Promise<UploadApiResponse> => {
	if (!isCloudinaryConfigured()) {
		return Promise.reject(
			new AppError(
				httpStatus.SERVICE_UNAVAILABLE,
				"Cloudinary is not configured. Set CLOUDINARY_* variables in your .env file.",
			),
		);
	}

	return new Promise((resolve, reject) => {
		Cloudinary.uploader
			.upload_stream(
				{
					resource_type: "image",
					folder,
				},
				(error, result) => {
					if (error) {
						return reject(error);
					}
					if (!result) {
						return reject(new Error("No result returned from Cloudinary"));
					}
					resolve(result);
				},
			)
			.end(buffer);
	});
};

export const deleteFromCloudinary = async (publicId?: string | null) => {
	if (!publicId || !isCloudinaryConfigured()) return;
	try {
		await Cloudinary.uploader.destroy(publicId);
	} catch (error) {
		console.error("Failed to delete image from Cloudinary:", error);
	}
};
