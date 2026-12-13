import mongoose from "mongoose";
import ProductModel from "../models/product.model.js";
import CategoryModel from "../models/category.model.js";
import SubCategoryModel from "../models/subCategory.model.js";
import CartProductModel from "../models/cartProduct.model.js";
import { registerProductCacheInvalidator } from "../utils/productStockUpdater.js";
import {
    isValidHttpUrl,
    isValidObjectIdStr,
    parseStrictInt,
    parseStrictNumber,
    parseStrictBoolean,
    parsePagination,
    extractBearerToken,
    verifyAccessTokenUser,
    handleControllerError,
} from "../utils/validation.js";
import { sanitizeI18nEn } from "../utils/i18nHelper.js";
import { emitProductUpdated } from "../socket/appSocket.js";

// In-memory cache for fast category/product responses
const productCache = new Map();
const PRODUCT_CACHE_TTL = 3 * 60 * 1000; // 3 minutes
const MAX_CACHE_ENTRIES = 500;
const ALLOWED_PRODUCT_STATUS = ['available', 'out_of_stock', 'seasonal'];
const ALLOWED_OPTION_TYPES = ['radio', 'checkbox'];
const POPULATE_CATEGORY = { path: 'category', match: { isDeleted: { $ne: true } } };
const POPULATE_SUBCATEGORY = { path: 'subCategory', match: { isDeleted: { $ne: true } } };

const setProductCache = (key, value) => {
    if (productCache.size >= MAX_CACHE_ENTRIES) {
        const keys = Array.from(productCache.keys()).slice(0, 250);
        keys.forEach((k) => productCache.delete(k));
    }
    productCache.set(key, value);
};

export const clearProductCache = () => {
    productCache.clear();
};

registerProductCacheInvalidator(clearProductCache);

function escapeRegex(text) {
    return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const isPlainObject = (val) =>
    Boolean(val) && typeof val === 'object' && !Array.isArray(val);

const resolveSort = (sort) => {
    switch (sort) {
        case 'price_asc':
            return { sortKey: 'price_asc', sortOptions: { price: 1 } };
        case 'price_desc':
            return { sortKey: 'price_desc', sortOptions: { price: -1 } };
        case 'name_asc':
            return { sortKey: 'name_asc', sortOptions: { name: 1 } };
        default:
            return { sortKey: 'newest', sortOptions: { createdAt: -1 } };
    }
};

const parsePriceRange = (minPrice, maxPrice) => {
    const hasMin = minPrice !== undefined && minPrice !== null && minPrice !== '';
    const hasMax = maxPrice !== undefined && maxPrice !== null && maxPrice !== '';
    let min = null;
    let max = null;
    if (hasMin) {
        min = parseStrictNumber(minPrice, { min: 0 });
        if (min === null) return { error: "Giá tối thiểu (minPrice) phải là số không âm hợp lệ" };
    }
    if (hasMax) {
        max = parseStrictNumber(maxPrice, { min: 0 });
        if (max === null) return { error: "Giá tối đa (maxPrice) phải là số không âm hợp lệ" };
    }
    if (min !== null && max !== null && min > max) {
        return { error: "Giá tối thiểu không được lớn hơn giá tối đa" };
    }
    return { min, max };
};

const validateImageArray = (raw) => {
    if (!Array.isArray(raw) || raw.length === 0) {
        return { error: "Vui lòng cung cấp ít nhất 1 hình ảnh sản phẩm hợp lệ" };
    }
    const images = [];
    for (const item of raw) {
        if (!isValidHttpUrl(item)) {
            return { error: "Mỗi hình ảnh sản phẩm phải là URL http(s) hợp lệ" };
        }
        images.push(item.trim());
    }
    return { images };
};

const validateObjectIdArray = (raw, { required = false, label = "ID" } = {}) => {
    if (!Array.isArray(raw)) {
        return { error: `Danh sách ${label} phải là mảng hợp lệ` };
    }
    if (required && raw.length === 0) {
        return { error: `Vui lòng chọn ít nhất 1 ${label}` };
    }
    const ids = [];
    for (const item of raw) {
        const val = item && typeof item === 'object' && '_id' in item ? item._id : item;
        if (!isValidObjectIdStr(val)) {
            return { error: `Mã ${label} không hợp lệ` };
        }
        ids.push(val);
    }
    return { ids: [...new Set(ids)] };
};

const validateOptionsArray = (raw) => {
    if (!Array.isArray(raw)) {
        return { error: "Danh sách tùy chọn (options) phải là mảng hợp lệ" };
    }
    const sanitized = [];
    for (const opt of raw) {
        if (!isPlainObject(opt) || typeof opt.name !== 'string' || !opt.name.trim()) {
            return { error: "Mỗi nhóm tùy chọn phải có tên hợp lệ" };
        }
        const optName = opt.name.trim();
        if (optName.length > 100) {
            return { error: "Tên nhóm tùy chọn không vượt quá 100 ký tự" };
        }
        const optType = opt.type === undefined ? 'radio' : opt.type;
        if (typeof optType !== 'string' || !ALLOWED_OPTION_TYPES.includes(optType)) {
            return { error: "Loại tùy chọn chỉ chấp nhận radio hoặc checkbox" };
        }
        const rawChoices = opt.choices === undefined ? [] : opt.choices;
        if (!Array.isArray(rawChoices)) {
            return { error: "Danh sách lựa chọn trong tùy chọn phải là mảng hợp lệ" };
        }
        const choices = [];
        for (const ch of rawChoices) {
            if (!isPlainObject(ch) || typeof ch.name !== 'string' || !ch.name.trim()) {
                return { error: "Mỗi lựa chọn trong tùy chọn phải có tên hợp lệ" };
            }
            const chName = ch.name.trim();
            if (chName.length > 100) {
                return { error: "Tên lựa chọn không vượt quá 100 ký tự" };
            }
            let priceModifier = 0;
            if (ch.priceModifier !== undefined) {
                priceModifier = parseStrictNumber(ch.priceModifier, { min: 0 });
                if (priceModifier === null) {
                    return { error: "Phụ thu tùy chọn (priceModifier) phải là số không âm hợp lệ" };
                }
            }
            let isDefault = false;
            if (ch.isDefault !== undefined) {
                isDefault = parseStrictBoolean(ch.isDefault);
                if (isDefault === null) {
                    return { error: "Giá trị isDefault của tùy chọn phải là boolean hợp lệ" };
                }
            }
            choices.push({ name: chName, priceModifier, isDefault });
        }
        sanitized.push({ name: optName, type: optType, choices });
    }
    return { options: sanitized };
};

const verifyHierarchyReferences = async (categoryIds, subCategoryIds) => {
    if (!Array.isArray(categoryIds) || categoryIds.length === 0) {
        return "Vui lòng chọn ít nhất 1 danh mục";
    }
    if (!Array.isArray(subCategoryIds) || subCategoryIds.length === 0) {
        return "Vui lòng chọn ít nhất 1 loại sản phẩm thuộc danh mục đã chọn";
    }

    const [activeCats, activeSubs] = await Promise.all([
        CategoryModel.find({
            _id: { $in: categoryIds },
            isDeleted: { $ne: true },
        }).select('_id name').lean(),
        SubCategoryModel.find({
            _id: { $in: subCategoryIds },
            isDeleted: { $ne: true },
        }).select('_id name category').lean(),
    ]);

    if (activeCats.length !== categoryIds.length) {
        return "Một hoặc nhiều danh mục không tồn tại hoặc đã bị xóa";
    }
    if (activeSubs.length !== subCategoryIds.length) {
        return "Một hoặc nhiều loại sản phẩm không tồn tại hoặc đã bị xóa";
    }

    const selectedCatSet = new Set(categoryIds.map(String));

    const unmatchedSub = activeSubs.find(
        (sub) => !(sub.category || []).some((cid) => selectedCatSet.has(String(cid)))
    );
    if (unmatchedSub) {
        return `Loại sản phẩm "${unmatchedSub.name}" không thuộc danh mục đã chọn`;
    }

    const coveredCatSet = new Set();
    for (const sub of activeSubs) {
        for (const cid of sub.category || []) {
            const idStr = String(cid);
            if (selectedCatSet.has(idStr)) coveredCatSet.add(idStr);
        }
    }
    const uncoveredCat = activeCats.find((cat) => !coveredCatSet.has(String(cat._id)));
    if (uncoveredCat) {
        return `Danh mục "${uncoveredCat.name}" chưa có loại sản phẩm nào được chọn. Sản phẩm phải thuộc ít nhất 1 loại sản phẩm trong mỗi danh mục.`;
    }

    return null;
};

const getValidActiveSubCategoryIds = async (targetCategoryIds = null) => {
    const catQuery = { isDeleted: { $ne: true } };
    if (targetCategoryIds) {
        catQuery._id = { $in: targetCategoryIds };
    }
    const activeCatIds = await CategoryModel.find(catQuery).distinct('_id');
    if (activeCatIds.length === 0) return [];

    return SubCategoryModel.find({
        isDeleted: { $ne: true },
        category: { $in: activeCatIds },
    }).distinct('_id');
};

// Vietnamese accent-insensitive expansion for unaccented base letters;
// tokens with explicit Vietnamese diacritics stay exact so "mì"/"trà"/"cá" never drift,
// while unaccented "lau" still finds "Lẩu Thái Hải Sản Thập Cẩm".
const VI_CHAR_MAP = {
    a: '[aàáảãạăằắẳẵặâầấẩẫậ]',
    e: '[eèéẻẽẹêềếểễệ]',
    i: '[iìíỉĩị]',
    o: '[oòóỏõọôồốổỗộơờớởỡợ]',
    u: '[uùúủũụưừứửữự]',
    y: '[yỳýỷỹỵ]',
    d: '[dđ]',
};

const SEARCH_WORD_START = '(?:^|[^\\p{L}\\p{N}])';
const SEARCH_WORD_END = '(?:$|[^\\p{L}\\p{N}])';

function resolveRequestLang(req) {
    const raw = req?.body?.lang || req?.headers?.['accept-language'] || 'vi';
    return String(raw).toLowerCase().startsWith('en') ? 'en' : 'vi';
}

function extractSearchTokens(rawText) {
    const normalized = String(rawText || '').trim().normalize('NFC').slice(0, 120);
    if (!normalized) return [];
    // Keep only letter/digit runs so punctuation-only inputs like "-", "---", "." yield []
    return normalized.match(/[\p{L}\p{N}]+/gu) || [];
}

function buildVietnameseTokenPattern(token) {
    if (/[^\x00-\x7F]/.test(token)) {
        return escapeRegex(token);
    }
    return Array.from(token)
        .map((ch) => VI_CHAR_MAP[ch.toLowerCase()] || escapeRegex(ch))
        .join('');
}

function buildFieldSearchFilter(field, tokens, { accentInsensitive = false, allowLastPrefix = true } = {}) {
    const clauses = tokens.map((token, idx) => {
        const core = accentInsensitive ? buildVietnameseTokenPattern(token) : escapeRegex(token);
        const isLast = idx === tokens.length - 1;
        const pattern =
            allowLastPrefix && isLast
                ? `${SEARCH_WORD_START}${core}`
                : `${SEARCH_WORD_START}${core}${SEARCH_WORD_END}`;
        return { [field]: { $regex: pattern, $options: 'i' } };
    });
    return clauses.length === 1 ? clauses[0] : { $and: clauses };
}

function buildProductSearchCondition(tokens, lang = 'vi') {
    if (!tokens.length) return null;
    const isEn = lang === 'en';
    return {
        $or: [
            buildFieldSearchFilter('name', tokens, {
                accentInsensitive: true,
                allowLastPrefix: !isEn,
            }),
            buildFieldSearchFilter('i18n.en.name', tokens, {
                accentInsensitive: false,
                allowLastPrefix: isEn,
            }),
        ],
    };
}

function buildTokenMatchers(tokens, accentInsensitive) {
    const cores = tokens.map((tok) =>
        accentInsensitive ? buildVietnameseTokenPattern(tok) : escapeRegex(tok)
    );
    const phraseCore = cores.join('[^\\p{L}\\p{N}]+');
    return {
        startsExact: new RegExp(`^[^\\p{L}\\p{N}]*${phraseCore}${SEARCH_WORD_END}`, 'iu'),
        startsPrefix: new RegExp(`^[^\\p{L}\\p{N}]*${phraseCore}`, 'iu'),
        containsExact: new RegExp(`${SEARCH_WORD_START}${phraseCore}${SEARCH_WORD_END}`, 'iu'),
        wholeTokens: cores.map((c) => new RegExp(`${SEARCH_WORD_START}${c}${SEARCH_WORD_END}`, 'iu')),
        prefixTokens: cores.map((c) => new RegExp(`${SEARCH_WORD_START}${c}`, 'iu')),
    };
}

function scoreNameMatch(text, matchers) {
    if (!text) return 0;
    if (matchers.startsExact.test(text)) return 100;
    if (matchers.containsExact.test(text)) return 80;
    if (matchers.wholeTokens.every((rx) => rx.test(text))) return 60;
    if (matchers.startsPrefix.test(text)) return 40;
    if (matchers.prefixTokens.every((rx) => rx.test(text))) return 20;
    return 0;
}

export const addProductController = async (req, res) => {
    try {
        const {
            name, image, category, subCategory, unit, stock,
            price, discount, description, more_details, options,
            publish, status, preparationTime, isFeatured, i18n
        } = req.body || {};

        if (typeof name !== 'string' || !name.trim() || name.trim().length > 200) {
            return res.status(400).json({
                message: "Tên sản phẩm phải là chuỗi từ 1 đến 200 ký tự",
                error: true,
                success: false
            });
        }
        const trimmedName = name.trim();

        if (typeof unit !== 'string' || !unit.trim() || unit.trim().length > 100) {
            return res.status(400).json({
                message: "Đơn vị tính phải là chuỗi từ 1 đến 100 ký tự",
                error: true,
                success: false
            });
        }

        const parsedImages = validateImageArray(image);
        if (parsedImages.error) {
            return res.status(400).json({ message: parsedImages.error, error: true, success: false });
        }

        const parsedCategories = validateObjectIdArray(category, { required: true, label: "danh mục" });
        if (parsedCategories.error) {
            return res.status(400).json({ message: parsedCategories.error, error: true, success: false });
        }

        const parsedSubCats = validateObjectIdArray(subCategory, { required: true, label: "loại sản phẩm" });
        if (parsedSubCats.error) {
            return res.status(400).json({ message: parsedSubCats.error, error: true, success: false });
        }
        const subCategoryIds = parsedSubCats.ids;

        const parsedPrice = parseStrictNumber(price, { min: 0 });
        if (parsedPrice === null) {
            return res.status(400).json({
                message: "Giá tiền phải là số hợp lệ và không âm",
                error: true,
                success: false
            });
        }

        const parsedStock = parseStrictInt(stock, { min: 0, max: 1_000_000_000 });
        if (parsedStock === null) {
            return res.status(400).json({
                message: "Số lượng tồn kho phải là số nguyên không âm",
                error: true,
                success: false
            });
        }

        let parsedDiscount = 0;
        if (discount !== undefined && discount !== null && discount !== '') {
            parsedDiscount = parseStrictNumber(discount, { min: 0, max: 100 });
            if (parsedDiscount === null) {
                return res.status(400).json({
                    message: "Phần trăm giảm giá phải từ 0 đến 100%",
                    error: true,
                    success: false
                });
            }
        }

        let parsedPrepTime;
        if (preparationTime !== undefined && preparationTime !== null && preparationTime !== '') {
            parsedPrepTime = parseStrictNumber(preparationTime, { min: 0 });
            if (parsedPrepTime === null) {
                return res.status(400).json({
                    message: "Thời gian chuẩn bị phải là số không âm hợp lệ",
                    error: true,
                    success: false
                });
            }
        }

        if (status !== undefined) {
            if (typeof status !== 'string' || !ALLOWED_PRODUCT_STATUS.includes(status)) {
                return res.status(400).json({
                    message: "Trạng thái sản phẩm không hợp lệ (available, out_of_stock, seasonal)",
                    error: true,
                    success: false
                });
            }
        }

        let parsedPublish = true;
        if (publish !== undefined) {
            parsedPublish = parseStrictBoolean(publish);
            if (parsedPublish === null) {
                return res.status(400).json({
                    message: "Trường publish phải là giá trị boolean hợp lệ",
                    error: true,
                    success: false
                });
            }
        }

        let parsedIsFeatured = false;
        if (isFeatured !== undefined) {
            parsedIsFeatured = parseStrictBoolean(isFeatured);
            if (parsedIsFeatured === null) {
                return res.status(400).json({
                    message: "Trường isFeatured phải là giá trị boolean hợp lệ",
                    error: true,
                    success: false
                });
            }
        }

        if (description !== undefined && description !== null && typeof description !== 'string') {
            return res.status(400).json({ message: "Mô tả phải là chuỗi ký tự", error: true, success: false });
        }

        if (more_details !== undefined && more_details !== null && !isPlainObject(more_details)) {
            return res.status(400).json({ message: "Thông tin chi tiết (more_details) phải là object", error: true, success: false });
        }

        let parsedOptions;
        if (options !== undefined) {
            const optRes = validateOptionsArray(options);
            if (optRes.error) {
                return res.status(400).json({ message: optRes.error, error: true, success: false });
            }
            parsedOptions = optRes.options;
        }

        const refErr = await verifyHierarchyReferences(parsedCategories.ids, subCategoryIds);
        if (refErr) {
            return res.status(400).json({ message: refErr, error: true, success: false });
        }

        const existingProduct = await ProductModel.findOne({
            name: { $regex: new RegExp(`^${escapeRegex(trimmedName)}$`, 'i') },
            isDeleted: { $ne: true }
        });
        if (existingProduct) {
            return res.status(409).json({
                message: "Tên sản phẩm đã tồn tại",
                error: true,
                success: false
            });
        }

        const safeI18n = sanitizeI18nEn(i18n, ['name', 'description', 'unit']);
        const addProduct = new ProductModel({
            name: trimmedName,
            image: parsedImages.images,
            category: parsedCategories.ids,
            subCategory: subCategoryIds,
            unit: unit.trim(),
            stock: parsedStock,
            price: parsedPrice,
            discount: parsedDiscount,
            description: description ? description.trim() : '',
            more_details: more_details || {},
            ...(parsedOptions !== undefined && { options: parsedOptions }),
            publish: parsedPublish,
            ...(status !== undefined && { status }),
            ...(parsedPrepTime !== undefined && { preparationTime: parsedPrepTime }),
            isFeatured: parsedIsFeatured,
            ...(safeI18n ? { i18n: safeI18n } : {}),
        });

        const saveProduct = await addProduct.save();
        clearProductCache();

        return res.status(201).json({
            message: "Thêm sản phẩm thành công",
            data: saveProduct,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Không thể tạo sản phẩm");
    }
};

export const getProductController = async (req, res) => {
    try {
        const { page, limit, search, minPrice, maxPrice, sort, category, publish } = req.body || {};

        const pg = parsePagination(page, limit, { defaultLimit: 10, maxLimit: 100 });
        if (pg.error) {
            return res.status(400).json({ message: pg.error, error: true, success: false });
        }

        let trimmedSearch = '';
        if (search !== undefined && search !== null) {
            if (typeof search !== 'string') {
                return res.status(400).json({ message: "Từ khóa tìm kiếm phải là chuỗi ký tự", error: true, success: false });
            }
            trimmedSearch = search.trim();
            if (trimmedSearch.length > 120) {
                return res.status(400).json({ message: "Từ khóa tìm kiếm không vượt quá 120 ký tự", error: true, success: false });
            }
        }

        const priceRange = parsePriceRange(minPrice, maxPrice);
        if (priceRange.error) {
            return res.status(400).json({ message: priceRange.error, error: true, success: false });
        }

        let normalizedCategory = null;
        if (category !== undefined && category !== null && category !== '' && category !== 'all') {
            if (!isValidObjectIdStr(category)) {
                return res.status(400).json({ message: "Mã danh mục không hợp lệ", error: true, success: false });
            }
            normalizedCategory = category;
        }

        const token = extractBearerToken(req.headers?.authorization) || req.cookies?.accessToken;
        const caller = token ? await verifyAccessTokenUser(token) : null;
        const isManager = caller?.role === 'MANAGER';

        let publishFilter = isManager ? null : true;
        if (isManager && publish !== undefined && publish !== null && publish !== '') {
            const parsedPub = parseStrictBoolean(publish);
            if (parsedPub === null) {
                return res.status(400).json({ message: "Tham số publish phải là boolean hợp lệ", error: true, success: false });
            }
            publishFilter = parsedPub;
        }

        const searchLang = resolveRequestLang(req);
        const searchTokens = trimmedSearch ? extractSearchTokens(trimmedSearch) : [];

        const { sortKey, sortOptions } = resolveSort(sort);
        const cacheKey = `list_${JSON.stringify({
            isManager,
            publishFilter,
            page: pg.page,
            limit: pg.limit,
            search: trimmedSearch,
            lang: searchLang,
            min: priceRange.min,
            max: priceRange.max,
            sort: sortKey,
            category: normalizedCategory,
        })}`;
        const cached = productCache.get(cacheKey);
        if (cached && Date.now() - cached.timestamp < PRODUCT_CACHE_TTL) {
            return res.json(cached.payload);
        }

        if (trimmedSearch && searchTokens.length === 0) {
            const emptyPayload = {
                message: 'Dữ liệu sản phẩm',
                data: [],
                totalCount: 0,
                totalNoPage: 0,
                error: false,
                success: true
            };
            setProductCache(cacheKey, { timestamp: Date.now(), payload: emptyPayload });
            return res.json(emptyPayload);
        }

        const query = { isDeleted: { $ne: true } };
        if (publishFilter !== null) {
            query.publish = publishFilter;
        }

        if (searchTokens.length > 0) {
            const searchCondition = buildProductSearchCondition(searchTokens, searchLang);
            if (searchCondition) {
                Object.assign(query, searchCondition);
            }
        }

        if (priceRange.min !== null || priceRange.max !== null) {
            query.price = {};
            if (priceRange.min !== null) query.price.$gte = priceRange.min;
            if (priceRange.max !== null) query.price.$lte = priceRange.max;
        }

        if (normalizedCategory) {
            query.category = new mongoose.Types.ObjectId(normalizedCategory);
        }

        // Managers still see legacy uncategorized products so they can assign a subcategory or delete them
        if (!isManager) {
            const validSubIds = await getValidActiveSubCategoryIds(
                normalizedCategory ? [normalizedCategory] : null
            );
            if (validSubIds.length === 0) {
                const emptyPayload = {
                    message: 'Dữ liệu sản phẩm',
                    data: [],
                    totalCount: 0,
                    totalNoPage: 0,
                    error: false,
                    success: true
                };
                setProductCache(cacheKey, { timestamp: Date.now(), payload: emptyPayload });
                return res.json(emptyPayload);
            }
            query.subCategory = { $in: validSubIds };
        }

        const [data, totalCount] = await Promise.all([
            ProductModel.find(query)
                .populate(POPULATE_CATEGORY)
                .populate(POPULATE_SUBCATEGORY)
                .sort(sortOptions)
                .skip(pg.skip)
                .limit(pg.limit)
                .lean(),
            ProductModel.countDocuments(query)
        ]);

        const payload = {
            message: 'Dữ liệu sản phẩm',
            data,
            totalCount,
            totalNoPage: Math.ceil(totalCount / pg.limit),
            error: false,
            success: true
        };

        setProductCache(cacheKey, { timestamp: Date.now(), payload });
        return res.json(payload);
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi lấy danh sách sản phẩm");
    }
};

export const getProductByCategory = async (request, response) => {
    try {
        let { id, page, limit, sort = 'newest', minPrice, maxPrice } = request.body || {};

        const pg = parsePagination(page, limit, { defaultLimit: 100, maxLimit: 100 });
        if (pg.error) {
            return response.status(400).json({ message: pg.error, error: true, success: false });
        }

        const priceRange = parsePriceRange(minPrice, maxPrice);
        if (priceRange.error) {
            return response.status(400).json({ message: priceRange.error, error: true, success: false });
        }

        if (id === undefined || id === null || id === '' || (Array.isArray(id) && id.length === 0)) {
            return response.json({
                message: "Danh sách sản phẩm theo danh mục",
                data: [],
                totalCount: 0,
                page: pg.page,
                limit: pg.limit,
                error: false,
                success: true
            });
        }

        const rawIds = Array.isArray(id) ? id : [id];
        const parsedIds = validateObjectIdArray(rawIds, { required: true, label: "danh mục" });
        if (parsedIds.error) {
            return response.status(400).json({ message: parsedIds.error, error: true, success: false });
        }

        const sortedIds = [...parsedIds.ids].sort();
        const { sortKey, sortOptions } = resolveSort(sort);
        const cacheKey = `cat_${JSON.stringify({
            ids: sortedIds,
            page: pg.page,
            limit: pg.limit,
            sort: sortKey,
            min: priceRange.min,
            max: priceRange.max,
        })}`;
        const cached = productCache.get(cacheKey);
        if (cached && Date.now() - cached.timestamp < PRODUCT_CACHE_TTL) {
            return response.json(cached.payload);
        }

        const validSubIds = await getValidActiveSubCategoryIds(sortedIds);
        if (validSubIds.length === 0) {
            const emptyPayload = {
                message: "Category Product List",
                data: [],
                totalCount: 0,
                page: pg.page,
                limit: pg.limit,
                error: false,
                success: true
            };
            setProductCache(cacheKey, { timestamp: Date.now(), payload: emptyPayload });
            return response.json(emptyPayload);
        }

        const query = {
            category: { $in: sortedIds },
            subCategory: { $in: validSubIds },
            publish: true,
            isDeleted: { $ne: true }
        };

        if (priceRange.min !== null || priceRange.max !== null) {
            query.price = {};
            if (priceRange.min !== null) query.price.$gte = priceRange.min;
            if (priceRange.max !== null) query.price.$lte = priceRange.max;
        }

        const [product, totalCount] = await Promise.all([
            ProductModel.find(query)
                .populate(POPULATE_CATEGORY)
                .populate(POPULATE_SUBCATEGORY)
                .sort(sortOptions)
                .skip(pg.skip)
                .limit(pg.limit)
                .lean(),
            ProductModel.countDocuments(query)
        ]);

        const payload = {
            message: "Category Product List",
            data: product,
            totalCount,
            page: pg.page,
            limit: pg.limit,
            error: false,
            success: true
        };

        setProductCache(cacheKey, { timestamp: Date.now(), payload });
        return response.json(payload);
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi lấy sản phẩm theo danh mục");
    }
};

export const getProductByCategoryAndSubCategory = async (request, response) => {
    try {
        const { categoryId, subCategoryId, page, limit, sort, minPrice, maxPrice } = request.body || {};

        if (!categoryId || !subCategoryId) {
            return response.status(400).json({
                message: "Vui lòng cung cấp categoryId và subCategoryId",
                error: true,
                success: false
            });
        }

        const pg = parsePagination(page, limit, { defaultLimit: 12, maxLimit: 100 });
        if (pg.error) {
            return response.status(400).json({ message: pg.error, error: true, success: false });
        }

        const priceRange = parsePriceRange(minPrice, maxPrice);
        if (priceRange.error) {
            return response.status(400).json({ message: priceRange.error, error: true, success: false });
        }

        const parsedCats = validateObjectIdArray(Array.isArray(categoryId) ? categoryId : [categoryId], {
            required: true,
            label: "danh mục",
        });
        if (parsedCats.error) {
            return response.status(400).json({ message: parsedCats.error, error: true, success: false });
        }

        const parsedSubCats = validateObjectIdArray(Array.isArray(subCategoryId) ? subCategoryId : [subCategoryId], {
            required: true,
            label: "loại sản phẩm",
        });
        if (parsedSubCats.error) {
            return response.status(400).json({ message: parsedSubCats.error, error: true, success: false });
        }

        const sortedCats = [...parsedCats.ids].sort();
        const sortedSubCats = [...parsedSubCats.ids].sort();
        const { sortKey, sortOptions } = resolveSort(sort);
        const cacheKey = `subcat_${JSON.stringify({
            catIds: sortedCats,
            subCatIds: sortedSubCats,
            page: pg.page,
            limit: pg.limit,
            sort: sortKey,
            min: priceRange.min,
            max: priceRange.max,
        })}`;
        const cached = productCache.get(cacheKey);
        if (cached && Date.now() - cached.timestamp < PRODUCT_CACHE_TTL) {
            return response.json(cached.payload);
        }

        const validSubIdSet = new Set(
            (await getValidActiveSubCategoryIds(sortedCats)).map(String)
        );
        const allowedSubCats = sortedSubCats.filter((sid) => validSubIdSet.has(String(sid)));
        if (allowedSubCats.length === 0) {
            const emptyPayload = {
                message: "Danh sách sản phẩm",
                data: [],
                totalCount: 0,
                page: pg.page,
                limit: pg.limit,
                success: true,
                error: false
            };
            setProductCache(cacheKey, { timestamp: Date.now(), payload: emptyPayload });
            return response.json(emptyPayload);
        }

        const query = {
            category: { $in: sortedCats },
            subCategory: { $in: allowedSubCats },
            publish: true,
            isDeleted: { $ne: true }
        };

        if (priceRange.min !== null || priceRange.max !== null) {
            query.price = {};
            if (priceRange.min !== null) query.price.$gte = priceRange.min;
            if (priceRange.max !== null) query.price.$lte = priceRange.max;
        }

        const [data, dataCount] = await Promise.all([
            ProductModel.find(query)
                .populate(POPULATE_CATEGORY)
                .populate(POPULATE_SUBCATEGORY)
                .sort(sortOptions)
                .skip(pg.skip)
                .limit(pg.limit)
                .lean(),
            ProductModel.countDocuments(query)
        ]);

        const payload = {
            message: "Danh sách sản phẩm",
            data,
            totalCount: dataCount,
            page: pg.page,
            limit: pg.limit,
            success: true,
            error: false
        };

        setProductCache(cacheKey, { timestamp: Date.now(), payload });
        return response.json(payload);
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi lấy sản phẩm theo loại sản phẩm");
    }
};

export const getProductDetails = async (request, response) => {
    try {
        const { productId } = request.body || {};

        if (!isValidObjectIdStr(productId)) {
            return response.status(400).json({
                message: "Mã sản phẩm không hợp lệ",
                error: true,
                success: false
            });
        }

        const product = await ProductModel.findOne({
            _id: productId,
            isDeleted: { $ne: true },
            publish: true
        })
            .populate(POPULATE_CATEGORY)
            .populate(POPULATE_SUBCATEGORY);

        const activeCatIdSet = new Set(
            (product?.category || []).filter(Boolean).map((c) => String(c._id))
        );
        const hasValidSubCategory = (product?.subCategory || [])
            .filter(Boolean)
            .some((sub) => (sub.category || []).some((cid) => activeCatIdSet.has(String(cid))));

        if (!product || !hasValidSubCategory) {
            return response.status(404).json({
                message: "Sản phẩm không tồn tại hoặc đã ngừng kinh doanh",
                error: true,
                success: false
            });
        }

        return response.json({
            message: "Chi tiết sản phẩm",
            data: product,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi lấy chi tiết sản phẩm");
    }
};

// Update Product (strict field allowlist)
export const updateProductDetails = async (request, response) => {
    try {
        const body = request.body || {};
        const { _id } = body;
        const has = (k) => Object.prototype.hasOwnProperty.call(body, k) && body[k] !== undefined;

        if (!isValidObjectIdStr(_id)) {
            return response.status(400).json({
                message: "Vui lòng cung cấp mã sản phẩm (_id) hợp lệ",
                error: true,
                success: false
            });
        }

        const updatePayload = {};
        let categoryIdsToVerify = null;
        let subCategoryIdsToVerify = null;

        if (has('name')) {
            if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 200) {
                return response.status(400).json({
                    message: "Tên sản phẩm phải là chuỗi từ 1 đến 200 ký tự",
                    error: true,
                    success: false
                });
            }
            const trimmedName = body.name.trim();
            const duplicate = await ProductModel.findOne({
                _id: { $ne: _id },
                name: { $regex: new RegExp(`^${escapeRegex(trimmedName)}$`, 'i') },
                isDeleted: { $ne: true }
            });
            if (duplicate) {
                return response.status(409).json({
                    message: "Tên sản phẩm đã tồn tại",
                    error: true,
                    success: false
                });
            }
            updatePayload.name = trimmedName;
        }

        if (has('image')) {
            const parsedImages = validateImageArray(body.image);
            if (parsedImages.error) {
                return response.status(400).json({ message: parsedImages.error, error: true, success: false });
            }
            updatePayload.image = parsedImages.images;
        }

        if (has('category')) {
            const parsedCats = validateObjectIdArray(body.category, { required: true, label: "danh mục" });
            if (parsedCats.error) {
                return response.status(400).json({ message: parsedCats.error, error: true, success: false });
            }
            categoryIdsToVerify = parsedCats.ids;
            updatePayload.category = parsedCats.ids;
        }

        if (has('subCategory')) {
            const parsedSubCats = validateObjectIdArray(body.subCategory, { required: true, label: "loại sản phẩm" });
            if (parsedSubCats.error) {
                return response.status(400).json({ message: parsedSubCats.error, error: true, success: false });
            }
            subCategoryIdsToVerify = parsedSubCats.ids;
            updatePayload.subCategory = parsedSubCats.ids;
        }

        if (has('unit')) {
            if (typeof body.unit !== 'string' || !body.unit.trim() || body.unit.trim().length > 100) {
                return response.status(400).json({
                    message: "Đơn vị tính phải là chuỗi từ 1 đến 100 ký tự",
                    error: true,
                    success: false
                });
            }
            updatePayload.unit = body.unit.trim();
        }

        if (has('stock')) {
            const parsedStock = parseStrictInt(body.stock, { min: 0, max: 1_000_000_000 });
            if (parsedStock === null) {
                return response.status(400).json({
                    message: "Số lượng tồn kho phải là số nguyên không âm",
                    error: true,
                    success: false
                });
            }
            updatePayload.stock = parsedStock;
        }

        if (has('price')) {
            const parsedPrice = parseStrictNumber(body.price, { min: 0 });
            if (parsedPrice === null) {
                return response.status(400).json({
                    message: "Giá tiền phải là số không âm hợp lệ",
                    error: true,
                    success: false
                });
            }
            updatePayload.price = parsedPrice;
        }

        if (has('discount')) {
            const parsedDiscount = parseStrictNumber(body.discount, { min: 0, max: 100 });
            if (parsedDiscount === null) {
                return response.status(400).json({
                    message: "Phần trăm giảm giá phải từ 0 đến 100%",
                    error: true,
                    success: false
                });
            }
            updatePayload.discount = parsedDiscount;
        }

        if (has('description')) {
            if (typeof body.description !== 'string') {
                return response.status(400).json({
                    message: "Mô tả phải là chuỗi ký tự",
                    error: true,
                    success: false
                });
            }
            updatePayload.description = body.description.trim();
        }

        if (has('more_details')) {
            if (!isPlainObject(body.more_details)) {
                return response.status(400).json({
                    message: "Thông tin chi tiết (more_details) phải là object",
                    error: true,
                    success: false
                });
            }
            updatePayload.more_details = body.more_details;
        }

        if (has('options')) {
            const optRes = validateOptionsArray(body.options);
            if (optRes.error) {
                return response.status(400).json({ message: optRes.error, error: true, success: false });
            }
            updatePayload.options = optRes.options;
        }

        if (has('publish')) {
            const parsedPublish = parseStrictBoolean(body.publish);
            if (parsedPublish === null) {
                return response.status(400).json({
                    message: "Trường publish phải là giá trị boolean hợp lệ",
                    error: true,
                    success: false
                });
            }
            updatePayload.publish = parsedPublish;
        }

        if (has('status')) {
            if (typeof body.status !== 'string' || !ALLOWED_PRODUCT_STATUS.includes(body.status)) {
                return response.status(400).json({
                    message: "Trạng thái sản phẩm không hợp lệ (available, out_of_stock, seasonal)",
                    error: true,
                    success: false
                });
            }
            updatePayload.status = body.status;
        }

        if (has('preparationTime')) {
            const parsedPrep = parseStrictNumber(body.preparationTime, { min: 0 });
            if (parsedPrep === null) {
                return response.status(400).json({
                    message: "Thời gian chuẩn bị phải là số không âm hợp lệ",
                    error: true,
                    success: false
                });
            }
            updatePayload.preparationTime = parsedPrep;
        }

        if (has('isFeatured')) {
            const parsedFeatured = parseStrictBoolean(body.isFeatured);
            if (parsedFeatured === null) {
                return response.status(400).json({
                    message: "Trường isFeatured phải là giá trị boolean hợp lệ",
                    error: true,
                    success: false
                });
            }
            updatePayload.isFeatured = parsedFeatured;
        }

        if (Object.keys(updatePayload).length === 0) {
            return response.status(400).json({
                message: "Không có trường dữ liệu hợp lệ để cập nhật",
                error: true,
                success: false
            });
        }

        if (has('i18n')) {
            const safeI18n = sanitizeI18nEn(body.i18n, ['name', 'description', 'unit']);
            if (safeI18n) {
                if (safeI18n.en.name !== undefined) updatePayload['i18n.en.name'] = safeI18n.en.name;
                if (safeI18n.en.description !== undefined) updatePayload['i18n.en.description'] = safeI18n.en.description;
                if (safeI18n.en.unit !== undefined) updatePayload['i18n.en.unit'] = safeI18n.en.unit;
            }
        }

        if (categoryIdsToVerify || subCategoryIdsToVerify || updatePayload.publish === true) {
            let effectiveCatIds = categoryIdsToVerify;
            let effectiveSubIds = subCategoryIdsToVerify;
            if (!effectiveCatIds || !effectiveSubIds) {
                const existing = await ProductModel.findOne({ _id, isDeleted: { $ne: true } })
                    .select('category subCategory')
                    .lean();
                if (!existing) {
                    return response.status(404).json({
                        message: "Sản phẩm không tồn tại hoặc đã bị xóa",
                        error: true,
                        success: false
                    });
                }
                if (!effectiveCatIds) effectiveCatIds = (existing.category || []).map(String);
                if (!effectiveSubIds) effectiveSubIds = (existing.subCategory || []).map(String);
            }
            const refErr = await verifyHierarchyReferences(effectiveCatIds, effectiveSubIds);
            if (refErr) {
                return response.status(400).json({ message: refErr, error: true, success: false });
            }
        }

        const updateProduct = await ProductModel.updateOne(
            { _id, isDeleted: { $ne: true } },
            { $set: updatePayload },
            { runValidators: true }
        );

        if (updateProduct.matchedCount === 0) {
            return response.status(404).json({
                message: "Sản phẩm không tồn tại hoặc đã bị xóa",
                error: true,
                success: false
            });
        }

        clearProductCache();
        emitProductUpdated({ _id, ...updatePayload });

        return response.json({
            message: "Cập nhật sản phẩm thành công",
            data: updateProduct,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi cập nhật sản phẩm");
    }
};

// Delete Product (atomic soft delete)
export const deleteProductDetails = async (request, response) => {
    try {
        const { _id } = request.body || {};

        if (!isValidObjectIdStr(_id)) {
            return response.status(400).json({
                message: "Vui lòng cung cấp mã _id hợp lệ",
                error: true,
                success: false
            });
        }

        const deleteProduct = await ProductModel.findOneAndUpdate(
            { _id, isDeleted: { $ne: true } },
            { $set: { isDeleted: true, deletedAt: new Date() } },
            { new: true }
        );

        if (!deleteProduct) {
            return response.status(404).json({
                message: "Sản phẩm không tồn tại hoặc đã bị xóa",
                error: true,
                success: false
            });
        }

        clearProductCache();
        emitProductUpdated(deleteProduct);

        return response.json({
            message: "Xóa sản phẩm thành công",
            error: false,
            success: true,
            data: deleteProduct
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi xóa sản phẩm");
    }
};

// Get deleted products
export const getDeletedProductsController = async (req, res) => {
    try {
        const data = await ProductModel.find({ isDeleted: true })
            .sort({ deletedAt: -1 })
            .populate(POPULATE_CATEGORY)
            .populate(POPULATE_SUBCATEGORY)
            .lean();

        return res.json({
            message: 'Sản phẩm đã xóa',
            data,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi lấy sản phẩm đã xóa");
    }
};

// Restore deleted product
export const restoreProductController = async (req, res) => {
    try {
        const { _id } = req.body || {};

        if (!isValidObjectIdStr(_id)) {
            return res.status(400).json({
                message: 'ID sản phẩm không hợp lệ',
                error: true,
                success: false
            });
        }

        const product = await ProductModel.findById(_id);
        if (!product) {
            return res.status(404).json({
                message: 'Không tìm thấy sản phẩm',
                error: true,
                success: false
            });
        }

        if (!product.isDeleted) {
            return res.status(400).json({
                message: 'Sản phẩm chưa bị xóa',
                error: true,
                success: false
            });
        }

        const duplicateActive = await ProductModel.findOne({
            _id: { $ne: _id },
            name: { $regex: new RegExp(`^${escapeRegex(product.name.trim())}$`, 'i') },
            isDeleted: { $ne: true }
        });
        if (duplicateActive) {
            return res.status(409).json({
                message: `Sản phẩm "${product.name}" đang tồn tại và hoạt động, không thể khôi phục trùng tên`,
                error: true,
                success: false
            });
        }

        product.isDeleted = false;
        product.deletedAt = null;
        await product.save();
        clearProductCache();
        emitProductUpdated(product);

        const populated = await ProductModel.findById(product._id)
            .populate(POPULATE_CATEGORY)
            .populate(POPULATE_SUBCATEGORY);

        return res.json({
            message: 'Khôi phục sản phẩm thành công',
            data: populated || product,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi khôi phục sản phẩm");
    }
};

// Hard delete product (permanently delete)
export const hardDeleteProductController = async (req, res) => {
    try {
        const { _id } = req.body || {};

        if (!isValidObjectIdStr(_id)) {
            return res.status(400).json({
                message: 'ID sản phẩm không hợp lệ',
                error: true,
                success: false
            });
        }

        const product = await ProductModel.findById(_id);
        if (!product) {
            return res.status(404).json({
                message: 'Không tìm thấy sản phẩm',
                error: true,
                success: false
            });
        }

        if (product.isDeleted !== true) {
            return res.status(400).json({
                message: 'Vui lòng xóa mềm sản phẩm trước khi xóa vĩnh viễn',
                error: true,
                success: false
            });
        }

        const deleted = await ProductModel.findOneAndDelete({ _id, isDeleted: true });
        if (!deleted) {
            return res.status(404).json({
                message: 'Không tìm thấy sản phẩm',
                error: true,
                success: false
            });
        }

        await CartProductModel.deleteMany({ productId: _id });
        clearProductCache();

        return res.json({
            message: 'Xóa vĩnh viễn sản phẩm thành công',
            data: deleted,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi xóa vĩnh viễn sản phẩm");
    }
};

// Search Product
export const searchProduct = async (request, response) => {
    try {
        const { search, page, limit, minPrice, maxPrice, sort = 'newest', category, subCategory } = request.body || {};

        const pg = parsePagination(page, limit, { defaultLimit: 12, maxLimit: 100 });
        if (pg.error) {
            return response.status(400).json({ message: pg.error, error: true, success: false });
        }

        if (typeof search !== 'string' || !search.trim()) {
            return response.status(400).json({
                message: 'Vui lòng nhập từ khóa tìm kiếm hợp lệ',
                error: true,
                success: false,
            });
        }

        const trimmedSearch = search.trim();
        if (trimmedSearch.length > 120) {
            return response.status(400).json({
                message: 'Từ khóa tìm kiếm không vượt quá 120 ký tự',
                error: true,
                success: false,
            });
        }

        const priceRange = parsePriceRange(minPrice, maxPrice);
        if (priceRange.error) {
            return response.status(400).json({ message: priceRange.error, error: true, success: false });
        }

        let normalizedCategory = null;
        if (category !== undefined && category !== null && category !== '' && category !== 'all') {
            if (!isValidObjectIdStr(category)) {
                return response.status(400).json({ message: 'Mã danh mục không hợp lệ', error: true, success: false });
            }
            normalizedCategory = category;
        }

        let normalizedSubCategory = null;
        if (subCategory !== undefined && subCategory !== null && subCategory !== '' && subCategory !== 'all') {
            if (!isValidObjectIdStr(subCategory)) {
                return response.status(400).json({ message: 'Mã loại sản phẩm không hợp lệ', error: true, success: false });
            }
            normalizedSubCategory = subCategory;
        }

        const searchLang = resolveRequestLang(request);
        const searchTokens = extractSearchTokens(trimmedSearch);
        if (searchTokens.length === 0) {
            return response.json({
                message: 'Kết quả tìm kiếm',
                data: [],
                totalCount: 0,
                totalNoPage: 0,
                currentPage: pg.page,
                success: true,
                error: false,
            });
        }

        let validSubIds = await getValidActiveSubCategoryIds(
            normalizedCategory ? [normalizedCategory] : null
        );
        if (normalizedSubCategory) {
            validSubIds = validSubIds.filter((id) => String(id) === String(normalizedSubCategory));
        }
        if (validSubIds.length === 0) {
            return response.json({
                message: 'Kết quả tìm kiếm',
                data: [],
                totalCount: 0,
                totalNoPage: 0,
                currentPage: pg.page,
                success: true,
                error: false,
            });
        }

        const searchCondition = buildProductSearchCondition(searchTokens, searchLang);
        const query = {
            publish: true,
            isDeleted: { $ne: true },
            subCategory: { $in: validSubIds },
            ...searchCondition,
        };

        if (priceRange.min !== null || priceRange.max !== null) {
            query.price = {};
            if (priceRange.min !== null) query.price.$gte = priceRange.min;
            if (priceRange.max !== null) query.price.$lte = priceRange.max;
        }

        if (normalizedCategory) {
            query.category = new mongoose.Types.ObjectId(normalizedCategory);
        }

        const { sortKey, sortOptions } = resolveSort(sort);
        let products;
        let total;

        if (sortKey === 'newest') {
            // shortcut: in-memory relevance sort over matched dishes; move to Atlas Search if menu grows past ~1k matches
            const allMatched = await ProductModel.find(query)
                .sort(sortOptions)
                .populate(POPULATE_CATEGORY)
                .populate(POPULATE_SUBCATEGORY)
                .lean();
            const viMatchers = buildTokenMatchers(searchTokens, true);
            const enMatchers = buildTokenMatchers(searchTokens, false);
            const isEn = searchLang === 'en';
            const primaryMatchers = isEn ? enMatchers : viMatchers;
            const secondaryMatchers = isEn ? viMatchers : enMatchers;
            const scoreDoc = (doc) => {
                const primaryName = isEn ? doc.i18n?.en?.name || '' : doc.name || '';
                const secondaryName = isEn ? doc.name || '' : doc.i18n?.en?.name || '';
                const primaryScore = scoreNameMatch(primaryName, primaryMatchers);
                if (primaryScore > 0) return primaryScore + 10;
                return scoreNameMatch(secondaryName, secondaryMatchers);
            };
            allMatched.sort((a, b) => {
                const diff = scoreDoc(b) - scoreDoc(a);
                if (diff !== 0) return diff;
                return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
            });
            total = allMatched.length;
            products = allMatched.slice(pg.skip, pg.skip + pg.limit);
        } else {
            [products, total] = await Promise.all([
                ProductModel.find(query)
                    .sort(sortOptions)
                    .skip(pg.skip)
                    .limit(pg.limit)
                    .populate(POPULATE_CATEGORY)
                    .populate(POPULATE_SUBCATEGORY)
                    .lean(),
                ProductModel.countDocuments(query),
            ]);
        }

        const totalPage = Math.ceil(total / pg.limit);

        return response.json({
            message: 'Kết quả tìm kiếm',
            data: products,
            totalCount: total,
            totalNoPage: totalPage,
            currentPage: pg.page,
            success: true,
            error: false,
        });
    } catch (error) {
        return handleControllerError(response, error, 'Lỗi khi tìm kiếm sản phẩm');
    }
};

// Get initial products for homepage
export const getInitialProducts = async (req, res) => {
    try {
        const { page, limit, minPrice, maxPrice, sort = 'newest', category, subCategory } = req.body || {};

        const pg = parsePagination(page, limit, { defaultLimit: 12, maxLimit: 100 });
        if (pg.error) {
            return res.status(400).json({ message: pg.error, error: true, success: false });
        }

        const priceRange = parsePriceRange(minPrice, maxPrice);
        if (priceRange.error) {
            return res.status(400).json({ message: priceRange.error, error: true, success: false });
        }

        let normalizedCategory = null;
        if (category !== undefined && category !== null && category !== '' && category !== 'all') {
            if (!isValidObjectIdStr(category)) {
                return res.status(400).json({ message: 'Mã danh mục không hợp lệ', error: true, success: false });
            }
            normalizedCategory = category;
        }

        let normalizedSubCategory = null;
        if (subCategory !== undefined && subCategory !== null && subCategory !== '' && subCategory !== 'all') {
            if (!isValidObjectIdStr(subCategory)) {
                return res.status(400).json({ message: 'Mã loại sản phẩm không hợp lệ', error: true, success: false });
            }
            normalizedSubCategory = subCategory;
        }

        const { sortKey, sortOptions } = resolveSort(sort);
        const cacheKey = `init_${JSON.stringify({
            page: pg.page,
            limit: pg.limit,
            min: priceRange.min,
            max: priceRange.max,
            sort: sortKey,
            category: normalizedCategory,
            subCategory: normalizedSubCategory,
        })}`;
        const cached = productCache.get(cacheKey);
        if (cached && Date.now() - cached.timestamp < PRODUCT_CACHE_TTL) {
            return res.json(cached.payload);
        }

        let validSubIds = await getValidActiveSubCategoryIds(
            normalizedCategory ? [normalizedCategory] : null
        );
        if (normalizedSubCategory) {
            validSubIds = validSubIds.filter((id) => String(id) === String(normalizedSubCategory));
        }
        if (validSubIds.length === 0) {
            const emptyPayload = {
                message: 'Lấy sản phẩm thành công',
                data: [],
                totalPage: 0,
                totalCount: 0,
                success: true,
                error: false,
            };
            setProductCache(cacheKey, { timestamp: Date.now(), payload: emptyPayload });
            return res.json(emptyPayload);
        }

        const query = { publish: true, isDeleted: { $ne: true }, subCategory: { $in: validSubIds } };
        if (normalizedCategory) {
            query.category = new mongoose.Types.ObjectId(normalizedCategory);
        }
        if (priceRange.min !== null || priceRange.max !== null) {
            query.price = {};
            if (priceRange.min !== null) query.price.$gte = priceRange.min;
            if (priceRange.max !== null) query.price.$lte = priceRange.max;
        }

        const [products, total] = await Promise.all([
            ProductModel.find(query)
                .sort(sortOptions)
                .skip(pg.skip)
                .limit(pg.limit)
                .populate(POPULATE_CATEGORY)
                .populate(POPULATE_SUBCATEGORY)
                .lean(),
            ProductModel.countDocuments(query),
        ]);

        const totalPage = Math.ceil(total / pg.limit);

        const payload = {
            message: 'Lấy sản phẩm thành công',
            data: products,
            totalPage,
            totalCount: total,
            success: true,
            error: false,
        };

        setProductCache(cacheKey, { timestamp: Date.now(), payload });
        return res.json(payload);
    } catch (error) {
        return handleControllerError(res, error, 'Lỗi khi lấy danh sách sản phẩm');
    }
};

// Get featured products for customer homepage banner
export const getFeaturedProducts = async (req, res) => {
    try {
        let limit = 6;
        if (req.query?.limit !== undefined && req.query.limit !== '') {
            const parsedLimit = parseStrictInt(req.query.limit, { min: 1, max: 1000 });
            if (parsedLimit === null) {
                return res.status(400).json({
                    message: 'Tham số limit phải là số nguyên dương',
                    error: true,
                    success: false,
                });
            }
            limit = Math.min(parsedLimit, 50);
        }

        const cacheKey = `featured_${limit}`;
        const cached = productCache.get(cacheKey);
        if (cached && Date.now() - cached.timestamp < PRODUCT_CACHE_TTL) {
            return res.json(cached.payload);
        }

        const validSubIds = await getValidActiveSubCategoryIds();
        if (validSubIds.length === 0) {
            const emptyPayload = {
                message: 'Danh sách món đặc biệt',
                data: [],
                totalCount: 0,
                success: true,
                error: false,
            };
            setProductCache(cacheKey, { timestamp: Date.now(), payload: emptyPayload });
            return res.json(emptyPayload);
        }

        const baseQuery = {
            publish: true,
            isDeleted: { $ne: true },
            subCategory: { $in: validSubIds },
            stock: { $gt: 0 },
            status: { $ne: 'out_of_stock' },
        };

        let products = await ProductModel.find({
            ...baseQuery,
            isFeatured: true,
        })
            .populate(POPULATE_CATEGORY)
            .populate(POPULATE_SUBCATEGORY)
            .sort({ discount: -1, updatedAt: -1, createdAt: -1 })
            .limit(limit)
            .lean();

        if (!products || products.length === 0) {
            products = await ProductModel.find(baseQuery)
                .populate(POPULATE_CATEGORY)
                .populate(POPULATE_SUBCATEGORY)
                .sort({ discount: -1, createdAt: -1 })
                .limit(limit)
                .lean();
        }

        const payload = {
            message: 'Danh sách món đặc biệt',
            data: products,
            totalCount: products.length,
            success: true,
            error: false,
        };

        setProductCache(cacheKey, { timestamp: Date.now(), payload });
        return res.json(payload);
    } catch (error) {
        return handleControllerError(res, error, 'Lỗi khi lấy danh sách món đặc biệt');
    }
};
