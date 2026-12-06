import VoucherModel from '../models/voucher.model.js';
import OrderModel from '../models/order.model.js';
import ProductModel from '../models/product.model.js';
import {
    isValidObjectIdStr,
    parseStrictInt,
    parseStrictNumber,
    parsePagination,
    getVietnamNowParts,
    handleControllerError,
    toCleanString,
} from '../utils/validation.js';
import { sanitizeI18nEn } from '../utils/i18nHelper.js';

const VALID_DISCOUNT_TYPES = ['percentage', 'fixed'];
const MAX_BULK_IDS = 200;
const MAX_RESTRICTION_IDS = 500;
const MAX_USAGE_LIMIT = 1_000_000;
const DEFAULT_UNPAGINATED_LIMIT = 200;

const parseOptionalUsageLimit = (raw) => {
    if (raw === null || raw === undefined || raw === '') {
        return { valid: true, value: null };
    }
    const parsed = parseStrictInt(raw, { min: 1, max: MAX_USAGE_LIMIT });
    if (parsed === null) {
        return {
            valid: false,
            message: `Giới hạn lượt sử dụng phải là số nguyên từ 1 đến ${MAX_USAGE_LIMIT} (hoặc để trống nếu không giới hạn)`,
        };
    }
    return { valid: true, value: parsed };
};

const parseOptionalMaxDiscount = (raw) => {
    if (raw === null || raw === undefined || raw === '') {
        return { valid: true, value: null };
    }
    const parsed = parseStrictNumber(raw, { min: 0 });
    if (parsed === null) {
        return { valid: false, message: 'Giảm giá tối đa phải là số không âm' };
    }
    return { valid: true, value: parsed };
};

const parseDateField = (raw, label) => {
    if (
        raw === null ||
        raw === undefined ||
        raw === '' ||
        typeof raw === 'boolean' ||
        (typeof raw === 'object' && !(raw instanceof Date))
    ) {
        return { valid: false, message: `${label} không hợp lệ` };
    }
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) {
        return { valid: false, message: `${label} không hợp lệ` };
    }
    return { valid: true, value: d };
};

const validateObjectIdArray = (raw, label, maxLen = MAX_RESTRICTION_IDS) => {
    if (!Array.isArray(raw)) {
        return { valid: false, message: `${label} phải là một mảng` };
    }
    if (raw.length > maxLen) {
        return { valid: false, message: `${label} tối đa ${maxLen} phần tử` };
    }
    if (raw.some((id) => !isValidObjectIdStr(id))) {
        return { valid: false, message: `${label} chứa ID không hợp lệ` };
    }
    return { valid: true, value: raw };
};

const validateVoucherDiscount = (discountType, discountValue, maxDiscount) => {
    if (typeof discountType !== 'string' || !VALID_DISCOUNT_TYPES.includes(discountType)) {
        return 'Loại giảm giá không hợp lệ (chỉ hỗ trợ percentage hoặc fixed)';
    }
    const numVal = parseStrictNumber(discountValue, { min: 0 });
    if (numVal === null || numVal <= 0) {
        return 'Giá trị giảm giá phải là số lớn hơn 0';
    }
    if (discountType === 'percentage' && numVal > 100) {
        return 'Giảm giá theo phần trăm không được vượt quá 100%';
    }
    const maxCheck = parseOptionalMaxDiscount(maxDiscount);
    if (!maxCheck.valid) {
        return maxCheck.message;
    }
    return null;
};

const isVoucherUsageExhausted = (voucher) => {
    const limit = voucher?.usageLimit;
    if (limit === null || limit === undefined || limit === -1) return false;
    return limit >= 0 && (voucher.usageCount || 0) >= limit;
};

const pickSafeVoucher = (voucher, calculatedDiscount) => ({
    _id: voucher._id,
    code: voucher.code,
    name: voucher.name,
    description: voucher.description || '',
    discountType: voucher.discountType,
    discountValue: voucher.discountValue,
    minOrderValue: voucher.minOrderValue || 0,
    maxDiscount: voucher.maxDiscount ?? null,
    startDate: voucher.startDate,
    endDate: voucher.endDate,
    isFirstTimeCustomer: Boolean(voucher.isFirstTimeCustomer),
    applyForAllProducts: Boolean(voucher.applyForAllProducts),
    products: voucher.products || [],
    categories: voucher.categories || [],
    i18n: voucher.i18n || {},
    ...(calculatedDiscount !== undefined ? { calculatedDiscount } : {}),
});

const computeDiscountAmount = (voucher, eligibleSubTotal) => {
    const base = Math.max(0, Number(eligibleSubTotal) || 0);
    if (base <= 0) return 0;
    let raw = 0;
    if (voucher.discountType === 'percentage') {
        raw = (base * (Number(voucher.discountValue) || 0)) / 100;
        if (voucher.maxDiscount !== null && voucher.maxDiscount !== undefined) {
            raw = Math.min(raw, Math.max(0, Number(voucher.maxDiscount) || 0));
        }
    } else if (voucher.discountType === 'fixed') {
        raw = Number(voucher.discountValue) || 0;
    }
    return Math.round(Math.max(0, Math.min(raw, base)));
};

const extractCartItemProductId = (item) => {
    const raw = item?.productId && typeof item.productId === 'object' ? item.productId._id : item?.productId;
    return isValidObjectIdStr(raw) ? raw : null;
};

const computeCartItemPrice = (item, dbProductMap) => {
    const pid = extractCartItemProductId(item);
    const dbProd = pid ? dbProductMap.get(pid) : null;
    const rawQty = parseStrictNumber(item?.quantity, { min: 0 });
    const qty = rawQty !== null && rawQty > 0 ? rawQty : 1;
    if (dbProd) {
        const basePrice = Math.max(0, Number(dbProd.price) || 0);
        const disc = Math.max(0, Number(dbProd.discount) || 0);
        const unit = disc > 0 ? Math.max(0, basePrice - Math.ceil((basePrice * disc) / 100)) : basePrice;
        return unit * qty;
    }
    const clientProd = item?.productId && typeof item.productId === 'object' ? item.productId : {};
    const basePrice = Math.max(0, Number(clientProd.price ?? item?.price) || 0);
    const disc = Math.max(0, Number(clientProd.discount) || 0);
    const unit = basePrice * (1 - disc / 100);
    return Math.max(0, unit * qty);
};

// Shared analytics filters and deduplication key (falls back to $_id when paymentId is null/empty)
const PAID_VOUCHER_ORDER_MATCH = {
    voucherCode: { $ne: null, $exists: true, $nin: [''] },
    isPaid: true,
    isTemporary: { $ne: true },
    status: { $ne: 'cancelled' },
    is_deleted: { $ne: true },
};

const CHECKOUT_TX_KEY_EXPR = {
    $cond: [
        {
            $and: [
                { $ne: ['$paymentId', null] },
                { $ne: ['$paymentId', ''] },
            ],
        },
        '$paymentId',
        '$_id',
    ],
};

// Helper to check if user is first time customer (ignore temporary/cancelled orders)
const checkFirstTimeCustomer = async (userId) => {
    if (!userId) return false;
    const orderCount = await OrderModel.countDocuments({
        userId,
        isTemporary: { $ne: true },
        is_deleted: { $ne: true },
        status: { $ne: 'cancelled' },
        payment_status: { $ne: 'Đã hủy' },
    });
    return orderCount === 0;
};

export const addVoucerController = async (req, res) => {
    try {
        const {
            code,
            name,
            description,
            discountType,
            discountValue,
            minOrderValue,
            maxDiscount,
            startDate,
            endDate,
            usageLimit,
            isActive,
            isFirstTimeCustomer,
            applyForAllProducts,
            products,
            categories,
        } = req.body || {};

        const cleanCode = toCleanString(code, 50);
        if (!cleanCode) {
            return res.status(400).json({
                message: 'Vui lòng nhập mã giảm giá hợp lệ (tối đa 50 ký tự)',
                error: true,
                success: false,
            });
        }
        const normalizedCode = cleanCode.toUpperCase();

        const cleanName = toCleanString(name, 200);
        if (!cleanName) {
            return res.status(400).json({
                message: 'Vui lòng nhập tên mã giảm giá hợp lệ (tối đa 200 ký tự)',
                error: true,
                success: false,
            });
        }

        let cleanDescription = '';
        if (description !== undefined && description !== null) {
            cleanDescription = toCleanString(description, 1000);
            if (cleanDescription === null) {
                return res.status(400).json({
                    message: 'Mô tả phải là chuỗi tối đa 1000 ký tự',
                    error: true,
                    success: false,
                });
            }
        }

        const discountErr = validateVoucherDiscount(discountType, discountValue, maxDiscount);
        if (discountErr) {
            return res.status(400).json({
                message: discountErr,
                error: true,
                success: false,
            });
        }
        const parsedDiscountValue = parseStrictNumber(discountValue, { min: 0 });
        const parsedMaxDiscount = parseOptionalMaxDiscount(maxDiscount).value;

        let parsedMinOrderValue = 0;
        if (minOrderValue !== undefined && minOrderValue !== null && minOrderValue !== '') {
            parsedMinOrderValue = parseStrictNumber(minOrderValue, { min: 0 });
            if (parsedMinOrderValue === null) {
                return res.status(400).json({
                    message: 'Giá trị đơn hàng tối thiểu phải là số không âm',
                    error: true,
                    success: false,
                });
            }
        }

        const usageLimitCheck = parseOptionalUsageLimit(usageLimit);
        if (!usageLimitCheck.valid) {
            return res.status(400).json({
                message: usageLimitCheck.message,
                error: true,
                success: false,
            });
        }

        const startCheck = parseDateField(startDate, 'Ngày bắt đầu');
        if (!startCheck.valid) {
            return res.status(400).json({ message: startCheck.message, error: true, success: false });
        }
        const endCheck = parseDateField(endDate, 'Ngày kết thúc');
        if (!endCheck.valid) {
            return res.status(400).json({ message: endCheck.message, error: true, success: false });
        }
        if (endCheck.value <= startCheck.value) {
            return res.status(400).json({
                message: 'Ngày kết thúc phải lớn hơn ngày bắt đầu',
                error: true,
                success: false,
            });
        }

        if (isActive !== undefined && typeof isActive !== 'boolean') {
            return res.status(400).json({ message: 'isActive phải là kiểu boolean', error: true, success: false });
        }
        if (isFirstTimeCustomer !== undefined && typeof isFirstTimeCustomer !== 'boolean') {
            return res.status(400).json({ message: 'isFirstTimeCustomer phải là kiểu boolean', error: true, success: false });
        }
        if (applyForAllProducts !== undefined && typeof applyForAllProducts !== 'boolean') {
            return res.status(400).json({ message: 'applyForAllProducts phải là kiểu boolean', error: true, success: false });
        }

        let validatedProducts = [];
        if (products !== undefined && products !== null) {
            const prodCheck = validateObjectIdArray(products, 'Danh sách sản phẩm');
            if (!prodCheck.valid) {
                return res.status(400).json({ message: prodCheck.message, error: true, success: false });
            }
            validatedProducts = prodCheck.value;
        }

        let validatedCategories = [];
        if (categories !== undefined && categories !== null) {
            const catCheck = validateObjectIdArray(categories, 'Danh sách danh mục');
            if (!catCheck.valid) {
                return res.status(400).json({ message: catCheck.message, error: true, success: false });
            }
            validatedCategories = catCheck.value;
        }

        const existVoucher = await VoucherModel.exists({ code: normalizedCode });
        if (existVoucher) {
            return res.status(409).json({
                message: 'Mã giảm giá đã tồn tại',
                error: true,
                success: false,
            });
        }

        const safeI18n = sanitizeI18nEn(req.body?.i18n, ['name', 'description']);
        const effectiveApplyAll = applyForAllProducts !== undefined ? applyForAllProducts : true;
        const voucherData = {
            code: normalizedCode,
            name: cleanName,
            description: cleanDescription,
            discountType,
            discountValue: parsedDiscountValue,
            minOrderValue: parsedMinOrderValue,
            maxDiscount: discountType === 'percentage' ? parsedMaxDiscount : null,
            startDate: startCheck.value,
            endDate: endCheck.value,
            usageLimit: usageLimitCheck.value,
            isActive: isActive !== undefined ? isActive : true,
            isFirstTimeCustomer: isFirstTimeCustomer !== undefined ? isFirstTimeCustomer : false,
            applyForAllProducts: effectiveApplyAll,
            products: effectiveApplyAll ? [] : validatedProducts,
            categories: effectiveApplyAll ? [] : validatedCategories,
            ...(safeI18n ? { i18n: safeI18n } : {}),
        };

        const addVoucher = new VoucherModel(voucherData);
        const saveVoucher = await addVoucher.save();

        return res.status(201).json({
            message: 'Thêm thành công',
            data: saveVoucher,
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(res, error, 'Lỗi khi tạo mã giảm giá');
    }
};

export const getAllVoucherController = async (req, res) => {
    try {
        const hasPagination = req.query.page !== undefined || req.query.limit !== undefined;

        if (hasPagination) {
            const pag = parsePagination(req.query.page, req.query.limit, {
                defaultLimit: 20,
                maxLimit: 100,
            });
            if (pag.error) {
                return res.status(400).json({
                    message: pag.error,
                    error: true,
                    success: false,
                });
            }

            const [data, total] = await Promise.all([
                VoucherModel.find()
                    .select('-usersUsed')
                    .sort({ createdAt: -1 })
                    .skip(pag.skip)
                    .limit(pag.limit)
                    .lean(),
                VoucherModel.countDocuments(),
            ]);

            return res.json({
                message: 'Danh mục Data',
                data,
                pagination: {
                    page: pag.page,
                    limit: pag.limit,
                    total,
                    totalPages: Math.ceil(total / pag.limit),
                },
                error: false,
                success: true,
            });
        }

        const data = await VoucherModel.find()
            .select('-usersUsed')
            .sort({ createdAt: -1 })
            .limit(DEFAULT_UNPAGINATED_LIMIT)
            .lean();

        return res.json({
            message: 'Danh mục Data',
            data,
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(res, error, 'Lỗi khi lấy danh sách mã giảm giá');
    }
};

export const updateVoucherController = async (req, res) => {
    try {
        const {
            _id,
            code,
            name,
            description,
            discountType,
            discountValue,
            minOrderValue,
            maxDiscount,
            startDate,
            endDate,
            usageLimit,
            isActive,
            isFirstTimeCustomer,
            applyForAllProducts,
            products,
            categories,
        } = req.body || {};

        if (!isValidObjectIdStr(_id)) {
            return res.status(400).json({
                message: 'ID voucher không hợp lệ',
                error: true,
                success: false,
            });
        }

        const check = await VoucherModel.findById(_id);
        if (!check) {
            return res.status(404).json({
                message: 'Không tìm thấy voucher',
                error: true,
                success: false,
            });
        }

        const updateData = {};

        if (code !== undefined) {
            const cleanCode = toCleanString(code, 50);
            if (!cleanCode) {
                return res.status(400).json({
                    message: 'Mã giảm giá không hợp lệ (tối đa 50 ký tự)',
                    error: true,
                    success: false,
                });
            }
            const normalizedCode = cleanCode.toUpperCase();
            if (normalizedCode !== check.code) {
                const duplicate = await VoucherModel.exists({ code: normalizedCode, _id: { $ne: _id } });
                if (duplicate) {
                    return res.status(409).json({
                        message: 'Mã giảm giá đã tồn tại',
                        error: true,
                        success: false,
                    });
                }
            }
            updateData.code = normalizedCode;
        }

        if (name !== undefined) {
            const cleanName = toCleanString(name, 200);
            if (!cleanName) {
                return res.status(400).json({
                    message: 'Tên mã giảm giá không hợp lệ (tối đa 200 ký tự)',
                    error: true,
                    success: false,
                });
            }
            updateData.name = cleanName;
        }

        if (description !== undefined) {
            if (description === null) {
                updateData.description = '';
            } else {
                const cleanDesc = toCleanString(description, 1000);
                if (cleanDesc === null) {
                    return res.status(400).json({
                        message: 'Mô tả phải là chuỗi tối đa 1000 ký tự',
                        error: true,
                        success: false,
                    });
                }
                updateData.description = cleanDesc;
            }
        }

        let finalStart = check.startDate;
        if (startDate !== undefined) {
            const startCheck = parseDateField(startDate, 'Ngày bắt đầu');
            if (!startCheck.valid) {
                return res.status(400).json({ message: startCheck.message, error: true, success: false });
            }
            finalStart = startCheck.value;
            updateData.startDate = finalStart;
        }

        let finalEnd = check.endDate;
        if (endDate !== undefined) {
            const endCheck = parseDateField(endDate, 'Ngày kết thúc');
            if (!endCheck.valid) {
                return res.status(400).json({ message: endCheck.message, error: true, success: false });
            }
            finalEnd = endCheck.value;
            updateData.endDate = finalEnd;
        }

        if (finalEnd <= finalStart) {
            return res.status(400).json({
                message: 'Ngày kết thúc phải lớn hơn ngày bắt đầu',
                error: true,
                success: false,
            });
        }

        const effectiveType = discountType !== undefined ? discountType : check.discountType;
        const effectiveValue = discountValue !== undefined ? discountValue : check.discountValue;
        const maxCheck = maxDiscount !== undefined
            ? parseOptionalMaxDiscount(maxDiscount)
            : { valid: true, value: check.maxDiscount ?? null };
        if (!maxCheck.valid) {
            return res.status(400).json({ message: maxCheck.message, error: true, success: false });
        }
        const effectiveMaxDiscount = maxCheck.value;

        if (discountType !== undefined || discountValue !== undefined || maxDiscount !== undefined) {
            const discountErr = validateVoucherDiscount(effectiveType, effectiveValue, effectiveMaxDiscount);
            if (discountErr) {
                return res.status(400).json({
                    message: discountErr,
                    error: true,
                    success: false,
                });
            }
            if (discountType !== undefined) updateData.discountType = discountType;
            if (discountValue !== undefined) updateData.discountValue = parseStrictNumber(discountValue, { min: 0 });
            if (effectiveType === 'percentage') {
                if (maxDiscount !== undefined) updateData.maxDiscount = effectiveMaxDiscount;
            } else {
                updateData.maxDiscount = null;
            }
        }

        if (minOrderValue !== undefined) {
            if (minOrderValue === null || minOrderValue === '') {
                updateData.minOrderValue = 0;
            } else {
                const parsedMin = parseStrictNumber(minOrderValue, { min: 0 });
                if (parsedMin === null) {
                    return res.status(400).json({
                        message: 'Giá trị đơn hàng tối thiểu phải là số không âm',
                        error: true,
                        success: false,
                    });
                }
                updateData.minOrderValue = parsedMin;
            }
        }

        if (usageLimit !== undefined) {
            const usageCheck = parseOptionalUsageLimit(usageLimit);
            if (!usageCheck.valid) {
                return res.status(400).json({ message: usageCheck.message, error: true, success: false });
            }
            updateData.usageLimit = usageCheck.value;
        }

        if (isActive !== undefined) {
            if (typeof isActive !== 'boolean') {
                return res.status(400).json({ message: 'isActive phải là kiểu boolean', error: true, success: false });
            }
            updateData.isActive = isActive;
        }

        if (isFirstTimeCustomer !== undefined) {
            if (typeof isFirstTimeCustomer !== 'boolean') {
                return res.status(400).json({ message: 'isFirstTimeCustomer phải là kiểu boolean', error: true, success: false });
            }
            updateData.isFirstTimeCustomer = isFirstTimeCustomer;
        }

        if (products !== undefined) {
            const prodCheck = validateObjectIdArray(products, 'Danh sách sản phẩm');
            if (!prodCheck.valid) {
                return res.status(400).json({ message: prodCheck.message, error: true, success: false });
            }
        }
        if (categories !== undefined) {
            const catCheck = validateObjectIdArray(categories, 'Danh sách danh mục');
            if (!catCheck.valid) {
                return res.status(400).json({ message: catCheck.message, error: true, success: false });
            }
        }

        if (applyForAllProducts !== undefined) {
            if (typeof applyForAllProducts !== 'boolean') {
                return res.status(400).json({ message: 'applyForAllProducts phải là kiểu boolean', error: true, success: false });
            }
            updateData.applyForAllProducts = applyForAllProducts;
            if (applyForAllProducts === true) {
                updateData.products = [];
                updateData.categories = [];
            } else {
                if (products !== undefined) updateData.products = products;
                if (categories !== undefined) updateData.categories = categories;
            }
        } else {
            // Preserve existing applyForAllProducts, products, and categories when omitted
            if (check.applyForAllProducts === false) {
                if (products !== undefined) updateData.products = products;
                if (categories !== undefined) updateData.categories = categories;
            }
        }

        if (req.body?.i18n !== undefined) {
            const safeI18n = sanitizeI18nEn(req.body.i18n, ['name', 'description']);
            if (safeI18n) {
                updateData.i18n = {
                    en: {
                        name: safeI18n.en.name !== undefined ? safeI18n.en.name : check.i18n?.en?.name || '',
                        description: safeI18n.en.description !== undefined ? safeI18n.en.description : check.i18n?.en?.description || '',
                    },
                };
            }
        }

        const update = await VoucherModel.findByIdAndUpdate(
            _id,
            { $set: updateData },
            { new: true, runValidators: true }
        ).select('-usersUsed');

        return res.json({
            message: 'Cập nhật thành công',
            data: update,
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(res, error, 'Lỗi khi cập nhật mã giảm giá');
    }
};

export const deleteVoucherController = async (req, res) => {
    try {
        const { _id } = req.body || {};

        if (!isValidObjectIdStr(_id)) {
            return res.status(400).json({
                message: 'ID voucher không hợp lệ',
                error: true,
                success: false,
            });
        }

        const deleteVoucher = await VoucherModel.findByIdAndDelete(_id).select('-usersUsed');
        if (!deleteVoucher) {
            return res.status(404).json({
                message: 'Không tìm thấy mã giảm giá',
                error: true,
                success: false,
            });
        }

        return res.json({
            message: 'Xóa thành công',
            data: deleteVoucher,
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(res, error, 'Lỗi khi xóa mã giảm giá');
    }
};

export const bulkDeleteVouchersController = async (req, res) => {
    try {
        const { voucherIds } = req.body || {};

        const idsCheck = validateObjectIdArray(voucherIds, 'Danh sách voucher', MAX_BULK_IDS);
        if (!idsCheck.valid || voucherIds.length === 0) {
            return res.status(400).json({
                message: idsCheck.valid ? 'Danh sách voucher không hợp lệ' : idsCheck.message,
                error: true,
                success: false,
            });
        }

        const result = await VoucherModel.deleteMany({
            _id: { $in: voucherIds },
        });

        if (result.deletedCount === 0) {
            return res.status(404).json({
                message: 'Không tìm thấy mã giảm giá để xóa',
                error: true,
                success: false,
            });
        }

        return res.status(200).json({
            message: `Đã xóa thành công ${result.deletedCount} mã giảm giá`,
            data: { deletedCount: result.deletedCount },
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(res, error, 'Đã xảy ra lỗi khi xóa mã giảm giá');
    }
};

export const getAvailableVouchersController = async (req, res) => {
    try {
        const { orderAmount, productIds = [], cartItems = [] } = req.body || {};
        const userId = req.userId;

        const parsedOrderAmount = parseStrictNumber(orderAmount, { min: 0 });
        if (parsedOrderAmount === null) {
            return res.status(400).json({
                message: 'Vui lòng cung cấp tổng giá trị đơn hàng hợp lệ (>= 0)',
                error: true,
                success: false,
            });
        }

        const prodIdsCheck = validateObjectIdArray(productIds, 'productIds', MAX_BULK_IDS);
        if (!prodIdsCheck.valid) {
            return res.status(400).json({ message: prodIdsCheck.message, error: true, success: false });
        }
        if (!Array.isArray(cartItems) || cartItems.length > MAX_BULK_IDS) {
            return res.status(400).json({
                message: `cartItems phải là mảng tối đa ${MAX_BULK_IDS} phần tử`,
                error: true,
                success: false,
            });
        }

        const currentDate = new Date();
        const allPidSet = new Set(productIds);
        for (const item of cartItems) {
            const pid = extractCartItemProductId(item);
            if (pid) allPidSet.add(pid);
        }

        const dbProds = allPidSet.size > 0
            ? await ProductModel.find({ _id: { $in: [...allPidSet] } }).select('price discount category').lean()
            : [];
        const dbProductMap = new Map(dbProds.map((p) => [p._id.toString(), p]));

        let actualTotal = parsedOrderAmount;
        if (cartItems.length > 0) {
            const calculatedTotal = cartItems.reduce(
                (total, item) => total + computeCartItemPrice(item, dbProductMap),
                0
            );
            actualTotal = Math.min(actualTotal, calculatedTotal);
        }

        const isFirstTimer = await checkFirstTimeCustomer(userId);

        const vouchers = await VoucherModel.find({
            isActive: true,
            discountType: { $in: VALID_DISCOUNT_TYPES },
            endDate: { $gte: currentDate },
            $or: [
                { usageLimit: null },
                { usageLimit: -1 },
                { $expr: { $gt: ['$usageLimit', '$usageCount'] } },
            ],
        }).sort({ startDate: 1 });

        const cartCategoryIds = new Set();
        for (const p of dbProds) {
            for (const c of (p.category || [])) {
                cartCategoryIds.add(String(c));
            }
        }
        for (const item of cartItems) {
            const cats = Array.isArray(item?.productId?.category) ? item.productId.category : [];
            for (const c of cats) {
                cartCategoryIds.add(String(c?._id || c));
            }
        }

        const applicableVouchers = vouchers.filter((voucher) => {
            if (isVoucherUsageExhausted(voucher)) return false;
            if (userId && voucher.usersUsed?.some((id) => id.toString() === userId.toString())) {
                return false;
            }
            if (voucher.isFirstTimeCustomer && (!userId || !isFirstTimer)) {
                return false;
            }
            if (actualTotal < (voucher.minOrderValue || 0)) {
                return false;
            }
            if (voucher.applyForAllProducts) return true;

            const vProducts = (voucher.products || []).map((p) => p.toString());
            const vCategories = (voucher.categories || []).map((c) => c.toString());
            if (vProducts.length === 0 && vCategories.length === 0) return false;

            const matchesProduct = [...allPidSet].some((pid) => vProducts.includes(pid));
            const matchesCategory = vCategories.some((cid) => cartCategoryIds.has(cid));
            return matchesProduct || matchesCategory;
        });

        const formattedVouchers = applicableVouchers.map((voucher) => {
            const now = new Date();
            const isUpcoming = new Date(voucher.startDate) > now;
            const isActiveNow = !isUpcoming && new Date(voucher.endDate) >= now;

            return {
                id: voucher._id,
                code: voucher.code,
                name: voucher.name,
                description: voucher.description || '',
                minOrder: voucher.minOrderValue || 0,
                discount: voucher.discountValue,
                discountType: voucher.discountType,
                startDate: voucher.startDate,
                expiryDate: new Date(voucher.endDate).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
                isFreeShipping: false,
                isFirstTimeCustomer: Boolean(voucher.isFirstTimeCustomer),
                maxDiscount: voucher.maxDiscount ?? null,
                isActive: isActiveNow,
                isUpcoming,
                availableFrom: isUpcoming
                    ? new Date(voucher.startDate).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
                    : null,
                discountText: voucher.discountType === 'percentage'
                    ? (voucher.maxDiscount !== null && voucher.maxDiscount !== undefined
                        ? `Giảm ${voucher.discountValue}% (Tối đa ${new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(voucher.maxDiscount)})`
                        : `Giảm ${voucher.discountValue}%`)
                    : `Giảm ${new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(voucher.discountValue || 0)}`,
            };
        });

        return res.json({
            message: 'Danh sách voucher khả dụng',
            data: formattedVouchers,
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(res, error, 'Lỗi khi tải danh sách voucher khả dụng');
    }
};

export const applyVoucherController = async (req, res) => {
    try {
        const { code, orderAmount, productIds = [], cartItems = [] } = req.body || {};
        const userId = req.userId;

        const cleanCode = toCleanString(code, 50);
        if (!cleanCode) {
            return res.status(400).json({
                message: 'Vui lòng nhập mã giảm giá hợp lệ',
                error: true,
                success: false,
            });
        }

        const parsedOrderAmount = parseStrictNumber(orderAmount, { min: 0 });
        if (parsedOrderAmount === null) {
            return res.status(400).json({
                message: 'Vui lòng cung cấp tổng giá trị đơn hàng hợp lệ (>= 0)',
                error: true,
                success: false,
            });
        }

        const prodIdsCheck = validateObjectIdArray(productIds, 'productIds', MAX_BULK_IDS);
        if (!prodIdsCheck.valid) {
            return res.status(400).json({
                message: prodIdsCheck.message,
                error: true,
                success: false,
            });
        }

        if (!Array.isArray(cartItems) || cartItems.length > MAX_BULK_IDS) {
            return res.status(400).json({
                message: `cartItems phải là mảng tối đa ${MAX_BULK_IDS} phần tử`,
                error: true,
                success: false,
            });
        }

        const normalizedCode = cleanCode.toUpperCase();
        const voucher = await VoucherModel.findOne({ code: normalizedCode });

        if (!voucher) {
            return res.status(404).json({
                message: 'Mã giảm giá không tồn tại',
                error: true,
                success: false,
            });
        }

        if (!voucher.isActive || !VALID_DISCOUNT_TYPES.includes(voucher.discountType)) {
            return res.status(400).json({
                message: 'Mã giảm giá đã bị vô hiệu hóa hoặc không còn hỗ trợ',
                error: true,
                success: false,
            });
        }

        if (userId && voucher.usersUsed?.some((id) => id.toString() === userId.toString())) {
            return res.status(400).json({
                message: 'Bạn đã sử dụng mã giảm giá này rồi',
                error: true,
                success: false,
            });
        }

        if (voucher.isFirstTimeCustomer) {
            const isFirstTimer = await checkFirstTimeCustomer(userId);
            if (!isFirstTimer) {
                return res.status(400).json({
                    message: 'Mã giảm giá này chỉ dành cho khách hàng mới',
                    error: true,
                    success: false,
                });
            }
        }

        const currentDate = new Date();
        if (voucher.startDate && new Date(voucher.startDate) > currentDate) {
            return res.status(400).json({
                message: 'Mã giảm giá chưa đến thời gian áp dụng',
                error: true,
                success: false,
            });
        }

        if (voucher.endDate && new Date(voucher.endDate) < currentDate) {
            return res.status(400).json({
                message: 'Mã giảm giá đã hết hạn',
                error: true,
                success: false,
            });
        }

        const minOrder = voucher.minOrderValue || 0;
        if (parsedOrderAmount < minOrder) {
            return res.status(400).json({
                message: `Đơn hàng tối thiểu ${minOrder.toLocaleString('vi-VN')}đ để áp dụng mã giảm giá này`,
                error: true,
                success: false,
            });
        }

        if (isVoucherUsageExhausted(voucher)) {
            return res.status(400).json({
                message: 'Mã giảm giá đã hết số lần sử dụng',
                error: true,
                success: false,
            });
        }

        let eligibleSubTotal = parsedOrderAmount;
        if (!voucher.applyForAllProducts) {
            const vProducts = (voucher.products || []).map((p) => p.toString());
            const vCategories = (voucher.categories || []).map((c) => c.toString());
            if (vProducts.length === 0 && vCategories.length === 0) {
                return res.status(400).json({
                    message: 'Mã giảm giá không áp dụng cho sản phẩm trong đơn hàng',
                    error: true,
                    success: false,
                });
            }

            const allPidSet = new Set(productIds);
            for (const item of cartItems) {
                const pid = extractCartItemProductId(item);
                if (pid) allPidSet.add(pid);
            }

            const dbProds = allPidSet.size > 0
                ? await ProductModel.find({ _id: { $in: [...allPidSet] } }).select('price discount category').lean()
                : [];
            const dbProductMap = new Map(dbProds.map((p) => [p._id.toString(), p]));

            const isProdEligible = (pid, itemCats = []) => {
                if (pid && vProducts.includes(pid)) return true;
                const dbProd = pid ? dbProductMap.get(pid) : null;
                const cats = dbProd?.category
                    ? dbProd.category.map((c) => String(c))
                    : itemCats.map((c) => String(c?._id || c));
                return cats.some((cid) => vCategories.includes(cid));
            };

            const hasMatch = [...allPidSet].some((pid) => isProdEligible(pid)) ||
                cartItems.some((item) => isProdEligible(extractCartItemProductId(item), item?.productId?.category || []));

            if (!hasMatch) {
                return res.status(400).json({
                    message: 'Mã giảm giá không áp dụng cho sản phẩm trong đơn hàng',
                    error: true,
                    success: false,
                });
            }

            if (cartItems.length > 0) {
                const eligibleSum = cartItems.reduce((sum, item) => {
                    const pid = extractCartItemProductId(item);
                    const cats = Array.isArray(item?.productId?.category) ? item.productId.category : [];
                    return isProdEligible(pid, cats) ? sum + computeCartItemPrice(item, dbProductMap) : sum;
                }, 0);
                eligibleSubTotal = Math.min(parsedOrderAmount, eligibleSum);
            }
        }

        const discountAmount = computeDiscountAmount(voucher, eligibleSubTotal);

        return res.json({
            message: 'Áp dụng mã giảm giá thành công',
            data: pickSafeVoucher(voucher, discountAmount),
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(res, error, 'Có lỗi xảy ra khi áp dụng mã giảm giá');
    }
};

export const bulkUpdateVouchersStatusController = async (req, res) => {
    try {
        const { voucherIds, isActive } = req.body || {};

        const idsCheck = validateObjectIdArray(voucherIds, 'Danh sách mã giảm giá', MAX_BULK_IDS);
        if (!idsCheck.valid || voucherIds.length === 0) {
            return res.status(400).json({
                message: idsCheck.valid ? 'Danh sách mã giảm giá không hợp lệ' : idsCheck.message,
                error: true,
                success: false,
            });
        }

        if (typeof isActive !== 'boolean') {
            return res.status(400).json({
                message: 'Trạng thái không hợp lệ',
                error: true,
                success: false,
            });
        }

        const result = await VoucherModel.updateMany(
            { _id: { $in: voucherIds } },
            { $set: { isActive } }
        );

        if (result.matchedCount === 0) {
            return res.status(404).json({
                message: 'Không tìm thấy mã giảm giá để cập nhật',
                error: true,
                success: false,
            });
        }

        return res.status(200).json({
            message: `Đã cập nhật trạng thái thành công cho ${result.modifiedCount} mã giảm giá`,
            data: {
                matchedCount: result.matchedCount,
                modifiedCount: result.modifiedCount,
            },
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(res, error, 'Đã xảy ra lỗi khi cập nhật trạng thái mã giảm giá');
    }
};

// Get best voucher for maximum savings
export const getBestVoucherController = async (req, res) => {
    try {
        const { orderAmount, productIds = [], cartItems = [] } = req.body || {};
        const userId = req.userId;

        const parsedOrderAmount = parseStrictNumber(orderAmount, { min: 0 });
        if (parsedOrderAmount === null) {
            return res.status(400).json({
                message: 'Vui lòng cung cấp tổng giá trị đơn hàng hợp lệ (>= 0)',
                error: true,
                success: false,
            });
        }

        const prodIdsCheck = validateObjectIdArray(productIds, 'productIds', MAX_BULK_IDS);
        if (!prodIdsCheck.valid) {
            return res.status(400).json({
                message: prodIdsCheck.message,
                error: true,
                success: false,
            });
        }

        if (!Array.isArray(cartItems) || cartItems.length > MAX_BULK_IDS) {
            return res.status(400).json({
                message: `cartItems phải là mảng tối đa ${MAX_BULK_IDS} phần tử`,
                error: true,
                success: false,
            });
        }

        const currentDate = new Date();
        const allPidSet = new Set(productIds);
        for (const item of cartItems) {
            const pid = extractCartItemProductId(item);
            if (pid) allPidSet.add(pid);
        }

        const dbProds = allPidSet.size > 0
            ? await ProductModel.find({ _id: { $in: [...allPidSet] } }).select('price discount category').lean()
            : [];
        const dbProductMap = new Map(dbProds.map((p) => [p._id.toString(), p]));

        let actualTotal = parsedOrderAmount;
        if (cartItems.length > 0) {
            const calculatedTotal = cartItems.reduce(
                (total, item) => total + computeCartItemPrice(item, dbProductMap),
                0
            );
            actualTotal = Math.min(actualTotal, calculatedTotal);
        }

        const isFirstTimer = await checkFirstTimeCustomer(userId);

        const vouchers = await VoucherModel.find({
            isActive: true,
            discountType: { $in: VALID_DISCOUNT_TYPES },
            startDate: { $lte: currentDate },
            endDate: { $gte: currentDate },
            $or: [
                { usageLimit: null },
                { usageLimit: -1 },
                { $expr: { $gt: ['$usageLimit', '$usageCount'] } },
            ],
        });

        const cartCategoryIds = new Set();
        for (const p of dbProds) {
            for (const c of (p.category || [])) {
                cartCategoryIds.add(String(c));
            }
        }
        for (const item of cartItems) {
            const cats = Array.isArray(item?.productId?.category) ? item.productId.category : [];
            for (const c of cats) {
                cartCategoryIds.add(String(c?._id || c));
            }
        }

        const vouchersWithDiscount = [];
        for (const voucher of vouchers) {
            if (isVoucherUsageExhausted(voucher)) continue;
            if (voucher.isFirstTimeCustomer && (!userId || !isFirstTimer)) continue;
            if (actualTotal < (voucher.minOrderValue || 0)) continue;
            if (userId && voucher.usersUsed?.some((id) => id.toString() === userId.toString())) continue;

            let eligibleSubTotal = actualTotal;
            if (!voucher.applyForAllProducts) {
                const vProducts = (voucher.products || []).map((p) => p.toString());
                const vCategories = (voucher.categories || []).map((c) => c.toString());
                if (vProducts.length === 0 && vCategories.length === 0) continue;

                const matchesProduct = [...allPidSet].some((pid) => vProducts.includes(pid));
                const matchesCategory = vCategories.some((cid) => cartCategoryIds.has(cid));
                if (!matchesProduct && !matchesCategory) continue;

                if (cartItems.length > 0) {
                    const eligibleSum = cartItems.reduce((sum, item) => {
                        const pid = extractCartItemProductId(item);
                        const dbProd = pid ? dbProductMap.get(pid) : null;
                        const cats = dbProd?.category
                            ? dbProd.category.map((c) => String(c))
                            : (Array.isArray(item?.productId?.category)
                                ? item.productId.category.map((c) => String(c?._id || c))
                                : []);
                        const eligible = (pid && vProducts.includes(pid)) || cats.some((cid) => vCategories.includes(cid));
                        return eligible ? sum + computeCartItemPrice(item, dbProductMap) : sum;
                    }, 0);
                    eligibleSubTotal = Math.min(actualTotal, eligibleSum);
                }
            }

            const discount = computeDiscountAmount(voucher, eligibleSubTotal);
            vouchersWithDiscount.push(pickSafeVoucher(voucher, discount));
        }

        vouchersWithDiscount.sort((a, b) => b.calculatedDiscount - a.calculatedDiscount);

        const bestVoucher = vouchersWithDiscount.length > 0 ? vouchersWithDiscount[0] : null;
        const alternatives = [];
        for (let i = 1; i < Math.min(4, vouchersWithDiscount.length); i++) {
            alternatives.push({
                voucher: vouchersWithDiscount[i],
                savings: vouchersWithDiscount[i].calculatedDiscount,
                reason: `Giảm ${vouchersWithDiscount[i].calculatedDiscount.toLocaleString('vi-VN')}đ`,
            });
        }

        return res.json({
            message: 'Tìm mã giảm giá tốt nhất thành công',
            data: {
                bestCombination: bestVoucher ? {
                    regular: bestVoucher,
                    totalSavings: bestVoucher.calculatedDiscount,
                } : null,
                alternatives,
                currentOrderTotal: actualTotal,
            },
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(res, error, 'Có lỗi xảy ra khi tìm mã giảm giá tốt nhất');
    }
};

// ==================== ANALYTICS CONTROLLERS ====================

export const getVoucherOverviewController = async (req, res) => {
    try {
        const totalVouchers = await VoucherModel.countDocuments();

        const currentDate = new Date();
        const activeVouchers = await VoucherModel.countDocuments({
            isActive: true,
            startDate: { $lte: currentDate },
            endDate: { $gte: currentDate },
        });

        // Deduplicate multi-item checkouts by paymentId (or _id if absent/empty)
        const usageStats = await OrderModel.aggregate([
            { $match: PAID_VOUCHER_ORDER_MATCH },
            {
                $group: {
                    _id: {
                        tx: CHECKOUT_TX_KEY_EXPR,
                        code: '$voucherCode',
                    },
                    checkoutSavings: { $sum: { $ifNull: ['$voucherDiscount', 0] } },
                },
            },
            {
                $group: {
                    _id: null,
                    totalUsage: { $sum: 1 },
                    totalSavings: { $sum: '$checkoutSavings' },
                },
            },
        ]);

        const totalUsage = usageStats.length > 0 ? usageStats[0].totalUsage : 0;
        const totalSavings = usageStats.length > 0 ? usageStats[0].totalSavings : 0;
        const avgDiscountPerOrder = totalUsage > 0 ? totalSavings / totalUsage : 0;

        return res.json({
            message: 'Lấy thống kê tổng quan thành công',
            data: {
                totalVouchers,
                activeVouchers,
                totalUsage,
                totalSavings: Math.round(totalSavings),
                avgDiscountPerOrder: Math.round(avgDiscountPerOrder),
            },
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(res, error, 'Có lỗi xảy ra khi lấy thống kê');
    }
};

export const getTopVouchersController = async (req, res) => {
    try {
        let limit = 5;
        if (req.query.limit !== undefined && req.query.limit !== '') {
            const parsedLimit = parseStrictInt(req.query.limit, { min: 1, max: 50 });
            if (parsedLimit === null) {
                return res.status(400).json({
                    message: 'Tham số limit phải là số nguyên từ 1 đến 50',
                    error: true,
                    success: false,
                });
            }
            limit = parsedLimit;
        }

        const topVouchers = await OrderModel.aggregate([
            { $match: PAID_VOUCHER_ORDER_MATCH },
            {
                $group: {
                    _id: {
                        code: '$voucherCode',
                        tx: CHECKOUT_TX_KEY_EXPR,
                    },
                    checkoutSavings: { $sum: { $ifNull: ['$voucherDiscount', 0] } },
                    voucherId: { $first: '$voucherId' },
                },
            },
            {
                $group: {
                    _id: '$_id.code',
                    usageCount: { $sum: 1 },
                    totalSavings: { $sum: '$checkoutSavings' },
                    voucherId: { $first: '$voucherId' },
                },
            },
            {
                $lookup: {
                    from: 'vouchers',
                    localField: 'voucherId',
                    foreignField: '_id',
                    as: 'voucherDetails',
                },
            },
            {
                $unwind: {
                    path: '$voucherDetails',
                    preserveNullAndEmptyArrays: true,
                },
            },
            {
                $project: {
                    code: '$_id',
                    name: { $ifNull: ['$voucherDetails.name', '$_id'] },
                    usageCount: 1,
                    totalSavings: { $round: ['$totalSavings', 0] },
                    discountType: { $ifNull: ['$voucherDetails.discountType', 'unknown'] },
                },
            },
            { $sort: { usageCount: -1, totalSavings: -1 } },
            { $limit: limit },
        ]);

        return res.json({
            message: 'Lấy top vouchers thành công',
            data: { vouchers: topVouchers },
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(res, error, 'Có lỗi xảy ra khi lấy top vouchers');
    }
};

export const getUsageTrendController = async (req, res) => {
    try {
        const rawPeriod = req.query.period === undefined || req.query.period === '' ? '7d' : req.query.period;
        if (typeof rawPeriod !== 'string' || !['7d', '30d', '90d'].includes(rawPeriod)) {
            return res.status(400).json({
                message: 'Tham số period không hợp lệ (chỉ hỗ trợ 7d, 30d, 90d)',
                error: true,
                success: false,
            });
        }

        const period = rawPeriod;
        const daysAgo = period === '30d' ? 30 : period === '90d' ? 90 : 7;

        const { todayStr } = getVietnamNowParts();
        const todayStartVN = new Date(`${todayStr}T00:00:00.000+07:00`);
        const startDate = new Date(todayStartVN.getTime() - daysAgo * 24 * 60 * 60 * 1000);

        const trend = await OrderModel.aggregate([
            {
                $match: {
                    ...PAID_VOUCHER_ORDER_MATCH,
                    createdAt: { $gte: startDate },
                },
            },
            {
                $group: {
                    _id: {
                        date: {
                            $dateToString: {
                                format: '%Y-%m-%d',
                                date: '$createdAt',
                                timezone: 'Asia/Ho_Chi_Minh',
                            },
                        },
                        code: '$voucherCode',
                        tx: CHECKOUT_TX_KEY_EXPR,
                    },
                    checkoutSavings: { $sum: { $ifNull: ['$voucherDiscount', 0] } },
                },
            },
            {
                $group: {
                    _id: '$_id.date',
                    usageCount: { $sum: 1 },
                    totalSavings: { $sum: '$checkoutSavings' },
                },
            },
            {
                $project: {
                    date: '$_id',
                    usageCount: 1,
                    totalSavings: { $round: ['$totalSavings', 0] },
                    _id: 0,
                },
            },
            { $sort: { date: 1 } },
        ]);

        return res.json({
            message: 'Lấy xu hướng sử dụng thành công',
            data: { trend, period, daysAgo },
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(res, error, 'Có lỗi xảy ra khi lấy xu hướng');
    }
};
