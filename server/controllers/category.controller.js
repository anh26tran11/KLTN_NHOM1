import ProductModel from '../models/product.model.js';
import SubCategoryModel from '../models/subCategory.model.js';
import CategoryModel from './../models/category.model.js';
import { clearProductCache } from './product.controller.js';
import {
    isValidHttpUrl,
    isValidObjectIdStr,
    handleControllerError,
} from '../utils/validation.js';
import { sanitizeI18nEn } from '../utils/i18nHelper.js';

const escapeRegex = (str = '') => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const addCategoryController = async (req, res) => {
    try {
        const { name, description, image, i18n } = req.body || {};

        if (typeof name !== 'string' || typeof image !== 'string') {
            return res.status(400).json({
                message: "Vui lòng điền đầy đủ các trường bắt buộc.",
                error: true,
                success: false
            });
        }

        const trimmedName = name.trim();
        if (trimmedName.length < 2 || trimmedName.length > 100) {
            return res.status(400).json({
                message: "Tên danh mục phải từ 2 đến 100 ký tự.",
                error: true,
                success: false
            });
        }

        if (!isValidHttpUrl(image)) {
            return res.status(400).json({
                message: "Đường dẫn hình ảnh danh mục phải là URL http(s) hợp lệ.",
                error: true,
                success: false
            });
        }

        let trimmedDescription = '';
        if (description !== undefined && description !== null) {
            if (typeof description !== 'string') {
                return res.status(400).json({
                    message: "Mô tả danh mục phải là chuỗi ký tự.",
                    error: true,
                    success: false
                });
            }
            trimmedDescription = description.trim();
            if (trimmedDescription.length > 500) {
                return res.status(400).json({
                    message: "Mô tả danh mục không vượt quá 500 ký tự.",
                    error: true,
                    success: false
                });
            }
        }

        const existingCategory = await CategoryModel.findOne({
            name: { $regex: new RegExp(`^${escapeRegex(trimmedName)}$`, 'i') },
            isDeleted: false
        });

        if (existingCategory) {
            return res.status(409).json({
                message: `Danh mục "${trimmedName}" đã tồn tại. Vui lòng chọn tên khác.`,
                error: true,
                success: false
            });
        }

        const safeI18n = sanitizeI18nEn(i18n, ['name', 'description']);
        const addCategory = new CategoryModel({
            name: trimmedName,
            image: image.trim(),
            description: trimmedDescription,
            ...(safeI18n ? { i18n: safeI18n } : {}),
        });

        const saveCategory = await addCategory.save();
        clearProductCache();

        return res.status(201).json({
            message: "Thêm danh mục thành công",
            data: saveCategory,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Không tạo được danh mục");
    }
};

export const getCategoryController = async (req, res) => {
    try {
        const data = await CategoryModel.find({ isDeleted: false }).sort({ createdAt: -1 });

        return res.json({
            message: 'Danh mục Data',
            data,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi lấy danh sách danh mục");
    }
};

export const updateCategoryController = async (req, res) => {
    try {
        const { _id, name, description, image, i18n } = req.body || {};

        if (!isValidObjectIdStr(_id)) {
            return res.status(400).json({
                message: 'ID danh mục không hợp lệ',
                error: true,
                success: false
            });
        }

        const check = await CategoryModel.findById(_id);
        if (!check || check.isDeleted) {
            return res.status(404).json({
                message: 'Không tìm thấy danh mục hoặc danh mục đã bị xóa',
                error: true,
                success: false
            });
        }

        const updateFields = {};

        if (name !== undefined) {
            if (typeof name !== 'string') {
                return res.status(400).json({
                    message: 'Tên danh mục phải là chuỗi ký tự',
                    error: true,
                    success: false
                });
            }
            const trimmedName = name.trim();
            if (trimmedName.length < 2 || trimmedName.length > 100) {
                return res.status(400).json({
                    message: 'Tên danh mục phải từ 2 đến 100 ký tự',
                    error: true,
                    success: false
                });
            }
            if (trimmedName.toLowerCase() !== String(check.name || '').trim().toLowerCase()) {
                const duplicate = await CategoryModel.findOne({
                    _id: { $ne: _id },
                    name: { $regex: new RegExp(`^${escapeRegex(trimmedName)}$`, 'i') },
                    isDeleted: false
                });

                if (duplicate) {
                    return res.status(409).json({
                        message: `Danh mục "${trimmedName}" đã tồn tại. Vui lòng chọn tên khác.`,
                        error: true,
                        success: false
                    });
                }
            }
            updateFields.name = trimmedName;
        }

        if (description !== undefined) {
            if (typeof description !== 'string') {
                return res.status(400).json({
                    message: 'Mô tả danh mục phải là chuỗi ký tự',
                    error: true,
                    success: false
                });
            }
            const trimmedDescription = description.trim();
            if (trimmedDescription.length > 500) {
                return res.status(400).json({
                    message: 'Mô tả danh mục không vượt quá 500 ký tự',
                    error: true,
                    success: false
                });
            }
            updateFields.description = trimmedDescription;
        }

        if (image !== undefined) {
            if (typeof image !== 'string' || !isValidHttpUrl(image)) {
                return res.status(400).json({
                    message: 'Đường dẫn hình ảnh không hợp lệ (không được để trống và phải là URL http/https)',
                    error: true,
                    success: false
                });
            }
            updateFields.image = image.trim();
        }

        if (i18n !== undefined) {
            const safeI18n = sanitizeI18nEn(i18n, ['name', 'description']);
            if (safeI18n) {
                updateFields.i18n = {
                    en: {
                        name: safeI18n.en.name !== undefined ? safeI18n.en.name : check.i18n?.en?.name || '',
                        description: safeI18n.en.description !== undefined ? safeI18n.en.description : check.i18n?.en?.description || '',
                    },
                };
            }
        }

        if (Object.keys(updateFields).length === 0) {
            return res.status(400).json({
                message: 'Không có dữ liệu hợp lệ để cập nhật',
                error: true,
                success: false
            });
        }

        const update = await CategoryModel.findByIdAndUpdate(
            _id,
            { $set: updateFields },
            { new: true, runValidators: true }
        );

        clearProductCache();

        return res.json({
            message: 'Cập nhật danh mục thành công',
            error: false,
            success: true,
            data: update
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi cập nhật danh mục");
    }
};

// Soft delete category
export const deleteCategoryController = async (req, res) => {
    try {
        const { _id } = req.body || {};

        if (!isValidObjectIdStr(_id)) {
            return res.status(400).json({
                message: 'ID danh mục không hợp lệ',
                error: true,
                success: false
            });
        }

        const category = await CategoryModel.findById(_id);
        if (!category) {
            return res.status(404).json({
                message: "Không tìm thấy danh mục",
                error: true,
                success: false
            });
        }

        if (category.isDeleted === true) {
            return res.status(400).json({
                message: "Danh mục đã được xóa trước đó",
                error: true,
                success: false
            });
        }

        const [activeSubCount, activeProductCount] = await Promise.all([
            SubCategoryModel.countDocuments({ category: { $in: [_id] }, isDeleted: { $ne: true } }),
            ProductModel.countDocuments({ category: { $in: [_id] }, isDeleted: { $ne: true } }),
        ]);

        if (activeSubCount > 0 || activeProductCount > 0) {
            return res.status(400).json({
                message: `Không thể xóa danh mục đang có ${activeSubCount} loại sản phẩm và ${activeProductCount} sản phẩm. Vui lòng chuyển hoặc xóa trước.`,
                error: true,
                success: false
            });
        }

        category.isDeleted = true;
        category.deletedAt = new Date();
        await category.save();
        clearProductCache();

        return res.json({
            message: 'Xóa danh mục thành công',
            data: category,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi xóa danh mục");
    }
};

// Get deleted categories
export const getDeletedCategoriesController = async (req, res) => {
    try {
        const data = await CategoryModel.find({ isDeleted: true }).sort({ deletedAt: -1 });

        return res.json({
            message: 'Danh mục đã xóa',
            data,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi lấy danh mục đã xóa");
    }
};

// Restore deleted category
export const restoreCategoryController = async (req, res) => {
    try {
        const { _id } = req.body || {};

        if (!isValidObjectIdStr(_id)) {
            return res.status(400).json({
                message: 'ID danh mục không hợp lệ',
                error: true,
                success: false
            });
        }

        const category = await CategoryModel.findById(_id);
        if (!category) {
            return res.status(404).json({
                message: "Không tìm thấy danh mục",
                error: true,
                success: false
            });
        }

        if (!category.isDeleted) {
            return res.status(400).json({
                message: "Danh mục chưa bị xóa",
                error: true,
                success: false
            });
        }

        const duplicateActive = await CategoryModel.findOne({
            _id: { $ne: _id },
            name: { $regex: new RegExp(`^${escapeRegex(category.name.trim())}$`, 'i') },
            isDeleted: false
        });
        if (duplicateActive) {
            return res.status(409).json({
                message: `Danh mục "${category.name}" đang tồn tại và hoạt động, không thể khôi phục trùng tên`,
                error: true,
                success: false
            });
        }

        category.isDeleted = false;
        category.deletedAt = null;
        await category.save();
        clearProductCache();

        return res.json({
            message: 'Khôi phục danh mục thành công',
            data: category,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi khôi phục danh mục");
    }
};

// Hard delete category (permanently delete)
export const hardDeleteCategoryController = async (req, res) => {
    try {
        const { _id } = req.body || {};

        if (!isValidObjectIdStr(_id)) {
            return res.status(400).json({
                message: 'ID danh mục không hợp lệ',
                error: true,
                success: false
            });
        }

        const category = await CategoryModel.findById(_id);
        if (!category) {
            return res.status(404).json({
                message: "Không tìm thấy danh mục",
                error: true,
                success: false
            });
        }

        if (category.isDeleted !== true) {
            return res.status(400).json({
                message: "Vui lòng xóa mềm danh mục trước khi xóa vĩnh viễn",
                error: true,
                success: false
            });
        }

        const [checkProduct, checkSubCategory] = await Promise.all([
            ProductModel.countDocuments({ category: { $in: [_id] }, isDeleted: { $ne: true } }),
            SubCategoryModel.countDocuments({ category: { $in: [_id] }, isDeleted: { $ne: true } })
        ]);

        if (checkProduct > 0 || checkSubCategory > 0) {
            return res.status(400).json({
                message: `Không thể xóa vĩnh viễn danh mục đang có ${checkSubCategory} loại sản phẩm và ${checkProduct} sản phẩm đang hoạt động`,
                error: true,
                success: false
            });
        }

        const deleteCategory = await CategoryModel.findOneAndDelete({ _id, isDeleted: true });
        if (!deleteCategory) {
            return res.status(404).json({
                message: "Không tìm thấy danh mục",
                error: true,
                success: false
            });
        }

        // Remove dangling category ID from already soft-deleted records
        await Promise.all([
            ProductModel.updateMany(
                { category: _id, isDeleted: true },
                { $pull: { category: _id } }
            ),
            SubCategoryModel.updateMany(
                { category: _id, isDeleted: true },
                { $pull: { category: _id } }
            ),
        ]);

        clearProductCache();

        return res.json({
            message: 'Xóa vĩnh viễn danh mục thành công',
            data: deleteCategory,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi xóa vĩnh viễn danh mục");
    }
};
