import multer from "multer";

const ALLOWED_IMAGE_MIMES = new Set([
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
]);

const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
    if (ALLOWED_IMAGE_MIMES.has(file?.mimetype)) {
        return cb(null, true);
    }
    const err = new Error("Chỉ chấp nhận tệp ảnh JPEG, PNG, WebP hoặc GIF (không hỗ trợ SVG/HTML/tệp khác)");
    err.code = "INVALID_FILE_TYPE";
    return cb(err, false);
};

const upload = multer({
    storage,
    fileFilter,
    limits: {
        fileSize: 5 * 1024 * 1024, // 5MB max per upload
        files: 1,
    },
});

export default upload;
