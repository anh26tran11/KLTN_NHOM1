import uploadImageCloudinary from "../utils/uploadImageCloudinary.js"
import { handleControllerError } from "../utils/validation.js"

const uploadImageController = async (req, res) => {
    try {
        const file = req.file

        if (!file) {
            return res.status(400).json({
                message: "Không có file nào được tải lên",
                error: true,
                success: false
            });
        }

        const uploadImage = await uploadImageCloudinary(file)

        if (!uploadImage?.success) {
            return res.status(uploadImage?.statusCode || 502).json({
                message: uploadImage?.error || "Lỗi khi tải ảnh lên",
                error: true,
                success: false
            });
        }

        return res.json({
            message: 'Tải ảnh thành công',
            data: uploadImage,
            error: false,
            success: true
        })
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi tải ảnh lên")
    }
}

export default uploadImageController