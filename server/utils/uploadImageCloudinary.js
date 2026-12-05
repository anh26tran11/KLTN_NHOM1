import "dotenv/config";
import { v2 as cloudinary } from "cloudinary";
import { isValidImageMagicBytes } from "./validation.js";

const ensureCloudinaryConfigured = () => {
    cloudinary.config({
        cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
        api_key: process.env.CLOUDINARY_API_KEY,
        api_secret: process.env.CLOUDINARY_API_SECRET,
    });
};

const uploadImageCloudinary = async (image) => {
    try {
        ensureCloudinaryConfigured();
        const buffer = image?.buffer || Buffer.from(await image.arrayBuffer());

        if (!isValidImageMagicBytes(buffer)) {
            return {
                success: false,
                statusCode: 400,
                error: "Nội dung tệp không phải ảnh hợp lệ (JPEG, PNG, WebP, GIF)",
            };
        }

        const uploadImage = await new Promise((resolve, reject) => {
            cloudinary.uploader
                .upload_stream(
                    {
                        folder: process.env.CLOUDINARY_FOLDER || "restohub_uploads",
                        resource_type: "image",
                        allowed_formats: ["jpg", "jpeg", "png", "webp", "gif"],
                    },
                    (error, uploadResult) => {
                        if (error) reject(error);
                        else resolve(uploadResult);
                    }
                )
                .end(buffer);
        });

        return {
            success: true,
            data: {
                url: uploadImage.secure_url,
            },
        };
    } catch (error) {
        console.error(
            "Cloudinary upload error:",
            error?.http_code || "UPLOAD_ERROR",
            error?.message || "Unknown Cloudinary error"
        );
        return {
            success: false,
            statusCode: 502,
            error: "Lỗi khi tải ảnh lên dịch vụ lưu trữ",
        };
    }
};

export default uploadImageCloudinary;
