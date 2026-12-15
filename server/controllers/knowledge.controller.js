import crypto from "crypto";
import KnowledgeDocModel, { KNOWLEDGE_CATEGORIES } from "../models/knowledgeDoc.model.js";
import {
    hasUnsafeHtml,
    invalidateKnowledgeCache,
    DEFAULT_KNOWLEDGE_SEEDS,
} from "../utils/knowledgeCache.js";
import { sanitizeI18nEn } from "../utils/i18nHelper.js";
import { moderateChatMessage } from "../utils/contentModeration.js";
import {
    isValidObjectIdStr,
    parseStrictInt,
    parseStrictBoolean,
    parsePagination,
    handleControllerError,
} from "../utils/validation.js";
import {
    isVectorConfigured,
    syncKnowledgeDocBestEffort,
    generateKnowledgeKeywords,
} from "../services/vector.service.js";

function escapeRegex(str = "") {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function slugifyTitle(title) {
    const base = String(title || "")
        .toLowerCase()
        .replace(/đ/g, "d")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 180);
    return base || `doc-${crypto.randomBytes(3).toString("hex")}`;
}

async function generateUniqueSlug(title, excludeId = null) {
    const base = slugifyTitle(title);
    const existsQuery = { slug: base };
    if (excludeId) existsQuery._id = { $ne: excludeId };
    const collision = await KnowledgeDocModel.findOne(existsQuery).select("_id").lean();
    if (!collision) return base;
    return `${base}-${crypto.randomBytes(3).toString("hex")}`;
}

function parseKeywords(raw) {
    if (raw === undefined) return { provided: false, value: [] };
    let list = [];
    if (Array.isArray(raw)) {
        list = raw;
    } else if (typeof raw === "string") {
        list = raw.split(",");
    } else {
        return { error: "Từ khóa phải là mảng chuỗi hoặc chuỗi phân tách dấu phẩy" };
    }

    const cleaned = [];
    const seen = new Set();
    for (const item of list) {
        if (typeof item !== "string") continue;
        const val = item.trim().slice(0, 50);
        if (!val) continue;
        if (hasUnsafeHtml(val)) {
            return { error: "Từ khóa chứa ký tự hoặc mã HTML không hợp lệ" };
        }
        const key = val.toLowerCase();
        if (!seen.has(key)) {
            seen.add(key);
            cleaned.push(val);
        }
        if (cleaned.length >= 20) break;
    }
    return { provided: true, value: cleaned };
}

function validateTextSafety(text, label) {
    if (hasUnsafeHtml(text)) {
        return {
            error: `${label} chứa thẻ HTML/Script không được phép`,
            code: "UNSAFE_CONTENT",
        };
    }
    const mod = moderateChatMessage(text);
    if (!mod.ok) {
        return {
            error: `${label}: ${mod.message}`,
            code: "CONTENT_VIOLATION",
            maskedText: mod.maskedText,
        };
    }
    return null;
}

export async function listKnowledgeDocsController(req, res) {
    try {
        const { search = "", category = "all", isActive = "all", page, limit } = req.query || {};
        const pg = parsePagination(page, limit, { defaultLimit: 50, maxLimit: 100 });
        if (pg.error) {
            return res.status(400).json({ message: pg.error, error: true, success: false });
        }

        const baseFilter = { isDeleted: { $ne: true } };
        const filter = { ...baseFilter };

        if (category && category !== "all") {
            if (!KNOWLEDGE_CATEGORIES.includes(category)) {
                return res.status(400).json({
                    message: "Nhóm phân loại tài liệu không hợp lệ",
                    error: true,
                    success: false,
                });
            }
            filter.category = category;
        }

        if (isActive === "true" || isActive === "false") {
            filter.isActive = isActive === "true";
        }

        if (typeof search === "string" && search.trim()) {
            const rx = new RegExp(escapeRegex(search.trim().slice(0, 120)), "i");
            filter.$or = [
                { title: rx },
                { content: rx },
                { keywords: rx },
                { "i18n.en.title": rx },
                { "i18n.en.content": rx },
            ];
        }

        const [docs, total, totalAll, activeCount] = await Promise.all([
            KnowledgeDocModel.find(filter)
                .populate("createdBy", "name email")
                .populate("updatedBy", "name email")
                .sort({ priority: -1, updatedAt: -1 })
                .skip(pg.skip)
                .limit(pg.limit)
                .lean(),
            KnowledgeDocModel.countDocuments(filter),
            KnowledgeDocModel.countDocuments(baseFilter),
            KnowledgeDocModel.countDocuments({ ...baseFilter, isActive: true }),
        ]);

        return res.json({
            message: "Lấy danh sách tri thức Chatbot thành công",
            error: false,
            success: true,
            data: {
                docs,
                total,
                page: pg.page,
                limit: pg.limit,
                stats: {
                    total: totalAll,
                    active: activeCount,
                    inactive: Math.max(0, totalAll - activeCount),
                },
            },
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi tải danh sách tri thức Chatbot");
    }
}

export async function createKnowledgeDocController(req, res) {
    try {
        const { title, category = "faq", content, keywords, priority = 5, isActive = true, i18n } =
            req.body || {};

        if (typeof title !== "string" || title.trim().length < 3 || title.trim().length > 200) {
            return res.status(400).json({
                message: "Tiêu đề phải từ 3 đến 200 ký tự",
                error: true,
                success: false,
            });
        }
        const cleanTitle = title.trim();

        if (typeof content !== "string" || content.trim().length < 10 || content.trim().length > 4000) {
            return res.status(400).json({
                message: "Nội dung tri thức phải từ 10 đến 4000 ký tự",
                error: true,
                success: false,
            });
        }
        const cleanContent = content.trim();

        if (!KNOWLEDGE_CATEGORIES.includes(category)) {
            return res.status(400).json({
                message: `Nhóm phân loại phải thuộc: ${KNOWLEDGE_CATEGORIES.join(", ")}`,
                error: true,
                success: false,
            });
        }

        const parsedPriority = parseStrictInt(priority, { min: 1, max: 10 });
        if (parsedPriority === null) {
            return res.status(400).json({
                message: "Độ ưu tiên phải là số nguyên từ 1 đến 10",
                error: true,
                success: false,
            });
        }

        const parsedActive = parseStrictBoolean(isActive);
        if (parsedActive === null) {
            return res.status(400).json({
                message: "Trạng thái kích hoạt phải là boolean hợp lệ",
                error: true,
                success: false,
            });
        }

        const parsedKeywords = parseKeywords(keywords);
        if (parsedKeywords.error) {
            return res.status(400).json({
                message: parsedKeywords.error,
                error: true,
                success: false,
            });
        }

        const titleSafety = validateTextSafety(cleanTitle, "Tiêu đề");
        if (titleSafety) {
            return res.status(400).json({
                message: titleSafety.error,
                code: titleSafety.code,
                ...(titleSafety.maskedText ? { maskedText: titleSafety.maskedText } : {}),
                error: true,
                success: false,
            });
        }

        const contentSafety = validateTextSafety(cleanContent, "Nội dung");
        if (contentSafety) {
            return res.status(400).json({
                message: contentSafety.error,
                code: contentSafety.code,
                ...(contentSafety.maskedText ? { maskedText: contentSafety.maskedText } : {}),
                error: true,
                success: false,
            });
        }

        const safeI18n = sanitizeI18nEn(i18n, ["title", "content"]);
        if (safeI18n?.en?.title) {
            const enTitleSafety = validateTextSafety(safeI18n.en.title, "Tiêu đề tiếng Anh");
            if (enTitleSafety) {
                return res.status(400).json({
                    message: enTitleSafety.error,
                    code: enTitleSafety.code,
                    error: true,
                    success: false,
                });
            }
        }
        if (safeI18n?.en?.content) {
            const enContentSafety = validateTextSafety(safeI18n.en.content, "Nội dung tiếng Anh");
            if (enContentSafety) {
                return res.status(400).json({
                    message: enContentSafety.error,
                    code: enContentSafety.code,
                    error: true,
                    success: false,
                });
            }
        }

        const slug = await generateUniqueSlug(cleanTitle);

        const doc = await KnowledgeDocModel.create({
            title: cleanTitle,
            slug,
            category,
            content: cleanContent,
            keywords: parsedKeywords.value,
            priority: parsedPriority,
            isActive: parsedActive,
            ...(safeI18n ? { i18n: safeI18n } : {}),
            createdBy: req.userId,
            updatedBy: req.userId,
        });

        invalidateKnowledgeCache();
        await syncKnowledgeDocBestEffort(doc);

        return res.status(201).json({
            message: "Thêm tài liệu tri thức thành công",
            data: doc,
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(res, error, "Không thể tạo tài liệu tri thức");
    }
}

export async function updateKnowledgeDocController(req, res) {
    try {
        const { id } = req.params;
        if (!isValidObjectIdStr(id)) {
            return res.status(400).json({ message: "ID tài liệu không hợp lệ", error: true, success: false });
        }

        const existing = await KnowledgeDocModel.findOne({ _id: id, isDeleted: { $ne: true } });
        if (!existing) {
            return res.status(404).json({ message: "Không tìm thấy tài liệu tri thức", error: true, success: false });
        }

        const { title, category, content, keywords, priority, isActive, i18n } = req.body || {};
        const updateFields = {};

        if (title !== undefined) {
            if (typeof title !== "string" || title.trim().length < 3 || title.trim().length > 200) {
                return res.status(400).json({ message: "Tiêu đề phải từ 3 đến 200 ký tự", error: true, success: false });
            }
            const cleanTitle = title.trim();
            const safety = validateTextSafety(cleanTitle, "Tiêu đề");
            if (safety) {
                return res.status(400).json({ message: safety.error, code: safety.code, error: true, success: false });
            }
            updateFields.title = cleanTitle;
            if (cleanTitle.toLowerCase() !== String(existing.title || "").toLowerCase()) {
                updateFields.slug = await generateUniqueSlug(cleanTitle, id);
            }
        }

        if (content !== undefined) {
            if (typeof content !== "string" || content.trim().length < 10 || content.trim().length > 4000) {
                return res.status(400).json({ message: "Nội dung tri thức phải từ 10 đến 4000 ký tự", error: true, success: false });
            }
            const cleanContent = content.trim();
            const safety = validateTextSafety(cleanContent, "Nội dung");
            if (safety) {
                return res.status(400).json({ message: safety.error, code: safety.code, error: true, success: false });
            }
            updateFields.content = cleanContent;
        }

        if (category !== undefined) {
            if (!KNOWLEDGE_CATEGORIES.includes(category)) {
                return res.status(400).json({ message: "Nhóm phân loại không hợp lệ", error: true, success: false });
            }
            updateFields.category = category;
        }

        if (priority !== undefined) {
            const parsedPriority = parseStrictInt(priority, { min: 1, max: 10 });
            if (parsedPriority === null) {
                return res.status(400).json({ message: "Độ ưu tiên phải là số nguyên từ 1 đến 10", error: true, success: false });
            }
            updateFields.priority = parsedPriority;
        }

        if (isActive !== undefined) {
            const parsedActive = parseStrictBoolean(isActive);
            if (parsedActive === null) {
                return res.status(400).json({ message: "Trạng thái kích hoạt phải là boolean", error: true, success: false });
            }
            updateFields.isActive = parsedActive;
        }

        if (keywords !== undefined) {
            const parsedKeywords = parseKeywords(keywords);
            if (parsedKeywords.error) {
                return res.status(400).json({ message: parsedKeywords.error, error: true, success: false });
            }
            updateFields.keywords = parsedKeywords.value;
        }

        if (i18n !== undefined) {
            const safeI18n = sanitizeI18nEn(i18n, ["title", "content"]);
            if (safeI18n) {
                if (safeI18n.en.title) {
                    const s = validateTextSafety(safeI18n.en.title, "Tiêu đề tiếng Anh");
                    if (s) return res.status(400).json({ message: s.error, code: s.code, error: true, success: false });
                }
                if (safeI18n.en.content) {
                    const s = validateTextSafety(safeI18n.en.content, "Nội dung tiếng Anh");
                    if (s) return res.status(400).json({ message: s.error, code: s.code, error: true, success: false });
                }
                updateFields.i18n = {
                    en: {
                        title: safeI18n.en.title !== undefined ? safeI18n.en.title : existing.i18n?.en?.title || "",
                        content: safeI18n.en.content !== undefined ? safeI18n.en.content : existing.i18n?.en?.content || "",
                    },
                };
            }
        }

        if (Object.keys(updateFields).length === 0) {
            return res.status(400).json({ message: "Không có dữ liệu hợp lệ để cập nhật", error: true, success: false });
        }

        updateFields.updatedBy = req.userId;

        const updated = await KnowledgeDocModel.findByIdAndUpdate(
            id,
            { $set: updateFields },
            { new: true, runValidators: true }
        );

        invalidateKnowledgeCache();
        await syncKnowledgeDocBestEffort(updated);

        return res.json({
            message: "Cập nhật tài liệu tri thức thành công",
            data: updated,
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi cập nhật tài liệu tri thức");
    }
}

export async function toggleKnowledgeDocController(req, res) {
    try {
        const { id } = req.params;
        if (!isValidObjectIdStr(id)) {
            return res.status(400).json({ message: "ID tài liệu không hợp lệ", error: true, success: false });
        }

        const existing = await KnowledgeDocModel.findOne({ _id: id, isDeleted: { $ne: true } });
        if (!existing) {
            return res.status(404).json({ message: "Không tìm thấy tài liệu tri thức", error: true, success: false });
        }

        let nextActive = !existing.isActive;
        if (req.body && req.body.isActive !== undefined) {
            const parsed = parseStrictBoolean(req.body.isActive);
            if (parsed === null) {
                return res.status(400).json({ message: "Trạng thái kích hoạt phải là boolean", error: true, success: false });
            }
            nextActive = parsed;
        }

        existing.isActive = nextActive;
        existing.updatedBy = req.userId;
        await existing.save();

        invalidateKnowledgeCache();
        await syncKnowledgeDocBestEffort(existing);

        return res.json({
            message: nextActive ? "Đã kích hoạt tài liệu cho Chatbot" : "Đã tạm tắt tài liệu khỏi Chatbot",
            data: existing,
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi thay đổi trạng thái tài liệu");
    }
}

export async function deleteKnowledgeDocController(req, res) {
    try {
        const { id } = req.params;
        if (!isValidObjectIdStr(id)) {
            return res.status(400).json({ message: "ID tài liệu không hợp lệ", error: true, success: false });
        }

        const deleted = await KnowledgeDocModel.findOneAndUpdate(
            { _id: id, isDeleted: { $ne: true } },
            {
                $set: {
                    isDeleted: true,
                    isActive: false,
                    deletedAt: new Date(),
                    updatedBy: req.userId,
                },
            },
            { new: true }
        );

        if (!deleted) {
            return res.status(404).json({ message: "Không tìm thấy tài liệu tri thức cần xóa", error: true, success: false });
        }

        invalidateKnowledgeCache();
        await syncKnowledgeDocBestEffort(deleted);

        return res.json({
            message: "Đã xóa tài liệu tri thức thành công",
            data: deleted,
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi xóa tài liệu tri thức");
    }
}

export async function seedKnowledgeDocsController(req, res) {
    try {
        let inserted = 0;
        for (const seed of DEFAULT_KNOWLEDGE_SEEDS) {
            const exists = await KnowledgeDocModel.findOne({ slug: seed.slug }).select("_id").lean();
            if (exists) continue;
            const created = await KnowledgeDocModel.create({
                ...seed,
                isActive: true,
                isDeleted: false,
                createdBy: req.userId,
                updatedBy: req.userId,
            });
            await syncKnowledgeDocBestEffort(created);
            inserted++;
        }

        if (inserted > 0) invalidateKnowledgeCache();

        return res.json({
            message:
                inserted > 0
                    ? `Đã nạp ${inserted} tài liệu tri thức mặc định của RestoHub`
                    : "Các tài liệu tri thức mặc định đã tồn tại",
            data: { inserted },
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi nạp dữ liệu tri thức mẫu");
    }
}

export async function syncKnowledgeVectorsController(req, res) {
    try {
        if (!isVectorConfigured()) {
            return res.status(503).json({
                message: "Chưa cấu hình GEMINI_API_KEY, SUPABASE_URL hoặc SUPABASE_SECRET_KEY",
                error: true,
                success: false,
            });
        }

        const docs = await KnowledgeDocModel.find({}).lean();
        let upserted = 0;
        let deleted = 0;
        let failed = 0;

        for (const doc of docs) {
            const result = await syncKnowledgeDocBestEffort(doc, { timeoutMs: 10000 });
            if (!result.synced) {
                failed++;
            } else if (result.action === "upserted") {
                upserted++;
            } else if (result.action === "deleted") {
                deleted++;
            }
        }

        return res.json({
            message: `Đã đồng bộ vector: ${upserted} cập nhật, ${deleted} đã gỡ, ${failed} lỗi`,
            data: { total: docs.length, upserted, deleted, failed },
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi đồng bộ vector kho tri thức");
    }
}

export async function generateKnowledgeKeywordsController(req, res) {
    try {
        const { title, content, category = "", i18n } = req.body || {};

        if (typeof title !== "string" || title.trim().length < 3 || title.trim().length > 200) {
            return res.status(400).json({
                message: "Vui lòng nhập tiêu đề từ 3 đến 200 ký tự trước khi tạo từ khóa",
                error: true,
                success: false,
            });
        }
        const cleanTitle = title.trim();

        if (typeof content !== "string" || content.trim().length < 10 || content.trim().length > 4000) {
            return res.status(400).json({
                message: "Vui lòng nhập nội dung từ 10 đến 4000 ký tự trước khi tạo từ khóa",
                error: true,
                success: false,
            });
        }
        const cleanContent = content.trim();

        if (category && !KNOWLEDGE_CATEGORIES.includes(category)) {
            return res.status(400).json({
                message: "Nhóm phân loại tài liệu không hợp lệ",
                error: true,
                success: false,
            });
        }

        const titleSafety = validateTextSafety(cleanTitle, "Tiêu đề");
        if (titleSafety) {
            return res.status(400).json({
                message: titleSafety.error,
                code: titleSafety.code,
                error: true,
                success: false,
            });
        }

        const contentSafety = validateTextSafety(cleanContent, "Nội dung");
        if (contentSafety) {
            return res.status(400).json({
                message: contentSafety.error,
                code: contentSafety.code,
                error: true,
                success: false,
            });
        }

        const safeI18n = sanitizeI18nEn(i18n, ["title", "content"]);
        const { keywords: rawKeywords } = await generateKnowledgeKeywords({
            title: cleanTitle,
            content: cleanContent,
            category,
            enTitle: safeI18n?.en?.title || "",
            enContent: safeI18n?.en?.content || "",
        });

        const parsed = parseKeywords(rawKeywords);
        if (parsed.error || !parsed.value.length) {
            return res.status(503).json({
                message: "AI chưa gợi ý được từ khóa phù hợp, bạn vui lòng thử lại hoặc nhập tay",
                error: true,
                success: false,
            });
        }

        return res.json({
            message: `Đã gợi ý ${parsed.value.length} từ khóa phù hợp`,
            data: { keywords: parsed.value },
            error: false,
            success: true,
        });
    } catch (error) {
        if (error?.status === 503) {
            return res.status(503).json({
                message: error.message,
                error: true,
                success: false,
            });
        }
        return handleControllerError(res, error, "Không thể gợi ý từ khóa bằng AI lúc này");
    }
}
