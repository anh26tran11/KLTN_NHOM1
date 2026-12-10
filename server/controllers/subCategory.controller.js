import CategoryModel from "../models/category.model.js";
import SubCategoryModel from "../models/subCategory.model.js";
import ProductModel from "../models/product.model.js";
import { clearProductCache } from "./product.controller.js";
import {
    isValidHttpUrl,
    isValidObjectIdStr,
    handleControllerError,
} from "../utils/validation.js";
import { sanitizeI18nEn } from "../utils/i18nHelper.js";

const escapeRegex = (str = '') => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const extractUniqueCategoryIds = (category) => {
    if (!Array.isArray(category) || category.length === 0) {
        return { error: "Vui lòng chọn ít nhất 1 danh mục cha" };
    }
    const ids = [];
    for (const item of category) {
        const raw = item && typeof item === 'object' && '_id' in item ? item._id : item;
        if (!isValidObjectIdStr(raw)) {
            return { error: "ID danh mục cha không hợp lệ" };
        }
        ids.push(raw);
    }
    return { ids: [...new Set(ids)] };
};

export const addSubCategoryController = async (req, res) => {
    try {
        const { name, image, category, i18n } = req.body || {};

        if (typeof name !== 'string' || typeof image !== 'string') {
            return res.status(400).json({
                message: "Vui lòng điền đầy đủ các trường bắt buộc.",
                error: true,
                success: false
            });
        }

        const trimmedName = name.trim();
        if (trimmedName.length < 1 || trimmedName.length > 100) {
            return res.status(400).json({
                message: "Tên loại sản phẩm phải từ 1 đến 100 ký tự.",
                error: true,
                success: false
            });
        }

        if (!isValidHttpUrl(image)) {
            return res.status(400).json({
                message: "Đường dẫn hình ảnh phải là URL http(s) hợp lệ.",
                error: true,
                success: false
            });
        }

        const parsedCats = extractUniqueCategoryIds(category);
        if (parsedCats.error) {
            return res.status(400).json({
                message: parsedCats.error,
                error: true,
                success: false
            });
        }

        const activeParentCount = await CategoryModel.countDocuments({
            _id: { $in: parsedCats.ids },
            isDeleted: false
        });
        if (activeParentCount !== parsedCats.ids.length) {
            return res.status(400).json({
                message: "Một hoặc nhiều danh mục cha không tồn tại hoặc đã bị xóa",
                error: true,
                success: false
            });
        }

        const duplicate = await SubCategoryModel.findOne({
            name: { $regex: new RegExp(`^${escapeRegex(trimmedName)}$`, 'i') },
            isDeleted: { $ne: true }
        });
        if (duplicate) {
            return res.status(409).json({
                message: `Loại sản phẩm "${trimmedName}" đã tồn tại. Vui lòng chọn tên khác.`,
                error: true,
                success: false
            });
        }

        const safeI18n = sanitizeI18nEn(i18n, ['name']);
        const addSubCategory = new SubCategoryModel({
            name: trimmedName,
            image: image.trim(),
            category: parsedCats.ids,
            ...(safeI18n ? { i18n: safeI18n } : {}),
        });

        const saveCategory = await addSubCategory.save();
        clearProductCache();

        const populatedCategory = await SubCategoryModel.findById(saveCategory._id)
            .populate({ path: 'category', match: { isDeleted: false } });

        return res.status(201).json({
            message: "Thêm loại sản phẩm thành công",
            data: populatedCategory || saveCategory,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Không tạo được loại sản phẩm");
    }
};

export const getSubCategoryController = async (req, res) => {
    try {
        const data = await SubCategoryModel.find({ isDeleted: { $ne: true } })
            .sort({ createdAt: -1 })
            .populate({ path: 'category', match: { isDeleted: false } });

        return res.json({
            message: 'Loại sản phẩm Data',
            data,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi lấy danh sách loại sản phẩm");
    }
};

export const updateSubCategoryController = async (req, res) => {
    try {
        const { _id, name, image, category, i18n } = req.body || {};

        if (!isValidObjectIdStr(_id)) {
            return res.status(400).json({
                message: 'ID loại sản phẩm không hợp lệ',
                error: true,
                success: false
            });
        }

        const check = await SubCategoryModel.findById(_id);
        if (!check) {
            return res.status(404).json({
                message: 'Không tìm thấy loại sản phẩm',
                error: true,
                success: false
            });
        }

        if (check.isDeleted) {
            return res.status(400).json({
                message: 'Không thể chỉnh sửa loại sản phẩm đã bị xóa',
                error: true,
                success: false
            });
        }

        const updateFields = {};

        if (name !== undefined) {
            if (typeof name !== 'string') {
                return res.status(400).json({
                    message: 'Tên loại sản phẩm phải là chuỗi ký tự',
                    error: true,
                    success: false
                });
            }
            const trimmedName = name.trim();
            if (trimmedName.length < 1 || trimmedName.length > 100) {
                return res.status(400).json({
                    message: 'Tên loại sản phẩm phải từ 1 đến 100 ký tự',
                    error: true,
                    success: false
                });
            }
            if (trimmedName.toLowerCase() !== String(check.name || '').trim().toLowerCase()) {
                const duplicate = await SubCategoryModel.findOne({
                    _id: { $ne: _id },
                    name: { $regex: new RegExp(`^${escapeRegex(trimmedName)}$`, 'i') },
                    isDeleted: { $ne: true }
                });
                if (duplicate) {
                    return res.status(409).json({
                        message: `Loại sản phẩm "${trimmedName}" đã tồn tại. Vui lòng chọn tên khác.`,
                        error: true,
                        success: false
                    });
                }
            }
            updateFields.name = trimmedName;
        }

        if (image !== undefined) {
            if (typeof image !== 'string' || !isValidHttpUrl(image)) {
                return res.status(400).json({
                    message: 'Đường dẫn hình ảnh phải là URL http(s) hợp lệ',
                    error: true,
                    success: false
                });
            }
            updateFields.image = image.trim();
        }

        if (category !== undefined) {
            const parsedCats = extractUniqueCategoryIds(category);
            if (parsedCats.error) {
                return res.status(400).json({
                    message: parsedCats.error,
                    error: true,
                    success: false
                });
            }
            const activeParentCount = await CategoryModel.countDocuments({
                _id: { $in: parsedCats.ids },
                isDeleted: false
            });
            if (activeParentCount !== parsedCats.ids.length) {
                return res.status(400).json({
                    message: 'Một hoặc nhiều danh mục cha không tồn tại hoặc đã bị xóa',
                    error: true,
                    success: false
                });
            }

            // Prevent removing a parent category if active products would be left without any subcategory in that category
            const newCatSet = new Set(parsedCats.ids.map(String));
            const removedCatIds = (check.category || [])
                .map((id) => String(id))
                .filter((id) => !newCatSet.has(id));

            if (removedCatIds.length > 0) {
                const affectedProducts = await ProductModel.find({
                    subCategory: _id,
                    category: { $in: removedCatIds },
                    isDeleted: { $ne: true },
                }).select('category subCategory').lean();

                if (affectedProducts.length > 0) {
                    const otherSubIds = [...new Set(
                        affectedProducts
                            .flatMap((p) => (p.subCategory || []).map(String))
                            .filter((sid) => sid !== String(_id))
                    )];
                    const otherSubs = otherSubIds.length > 0
                        ? await SubCategoryModel.find({
                            _id: { $in: otherSubIds },
                            isDeleted: { $ne: true },
                        }).select('category').lean()
                        : [];
                    const otherSubCatMap = new Map(
                        otherSubs.map((s) => [String(s._id), new Set((s.category || []).map(String))])
                    );

                    const orphanedCount = affectedProducts.filter((p) => {
                        const pRemoved = (p.category || []).map(String).filter((cid) => removedCatIds.includes(cid));
                        const pOtherSubs = (p.subCategory || []).map(String).filter((sid) => otherSubCatMap.has(sid));
                        return pRemoved.some((cid) => !pOtherSubs.some((sid) => otherSubCatMap.get(sid).has(cid)));
                    }).length;

                    if (orphanedCount > 0) {
                        return res.status(400).json({
                            message: `Không thể bỏ danh mục cha vì ${orphanedCount} sản phẩm sẽ không còn loại sản phẩm nào thuộc danh mục đó. Vui lòng cập nhật sản phẩm trước.`,
                            error: true,
                            success: false
                        });
                    }
                }
            }

            updateFields.category = parsedCats.ids;
        }

        if (i18n !== undefined) {
            const safeI18n = sanitizeI18nEn(i18n, ['name']);
            if (safeI18n) {
                updateFields.i18n = {
                    en: {
                        name: safeI18n.en.name !== undefined ? safeI18n.en.name : check.i18n?.en?.name || '',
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

        const update = await SubCategoryModel.findByIdAndUpdate(
            _id,
            { $set: updateFields },
            { new: true, runValidators: true }
        ).populate({ path: 'category', match: { isDeleted: false } });

        clearProductCache();

        return res.json({
            message: 'Cập nhật loại sản phẩm thành công',
            error: false,
            success: true,
            data: update
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi cập nhật loại sản phẩm");
    }
};

export const deleteSubCategoryController = async (req, res) => {
    try {
        const { _id } = req.body || {};

        if (!isValidObjectIdStr(_id)) {
            return res.status(400).json({
                message: 'ID loại sản phẩm không hợp lệ',
                error: true,
                success: false
            });
        }

        const linkedProducts = await ProductModel.countDocuments({
            subCategory: { $in: [_id] },
            isDeleted: { $ne: true }
        });

        if (linkedProducts > 0) {
            return res.status(400).json({
                message: `Loại sản phẩm này đang được gắn cho ${linkedProducts} sản phẩm, không thể xóa`,
                error: true,
                success: false
            });
        }

        const deleteSubCategory = await SubCategoryModel.findOneAndUpdate(
            { _id, isDeleted: { $ne: true } },
            { $set: { isDeleted: true, deletedAt: new Date() } },
            { new: true }
        );
        if (!deleteSubCategory) {
            return res.status(404).json({
                message: 'Không tìm thấy loại sản phẩm cần xóa',
                error: true,
                success: false
            });
        }

        clearProductCache();

        return res.json({
            message: 'Xóa loại sản phẩm thành công',
            data: deleteSubCategory,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi xóa loại sản phẩm");
    }
};

// Get deleted sub-categories
export const getDeletedSubCategoriesController = async (req, res) => {
    try {
        const data = await SubCategoryModel.find({ isDeleted: true })
            .sort({ deletedAt: -1 })
            .populate({ path: 'category', match: { isDeleted: false } });

        return res.json({
            message: 'Loại sản phẩm đã xóa',
            data,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi lấy loại sản phẩm đã xóa");
    }
};

// Restore deleted sub-category
export const restoreSubCategoryController = async (req, res) => {
    try {
        const { _id } = req.body || {};

        if (!isValidObjectIdStr(_id)) {
            return res.status(400).json({
                message: 'ID loại sản phẩm không hợp lệ',
                error: true,
                success: false
            });
        }

        const subCategory = await SubCategoryModel.findById(_id);
        if (!subCategory) {
            return res.status(404).json({
                message: 'Không tìm thấy loại sản phẩm',
                error: true,
                success: false
            });
        }

        if (!subCategory.isDeleted) {
            return res.status(400).json({
                message: 'Loại sản phẩm chưa bị xóa',
                error: true,
                success: false
            });
        }

        const duplicateActive = await SubCategoryModel.findOne({
            _id: { $ne: _id },
            name: { $regex: new RegExp(`^${escapeRegex(subCategory.name.trim())}$`, 'i') },
            isDeleted: { $ne: true }
        });
        if (duplicateActive) {
            return res.status(409).json({
                message: `Loại sản phẩm "${subCategory.name}" đang tồn tại và hoạt động, không thể khôi phục trùng tên`,
                error: true,
                success: false
            });
        }

        subCategory.isDeleted = false;
        subCategory.deletedAt = null;
        await subCategory.save();
        clearProductCache();

        const populated = await SubCategoryModel.findById(subCategory._id)
            .populate({ path: 'category', match: { isDeleted: false } });

        return res.json({
            message: 'Khôi phục loại sản phẩm thành công',
            data: populated || subCategory,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi khôi phục loại sản phẩm");
    }
};

// Hard delete sub-category (permanently delete)
export const hardDeleteSubCategoryController = async (req, res) => {
    try {
        const { _id } = req.body || {};

        if (!isValidObjectIdStr(_id)) {
            return res.status(400).json({
                message: 'ID loại sản phẩm không hợp lệ',
                error: true,
                success: false
            });
        }

        const subCategory = await SubCategoryModel.findById(_id);
        if (!subCategory) {
            return res.status(404).json({
                message: 'Không tìm thấy loại sản phẩm',
                error: true,
                success: false
            });
        }

        if (subCategory.isDeleted !== true) {
            return res.status(400).json({
                message: 'Vui lòng xóa mềm loại sản phẩm trước khi xóa vĩnh viễn',
                error: true,
                success: false
            });
        }

        const activeProductCount = await ProductModel.countDocuments({
            subCategory: { $in: [_id] },
            isDeleted: { $ne: true }
        });
        if (activeProductCount > 0) {
            return res.status(400).json({
                message: `Không thể xóa vĩnh viễn loại sản phẩm đang có ${activeProductCount} sản phẩm đang hoạt động`,
                error: true,
                success: false
            });
        }

        const deleted = await SubCategoryModel.findOneAndDelete({ _id, isDeleted: true });
        if (!deleted) {
            return res.status(404).json({
                message: 'Không tìm thấy loại sản phẩm',
                error: true,
                success: false
            });
        }

        // Remove dangling sub-category ID from already soft-deleted products
        await ProductModel.updateMany(
            { subCategory: _id, isDeleted: true },
            { $pull: { subCategory: _id } }
        );

        clearProductCache();

        return res.json({
            message: 'Xóa vĩnh viễn loại sản phẩm thành công',
            data: deleted,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi xóa vĩnh viễn loại sản phẩm");
    }
};
