import crypto from "crypto";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import UserModel from "../models/user.model.js";

export const UUID_V4_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const escapeHtml = (val = "") =>
    String(val ?? "").replace(/[&<>"']/g, (ch) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
    }[ch]));

export const isNonEmptyString = (val, maxLen = 1000) =>
    typeof val === "string" && val.trim().length > 0 && val.trim().length <= maxLen;

export const toCleanString = (val, maxLen = 1000) => {
    if (typeof val !== "string") return null;
    const trimmed = val.trim();
    if (trimmed.length > maxLen) return null;
    return trimmed;
};

export const isValidEmail = (email) => {
    if (typeof email !== "string") return false;
    const trimmed = email.trim().toLowerCase();
    if (trimmed.length === 0 || trimmed.length > 254) return false;
    const at = trimmed.indexOf("@");
    if (at <= 0 || at !== trimmed.lastIndexOf("@")) return false;
    const local = trimmed.slice(0, at);
    const domain = trimmed.slice(at + 1);
    if (local.length > 64 || domain.length < 3 || !domain.includes(".")) return false;
    if (/\s/.test(trimmed)) return false;
    const labels = domain.split(".");
    if (labels.some((l) => !l || l.startsWith("-") || l.endsWith("-") || !/^[a-z0-9-]+$/i.test(l))) {
        return false;
    }
    if (labels[labels.length - 1].length < 2) return false;
    return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local);
};

export const normalizeVNPhone = (raw) => {
    if (typeof raw !== "string") return "";
    let cleaned = raw.replace(/[\s.-]/g, "").trim();
    if (cleaned.startsWith("+84")) cleaned = "0" + cleaned.slice(3);
    else if (cleaned.startsWith("84") && cleaned.length === 11) cleaned = "0" + cleaned.slice(2);
    return cleaned;
};

export const isValidVNPhone = (raw) => {
    const normalized = normalizeVNPhone(raw);
    return /^(03|05|07|08|09)[0-9]{8}$/.test(normalized);
};

export const isValidHttpUrl = (val) => {
    if (typeof val !== "string") return false;
    const trimmed = val.trim();
    if (!trimmed || trimmed.length > 2048) return false;
    try {
        const u = new URL(trimmed);
        return u.protocol === "http:" || u.protocol === "https:";
    } catch {
        return false;
    }
};

export const parseStrictInt = (val, { min = 1, max = 999999 } = {}) => {
    if (typeof val === "boolean" || val === null || val === undefined || Array.isArray(val) || typeof val === "object") {
        return null;
    }
    if (typeof val === "string") {
        const s = val.trim();
        if (!/^-?\d+$/.test(s)) return null;
        const n = Number(s);
        return Number.isSafeInteger(n) && n >= min && n <= max ? n : null;
    }
    if (typeof val === "number") {
        return Number.isSafeInteger(val) && val >= min && val <= max ? val : null;
    }
    return null;
};

export const parseStrictNumber = (val, { min = -Infinity, max = Infinity } = {}) => {
    if (typeof val === "boolean" || val === null || val === undefined || Array.isArray(val) || typeof val === "object") {
        return null;
    }
    if (typeof val === "string" && val.trim() === "") return null;
    const n = Number(val);
    if (!Number.isFinite(n) || n < min || n > max) return null;
    return n;
};

export const parseStrictBoolean = (val) => {
    if (typeof val === "boolean") return val;
    if (val === "true") return true;
    if (val === "false") return false;
    return null;
};

export const parsePagination = (rawPage, rawLimit, { defaultLimit = 20, maxLimit = 100 } = {}) => {
    let page = 1;
    if (rawPage !== undefined && rawPage !== null && rawPage !== "") {
        const parsed = parseStrictInt(rawPage, { min: 1, max: 100000 });
        if (parsed === null) return { error: "Tham số page phải là số nguyên dương" };
        page = parsed;
    }
    let limit = defaultLimit;
    if (rawLimit !== undefined && rawLimit !== null && rawLimit !== "") {
        const parsed = parseStrictInt(rawLimit, { min: 1, max: 100000 });
        if (parsed === null) return { error: "Tham số limit phải là số nguyên dương" };
        limit = Math.min(parsed, maxLimit);
    }
    return { page, limit, skip: (page - 1) * limit };
};

export const isValidObjectIdStr = (val) =>
    typeof val === "string" && mongoose.isValidObjectId(val) && /^[a-fA-F0-9]{24}$/.test(val);

export const isUuidV4 = (val) => typeof val === "string" && UUID_V4_REGEX.test(val.trim());

export const getVietnamNowParts = (date = new Date()) => {
    const fmt = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Ho_Chi_Minh",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
    });
    const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
    const hour = Number(parts.hour) % 24;
    const minute = Number(parts.minute);
    const todayStr = `${parts.year}-${parts.month}-${parts.day}`;
    return {
        year: Number(parts.year),
        month: Number(parts.month),
        day: Number(parts.day),
        hour,
        minute,
        todayStr,
        nowMinutesVN: hour * 60 + minute,
    };
};

export const parseVNDate = (raw) => {
    if (typeof raw !== "string") return null;
    const s = raw.trim();
    let dateStr = null;
    const exactMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (exactMatch) {
        const y = Number(exactMatch[1]);
        const m = Number(exactMatch[2]);
        const d = Number(exactMatch[3]);
        const check = new Date(Date.UTC(y, m - 1, d));
        if (
            Number.isNaN(check.getTime()) ||
            check.getUTCFullYear() !== y ||
            check.getUTCMonth() + 1 !== m ||
            check.getUTCDate() !== d
        ) {
            return null;
        }
        dateStr = s;
    } else if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
        const parsed = new Date(s);
        if (Number.isNaN(parsed.getTime())) return null;
        dateStr = getVietnamNowParts(parsed).todayStr;
    } else {
        return null;
    }
    const startOfDay = new Date(`${dateStr}T00:00:00.000+07:00`);
    const endOfDay = new Date(`${dateStr}T23:59:59.999+07:00`);
    if (Number.isNaN(startOfDay.getTime()) || Number.isNaN(endOfDay.getTime())) return null;
    return { dateStr, startOfDay, endOfDay };
};

export const isValidTimeHHmm = (val) =>
    typeof val === "string" && /^([01]\d|2[0-3]):([0-5]\d)$/.test(val.trim());

export const hashToken = (raw) =>
    crypto.createHash("sha256").update(String(raw)).digest("hex");

export const safeEqual = (a, b) => {
    if (typeof a !== "string" || typeof b !== "string") return false;
    const bufA = Buffer.from(a, "utf8");
    const bufB = Buffer.from(b, "utf8");
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
};

export const extractBearerToken = (authHeader) => {
    if (typeof authHeader !== "string") return null;
    const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
    return match ? match[1] : null;
};

export const verifyAccessTokenUser = async (token) => {
    if (!token || typeof token !== "string" || !process.env.SECRET_KEY_ACCESS_TOKEN) {
        return null;
    }
    try {
        const decoded = jwt.verify(token, process.env.SECRET_KEY_ACCESS_TOKEN);
        if (
            decoded?.type === "reset_password" ||
            decoded?.purpose === "verify_email" ||
            (decoded?.purpose && decoded.purpose !== "access")
        ) {
            return null;
        }
        const userId = decoded.id || decoded._id;
        if (!userId || !mongoose.isValidObjectId(userId)) return null;

        const user = await UserModel.findById(userId)
            .select("role name email mobile verify_email employeeStatus status tokenVersion")
            .lean();
        if (!user) return null;

        const currentVersion = user.tokenVersion || 0;
        const payloadVersion = decoded.tokenVersion ?? 0;
        if (payloadVersion !== currentVersion) return null;

        if (user.status !== "Active" || ["inactive", "suspended"].includes(user.employeeStatus)) {
            return null;
        }
        return user;
    } catch {
        return null;
    }
};

export const isValidImageMagicBytes = (buffer) => {
    if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
    // JPEG: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return true;
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
        buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
        buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
    ) return true;
    // GIF: GIF87a / GIF89a
    if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38) return true;
    // WebP: RIFF....WEBP
    if (
        buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
        buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50
    ) return true;
    return false;
};

// shortcut: in-memory fixed-window limiter with FIFO eviction; switch to Redis store on multi-instance deploy
export const createRateLimiter = ({
    windowMs = 60_000,
    max = 30,
    maxKeys = 10_000,
    message = "Bạn thao tác quá nhanh. Vui lòng thử lại sau.",
    keyGenerator = (req) => req.ip || req.socket?.remoteAddress || "unknown",
} = {}) => {
    const store = new Map();

    const checkKey = (key) => {
        const now = Date.now();
        const entry = store.get(key);
        if (!entry || now >= entry.resetAt) {
            if (store.size >= maxKeys) {
                const oldestKey = store.keys().next().value;
                if (oldestKey !== undefined) store.delete(oldestKey);
            }
            store.set(key, { count: 1, resetAt: now + windowMs });
            return { allowed: true, retryAfterSec: 0 };
        }
        entry.count += 1;
        if (entry.count > max) {
            return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
        }
        return { allowed: true, retryAfterSec: 0 };
    };

    const middleware = (req, res, next) => {
        if (process.env.DISABLE_RATE_LIMIT === "true") return next();
        const key = String(keyGenerator(req) || "unknown");
        const result = checkKey(key);
        if (!result.allowed) {
            res.setHeader("Retry-After", String(result.retryAfterSec));
            return res.status(429).json({
                message,
                error: true,
                success: false,
            });
        }
        return next();
    };
    middleware.checkKey = checkKey;
    return middleware;
};

export const handleControllerError = (res, error, fallbackMessage = "Đã xảy ra lỗi máy chủ") => {
    console.error("[API Error]", error);
    if (error?.statusCode && error.statusCode >= 400 && error.statusCode < 500) {
        return res.status(error.statusCode).json({
            message: error.publicMessage || error.message || "Yêu cầu không hợp lệ",
            error: true,
            success: false,
        });
    }
    if (error?.name === "ValidationError") {
        const firstMsg = Object.values(error.errors || {})[0]?.message;
        return res.status(400).json({
            message: firstMsg || "Dữ liệu đầu vào không hợp lệ",
            error: true,
            success: false,
        });
    }
    if (error?.name === "CastError") {
        return res.status(400).json({
            message: "Định dạng dữ liệu hoặc mã định danh không hợp lệ",
            error: true,
            success: false,
        });
    }
    if (error?.code === 11000) {
        return res.status(409).json({
            message: "Dữ liệu đã tồn tại hoặc xung đột đồng thời. Vui lòng thử lại.",
            error: true,
            success: false,
        });
    }
    if (
        error?.code === 112 ||
        (typeof error?.hasErrorLabel === "function" && error.hasErrorLabel("TransientTransactionError")) ||
        (Array.isArray(error?.errorLabels) && error.errorLabels.includes("TransientTransactionError"))
    ) {
        return res.status(409).json({
            message: "Giao dịch đang được xử lý đồng thời. Vui lòng kiểm tra lại trạng thái.",
            error: true,
            success: false,
        });
    }
    return res.status(500).json({
        message: fallbackMessage,
        error: true,
        success: false,
    });
};

export const getCookieOptions = (maxAgeMs) => {
    const isProd = process.env.NODE_ENV === "production" || process.env.VERCEL === "1";
    return {
        httpOnly: true,
        secure: isProd,
        sameSite: isProd ? "None" : "Lax",
        ...(maxAgeMs ? { maxAge: maxAgeMs } : {}),
    };
};

export const validatePasswordStrength = (pw) => {
    if (typeof pw !== "string") return "Mật khẩu phải là chuỗi ký tự";
    if (pw.trim().length === 0) return "Mật khẩu không được chỉ chứa khoảng trắng";
    if (pw.length < 6) return "Mật khẩu phải có ít nhất 6 ký tự";
    if (Buffer.byteLength(pw, "utf8") > 72) return "Mật khẩu không được vượt quá 72 byte";
    return null;
};

export const generateStrongCode = (prefix = "RSH", len = 10) => {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = crypto.randomBytes(len);
    let out = prefix;
    for (let i = 0; i < len; i++) {
        out += alphabet[bytes[i] % alphabet.length];
    }
    return out;
};
