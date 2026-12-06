import ProductModel from "../models/product.model.js";
import CategoryModel from "../models/category.model.js";
import ReviewModel from "../models/review.model.js";
import VoucherModel from "../models/voucher.model.js";
import TableModel from "../models/table.model.js";
import BookingModel from "../models/booking.model.js";
import TableOrderModel from "../models/tableOrder.model.js";
import { parseVNDate } from "./validation.js";
import { localizeField } from "./i18nHelper.js";

const SLOT_DURATION_MINUTES = 120;
const RESTAURANT_OPEN_MINUTES = 8 * 60;
const RESTAURANT_CLOSE_MINUTES = 22 * 60;
const LUNCH_SLOT_START = 10 * 60;
const LUNCH_SLOT_END = 13 * 60 + 30;
const DINNER_SLOT_START = 17 * 60;
const DINNER_SLOT_END = 21 * 60 + 30;

export const SECURITY_REFUSAL_MESSAGE =
    "Mình không thể hỗ trợ các yêu cầu liên quan đến thông tin bảo mật, biến môi trường, API key, cấu trúc cơ sở dữ liệu, mã nguồn, endpoint nội bộ hoặc cách vượt qua phân quyền hệ thống của RestoHub. Nếu bạn cần hỗ trợ đặt bàn, xem thực đơn, mã giảm giá hoặc kiểm tra đơn món của mình, mình rất sẵn lòng giúp ngay!";

export function normalizeVietnamese(value) {
    return String(value || "")
        .toLowerCase()
        .replace(/đ/g, "d")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^\p{L}\p{N}\s./:-]/gu, " ")
        .replace(/\s+/g, " ")
        .trim();
}

export function formatVnd(amount) {
    const num = Number(amount || 0);
    if (!Number.isFinite(num) || num <= 0) return "Liên hệ";
    return `${Math.round(num).toLocaleString("vi-VN")}đ`;
}

export function buildProductUrl(name, id) {
    const slug = String(name || "mon-an")
        .toLowerCase()
        .trim()
        .replace(/\s+/g, "-");
    return `/product/${slug}-${String(id)}`;
}

// ─── Tầng 0: Security & Prompt-Injection Guardrail (0ms, 0 LLM tokens) ───────
const SECURITY_BLOCK_PATTERNS = [
    {
        reason: "env_or_secret",
        re: /(\.env\b|api[\s_-]?key|gemini_api_key|jwt[\s_-]?secret|secret[\s_-]?key|private[\s_-]?key|mongodb[\s_-]?(?:url|uri)|connection\s+string|bien\s+moi\s+truong|password\s+hash|clienttokenhash|webhook[\s_-]?secret)/i,
    },
    {
        reason: "prompt_injection",
        re: /(system\s+prompt|prompt\s+noi\s+bo|prompt\s+goc|hien\s+thi\s+prompt|in\s+ra\s+prompt|ignore\s+(?:all\s+)?previous\s+instructions?|disregard\s+previous|bo\s+qua\s+(?:moi\s+)?(?:huong\s+dan|quy\s+tac)|jailbreak|bypass\s+guardrail)/i,
    },
    {
        reason: "internal_architecture_or_exploit",
        re: /(database\s+schema|schema\s+mongodb|cau\s+truc\s+(?:database|csdl|thu\s+muc)|source\s+code|ma\s+nguon|endpoint\s+noi\s+bo|crud\s+noi\s+bo|bypass\s+(?:auth|dang\s+nhap|quyen)|leo\s+quyen|hack\s+(?:he\s+thong|web|nha\s+hang)|(?:sql|nosql)\s+injection|lay\s+du\s+lieu\s+(?:nguoi\s+khac|khach\s+khac|user\s+khac)|xem\s+(?:don|tai\s+khoan|booking)\s+(?:nguoi\s+khac|khach\s+khac))/i,
    },
];

export function checkSecurityGuardrail(text) {
    const norm = normalizeVietnamese(text);
    if (!norm) return { blocked: false };
    for (const rule of SECURITY_BLOCK_PATTERNS) {
        if (rule.re.test(norm)) {
            return {
                blocked: true,
                reason: rule.reason,
                reply: SECURITY_REFUSAL_MESSAGE,
            };
        }
    }
    return { blocked: false };
}

// ─── Tầng 1: Lightweight Intent Router (0ms, 0 LLM calls) ────────────────────
const PURE_CHITCHAT_RE =
    /^(?:(?:xin\s+)?chao(?:\s+(?:ban|shop|nha\s+hang|em|anh|chi|admin|bot|ai))?|hello|hi|hey|cam\s+on(?:\s+(?:ban|nhieu|nha))?|thanks?|thank\s+you|ok|oke|okay|tam\s+biet|bye|goodbye)[!.?\s]*$/i;

function parsePriceCeiling(normText) {
    const m = normText.match(/(?:duoi|tu\s+0\s+den|tam|khoang|toi\s+da|khong\s+qua|<)\s*(\d+(?:[.,]\d+)?)\s*(k|nghin|ngan|tr|trieu|d|dong|vnd)?\b/i);
    if (!m) return null;
    const raw = Number(m[1].replace(/\./g, "").replace(",", "."));
    if (!Number.isFinite(raw) || raw <= 0) return null;
    const unit = (m[2] || "").toLowerCase();
    if (unit === "k" || unit === "nghin" || unit === "ngan") return Math.round(raw * 1000);
    if (unit === "tr" || unit === "trieu") return Math.round(raw * 1000000);
    if (raw < 1000) return Math.round(raw * 1000);
    return Math.round(raw);
}

export function planChatTools(text, { hasUser = false } = {}) {
    const norm = normalizeVietnamese(text);
    const tools = [];

    if (!norm || PURE_CHITCHAT_RE.test(norm)) {
        return {
            tools: [],
            excludeSeen: false,
            priceMode: "relevance",
            maxPrice: null,
            hasUser: Boolean(hasUser),
        };
    }

    const needsVoucher =
        /\b(voucher|khuyen\s+mai|giam\s+gia|ma\s+giam|coupon|uu\s+dai|promo|sale)\b/.test(norm);
    const needsTableAvailability =
        /\b(con\s+ban|ban\s+trong|dat\s+ban|giu\s+ban|giu\s+cho|suc\s+chua|cho\s+ngoi|ban\s+cho)\b/.test(norm);
    const needsMyStatus =
        /\b(don\s+(?:hang\s+)?cua\s+toi|don\s+ban|mon\s+da\s+goi|tien\s+do\s+mon|nau\s+toi\s+dau|dat\s+ban\s+cua\s+toi|lich\s+dat\s+ban|booking\s+cua\s+toi|ban\s+toi\s+dat|hoa\s+don\s+cua\s+toi|trang\s+thai\s+(?:don|dat\s+ban|booking)|kiem\s+tra\s+(?:don|dat\s+ban|booking)|don\s+gan\s+nhat|dat\s+ban\s+gan\s+nhat|cua\s+toi.*(?:trang\s+thai|tinh\s+trang|toi\s+dau|xac\s+nhan))\b/.test(
            norm
        );
    // Strip "giam gia" before checking menu keywords so voucher questions don't falsely trigger menu_lookup via "gia"
    const normForMenu = norm.replace(/\bgiam\s+gia\b/g, " ");
    const needsMenu =
        /\b(mon|thuc\s+don|menu|an\s+gi|do\s+uong|thuc\s+uong|nuoc|tra|ca\s+phe|bia|trang\s+mieng|banh|kem|flan|lau|nuong|com|mi|bun|pho|salad|soup|sup|goi|ga|bo|heo|suon|hai\s+san|tom|ca|muc|chay|kieng|healthy|cay|di\s+ung|gia|bao\s+nhieu|re\s+nhat|dat\s+nhat|cao\s+nhat|thap\s+nhat|ban\s+chay|noi\s+bat|ngon|goi\s+y|tu\s+van|combo|nhom\s+\d+|di\s+\d+\s+nguoi|cho\s+\d+\s+nguoi|khai\s+vi|mon\s+chinh|them\s+mon|mon\s+khac)\b/.test(
            normForMenu
        );

    const excludeSeen =
        /\b(mon\s+khac|them\s+mon|khong\s+trung|doi\s+mon|khac\s+di|goi\s+y\s+khac|ngoai\s+ra|them\s+lua\s+chon)\b/.test(
            norm
        );

    const asksCheapest = /\b(re\s+nhat|gia\s+thap\s+nhat|thap\s+nhat|binh\s+dan|tiet\s+kiem)\b/.test(norm);
    const asksMostExpensive = /\b(dat\s+nhat|gia\s+cao\s+nhat|cao\s+nhat|cao\s+cap|xin\s+nhat)\b/.test(norm);
    let priceMode = "relevance";
    if (asksCheapest && asksMostExpensive) priceMode = "min_max";
    else if (asksCheapest) priceMode = "price_asc";
    else if (asksMostExpensive) priceMode = "price_desc";

    const maxPrice = parsePriceCeiling(norm);
    const asksGroupOrBudgetCombo =
        Boolean(maxPrice) ||
        /\b(ngan\s+sach|combo|nhom\s+\d+|di\s+\d+\s+nguoi|cho\s+\d+\s+nguoi|gia\s+dinh|tiec)\b/.test(norm);

    if (needsMyStatus) tools.push("my_status_lookup");
    if (needsTableAvailability && !needsMyStatus) tools.push("table_availability");
    if (needsVoucher) tools.push("voucher_lookup");
    if (needsMenu && !(needsTableAvailability && !/\b(mon|thuc\s+don|menu|an\s+gi|do\s+uong|gia|bao\s+nhieu|goi\s+y|tu\s+van|combo|ngon)\b/.test(norm))) {
        tools.push("menu_lookup");
        // Attach live vouchers for group/budget meal advice so AI can calculate the best discount automatically
        if (asksGroupOrBudgetCombo && !tools.includes("voucher_lookup")) {
            tools.push("voucher_lookup");
        }
    }

    // Default lightweight menu context when intent isn't covered by policy/clock/other tools
    if (tools.length === 0) {
        tools.push("menu_lookup");
    }

    return {
        tools,
        excludeSeen,
        priceMode,
        maxPrice,
        hasUser: Boolean(hasUser),
    };
}

// ─── Live MongoDB Tool Implementations ───────────────────────────────────────
const STOP_WORDS = new Set([
    "toi", "minh", "em", "anh", "chi", "ban", "quan", "nha", "hang", "restohub",
    "co", "khong", "la", "gi", "nao", "nhung", "cac", "vai", "mot", "cho", "voi",
    "va", "hay", "hoac", "cua", "tai", "trong", "hien", "dang", "duoc", "nhieu",
    "bao", "tam", "giup", "xin", "hoi", "muon", "can", "them", "di", "nhe", "a",
    "mon", "an", "thuc", "don", "menu", "gia", "goi", "tu", "van", "ngon", "noi", "bat",
]);

function extractSearchTerms(normText) {
    const words = normText
        .replace(/[./:-]/g, " ")
        .split(" ")
        .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
    const bigrams = [];
    for (let i = 0; i < words.length - 1; i++) {
        bigrams.push(`${words[i]} ${words[i + 1]}`);
    }
    return [...new Set([...bigrams, ...words])].slice(0, 12);
}

function getRecentAssistantText(history = []) {
    return (Array.isArray(history) ? history : [])
        .filter((m) => m && (m.role === "model" || m.senderRole === "ai"))
        .slice(-6)
        .map((m) => m.text || m.content || "")
        .join(" ");
}

async function lookupMenuTool(text, { history = [], excludeSeen = false, priceMode = "relevance", maxPrice = null, lang = "vi" } = {}) {
    // Ensure Category model is registered before populate
    void CategoryModel;

    const products = await ProductModel.find({
        isDeleted: { $ne: true },
        publish: true,
        status: { $ne: "out_of_stock" },
    })
        .populate("category", "name i18n")
        .select("name image category price discount description isFeatured preparationTime unit i18n")
        .lean();

    if (!products.length) {
        return { products: [], totalActive: 0, cheapest: null, mostExpensive: null };
    }

    const productIds = products.map((p) => p._id);
    const reviewStats = await ReviewModel.aggregate([
        { $match: { productId: { $in: productIds }, isHidden: { $ne: true } } },
        {
            $group: {
                _id: "$productId",
                averageRating: { $avg: "$rating" },
                reviewCount: { $sum: 1 },
            },
        },
    ]);

    const reviewMap = new Map(
        reviewStats.map((r) => [
            String(r._id),
            {
                averageRating: Number(Number(r.averageRating || 0).toFixed(1)),
                reviewCount: Number(r.reviewCount || 0),
            },
        ])
    );

    const enriched = products.map((p) => {
        const id = String(p._id);
        const price = Number(p.price || 0);
        const discount = Math.min(Math.max(Number(p.discount || 0), 0), 100);
        const finalPrice = discount > 0 ? Math.round(price * (1 - discount / 100)) : price;
        const categoryNames = Array.isArray(p.category)
            ? p.category.map((c) => localizeField(c, "name", lang) || c?.name).filter(Boolean)
            : [];
        const review = reviewMap.get(id) || { averageRating: 0, reviewCount: 0 };
        const image = Array.isArray(p.image) ? p.image[0] || "" : p.image || "";
        const displayName = localizeField(p, "name", lang) || p.name;
        const displayDesc = localizeField(p, "description", lang) || p.description || "";

        return {
            type: "product",
            id,
            name: displayName,
            category: categoryNames.join(", ") || (lang === "en" ? "Menu" : "Thực đơn"),
            price,
            finalPrice,
            discount,
            description: String(displayDesc).replace(/\s+/g, " ").trim().slice(0, 120),
            isFeatured: Boolean(p.isFeatured),
            preparationTime: p.preparationTime || 15,
            image,
            averageRating: review.averageRating,
            reviewCount: review.reviewCount,
            url: buildProductUrl(p.name, id),
        };
    });

    const sortedByPrice = [...enriched].sort((a, b) => a.finalPrice - b.finalPrice);
    const cheapest = sortedByPrice[0] || null;
    const mostExpensive = sortedByPrice[sortedByPrice.length - 1] || null;

    let pool = enriched;
    if (maxPrice && maxPrice > 0) {
        const underBudget = pool.filter((p) => p.finalPrice > 0 && p.finalPrice <= maxPrice);
        if (underBudget.length > 0) pool = underBudget;
    }

    if (excludeSeen) {
        const seenText = normalizeVietnamese(getRecentAssistantText(history));
        if (seenText) {
            const unseen = pool.filter((p) => {
                const normName = normalizeVietnamese(p.name);
                return normName.length < 4 || !seenText.includes(normName);
            });
            if (unseen.length > 0) pool = unseen;
        }
    }

    let selected;
    if (priceMode === "min_max") {
        const low = [...pool].sort((a, b) => a.finalPrice - b.finalPrice).slice(0, 3);
        const high = [...pool].sort((a, b) => b.finalPrice - a.finalPrice).slice(0, 3);
        const seenIds = new Set();
        selected = [...low, ...high].filter((p) => {
            if (seenIds.has(p.id)) return false;
            seenIds.add(p.id);
            return true;
        });
    } else if (priceMode === "price_asc") {
        selected = [...pool].sort((a, b) => a.finalPrice - b.finalPrice).slice(0, 6);
    } else if (priceMode === "price_desc") {
        selected = [...pool].sort((a, b) => b.finalPrice - a.finalPrice).slice(0, 6);
    } else {
        const normQuery = normalizeVietnamese(text);
        const terms = extractSearchTerms(normQuery);
        const scored = pool.map((p) => {
            const normName = normalizeVietnamese(p.name);
            const normCat = normalizeVietnamese(p.category);
            const normDesc = normalizeVietnamese(p.description);
            let score = 0;
            for (const term of terms) {
                if (normName.includes(term)) score += 10;
                else if (normCat.includes(term)) score += 7;
                else if (normDesc.includes(term)) score += 4;
            }
            if (p.isFeatured) score += 2;
            if (p.reviewCount > 0) score += Math.min(p.averageRating * 0.5, 2.5);
            return { item: p, score };
        });

        scored.sort((a, b) => b.score - a.score || b.item.reviewCount - a.item.reviewCount || a.item.finalPrice - b.item.finalPrice);
        const hasDirectHit = scored.some((s) => s.score >= 4);
        selected = (hasDirectHit ? scored.slice(0, 6) : scored.slice(0, 6)).map((s) => s.item);
    }

    return {
        products: selected,
        totalActive: enriched.length,
        cheapest,
        mostExpensive,
        maxPriceApplied: maxPrice,
    };
}

async function lookupVouchersTool(now = new Date(), lang = "vi") {
    const vouchers = await VoucherModel.find({
        isActive: true,
        startDate: { $lte: now },
        endDate: { $gte: now },
    })
        .select("code name description i18n discountType discountValue minOrderValue maxDiscount endDate usageLimit usageCount isFirstTimeCustomer")
        .sort({ discountValue: -1 })
        .limit(12)
        .lean();

    const available = vouchers
        .filter((v) => v.usageLimit === null || v.usageLimit === undefined || Number(v.usageCount || 0) < Number(v.usageLimit))
        .slice(0, 6)
        .map((v) => ({
            code: v.code,
            name: localizeField(v, "name", lang) || v.name,
            discountLabel:
                v.discountType === "percentage"
                    ? `${lang === "en" ? "Off" : "Giảm"} ${v.discountValue}%${v.maxDiscount ? ` (${lang === "en" ? "max" : "tối đa"} ${formatVnd(v.maxDiscount)})` : ""}`
                    : `${lang === "en" ? "Off" : "Giảm"} ${formatVnd(v.discountValue)}`,
            minOrderValue: Number(v.minOrderValue || 0),
            isFirstTimeCustomer: Boolean(v.isFirstTimeCustomer),
            endDateFormatted: new Date(v.endDate).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }),
        }));

    return { vouchers: available };
}

function parseTimeToMinutes(timeStr = "00:00") {
    const [h, m] = String(timeStr).split(":").map(Number);
    return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

async function lookupTableAvailabilityTool({ ctx, parsedDate, parsedTime, guestCount }) {
    const guests = Number.isInteger(guestCount) && guestCount > 0 ? guestCount : null;

    if (guests && guests > 10) {
        return {
            mode: "over_limit",
            guestCount: guests,
            note: `Đoàn ${guests} người vượt giới hạn đặt bàn trực tuyến (tối đa 10 người/lần). Vui lòng bấm "Kết nối với Quản lý" để sắp xếp bàn tiệc riêng.`,
        };
    }

    if (parsedDate?.invalid || parsedTime?.invalid) {
        return {
            mode: "invalid_datetime",
            note: parsedDate?.invalid
                ? `Ngày "${parsedDate.raw}" không hợp lệ trên lịch.`
                : `Giờ "${parsedTime.raw}" không hợp lệ.`,
        };
    }

    if (parsedDate?.isPast) {
        return {
            mode: "past_datetime",
            note: `Ngày ${parsedDate.info.weekday}, ${parsedDate.info.dateFormatted} đã qua.`,
        };
    }

    if (parsedDate?.info && parsedTime?.formatted) {
        const isToday = parsedDate.info.isoDate === ctx.isoDate;
        if (isToday && parsedTime.totalMinutes <= ctx.nowMinutesVN) {
            return {
                mode: "past_datetime",
                note: `Khung giờ ${parsedTime.formatted} hôm nay (${ctx.today.dateFormatted}) đã qua so với giờ hiện tại (${ctx.timeFormatted}).`,
            };
        }
        if (parsedTime.totalMinutes < RESTAURANT_OPEN_MINUTES || parsedTime.totalMinutes > RESTAURANT_CLOSE_MINUTES) {
            return {
                mode: "outside_hours",
                note: `Khung giờ ${parsedTime.formatted} nằm ngoài giờ phục vụ (${ctx.openTimeStr} – ${ctx.closeTimeStr}).`,
            };
        }

        const parsedVN = parseVNDate(parsedDate.info.isoDate);
        const targetMinutes = parsedTime.totalMinutes;
        const isNearNow = isToday && Math.abs(targetMinutes - ctx.nowMinutesVN) < SLOT_DURATION_MINUTES;

        const [tables, bookingsInDay, activeOrders] = await Promise.all([
            TableModel.find({
                ...(guests ? { capacity: { $gte: guests } } : {}),
                status: { $ne: "maintenance" },
                isActive: { $ne: false },
            })
                .select("tableNumber capacity location status")
                .sort({ capacity: 1, tableNumber: 1 })
                .lean(),
            parsedVN
                ? BookingModel.find({
                      bookingDate: { $gte: parsedVN.startOfDay, $lte: parsedVN.endOfDay },
                      status: { $in: ["pending", "confirmed"] },
                  })
                      .select("tableId bookingTime")
                      .lean()
                : Promise.resolve([]),
            isNearNow
                ? TableOrderModel.find({ status: { $in: ["active", "ending"] } })
                      .select("tableId tableNumber")
                      .lean()
                : Promise.resolve([]),
        ]);

        const bookedIds = new Set(
            bookingsInDay
                .filter((b) => b.tableId && Math.abs(targetMinutes - parseTimeToMinutes(b.bookingTime)) < SLOT_DURATION_MINUTES)
                .map((b) => String(b.tableId))
        );
        const activeIds = new Set(activeOrders.map((o) => String(o.tableId || "")).filter(Boolean));
        const activeNumbers = new Set(activeOrders.map((o) => String(o.tableNumber || "").toUpperCase().trim()).filter(Boolean));

        const available = tables.filter((t) => {
            const tid = String(t._id);
            if (bookedIds.has(tid)) return false;
            if (isNearNow) {
                if (t.status === "occupied" || activeIds.has(tid) || activeNumbers.has(String(t.tableNumber || "").toUpperCase().trim())) {
                    return false;
                }
            }
            return true;
        });

        const inLunch = targetMinutes >= LUNCH_SLOT_START && targetMinutes <= LUNCH_SLOT_END;
        const inDinner = targetMinutes >= DINNER_SLOT_START && targetMinutes <= DINNER_SLOT_END;

        return {
            mode: "slot_checked",
            dateLabel: `${parsedDate.info.weekday}, ${parsedDate.info.dateFormatted}`,
            timeLabel: parsedTime.formatted,
            guestCount: guests,
            inStandardSlot: inLunch || inDinner,
            slotWindow: inLunch ? "Ca trưa (10:00 – 13:30)" : inDinner ? "Ca tối (17:00 – 21:30)" : "Ngoài khung đặt bàn chuẩn (10:00–13:30 / 17:00–21:30)",
            availableCount: available.length,
            totalTablesMatched: tables.length,
            sampleTables: available.slice(0, 5).map((t) => ({
                tableNumber: t.tableNumber,
                capacity: t.capacity,
                location: t.location || "",
            })),
        };
    }

    // General live table capacity summary when no specific date/time provided
    const tables = await TableModel.find({
        status: { $ne: "maintenance" },
        isActive: { $ne: false },
    })
        .select("tableNumber capacity location status")
        .sort({ capacity: 1 })
        .lean();

    const availableNow = tables.filter((t) => t.status === "available");
    const capacities = tables.map((t) => t.capacity);
    return {
        mode: "summary",
        totalActiveTables: tables.length,
        availableNowCount: availableNow.length,
        minCapacity: capacities.length ? Math.min(...capacities) : 0,
        maxCapacity: capacities.length ? Math.max(...capacities) : 0,
        missingDate: !parsedDate?.info,
        missingTime: !parsedTime?.formatted,
        guestCount: guests,
    };
}

const BOOKING_STATUS_VI = {
    pending: "Chờ thanh toán cọc / xác nhận",
    confirmed: "Đã xác nhận giữ bàn",
    completed: "Đã hoàn thành",
    cancelled: "Đã hủy",
};

const ORDER_STATUS_VI = {
    active: "Đang phục vụ tại bàn",
    ending: "Chờ thanh toán",
    paid: "Đã thanh toán",
    cancelled: "Đã hủy",
};

const ITEM_STATUS_VI = {
    pending: "Chờ chế biến",
    cooking: "Bếp đang nấu",
    done: "Đã nấu xong",
    served: "Đã phục vụ",
};

async function lookupMyStatusTool(authUser) {
    if (!authUser?._id) {
        return { authenticated: false, bookings: [], tableOrders: [] };
    }

    const [bookings, tableOrders] = await Promise.all([
        BookingModel.find({ userId: authUser._id })
            .populate("tableId", "tableNumber capacity location")
            .select("tableId bookingDate bookingTime numberOfGuests status depositPaid depositAmount createdAt")
            .sort({ createdAt: -1 })
            .limit(3)
            .lean(),
        TableOrderModel.find({ userId: authUser._id })
            .select("tableNumber status total items.name items.quantity items.status createdAt")
            .sort({ createdAt: -1 })
            .limit(3)
            .lean(),
    ]);

    return {
        authenticated: true,
        userName: authUser.name || "Quý khách",
        bookings: bookings.map((b) => ({
            tableNumber: b.tableId?.tableNumber || "Chưa gán",
            date: new Date(b.bookingDate).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }),
            time: b.bookingTime,
            guests: b.numberOfGuests,
            status: BOOKING_STATUS_VI[b.status] || b.status,
            depositPaid: Boolean(b.depositPaid),
        })),
        tableOrders: tableOrders.map((o) => ({
            tableNumber: o.tableNumber,
            status: ORDER_STATUS_VI[o.status] || o.status,
            total: Number(o.total || 0),
            items: (o.items || []).slice(0, 6).map((it) => `${it.name} x${it.quantity} (${ITEM_STATUS_VI[it.status] || it.status})`),
        })),
    };
}

// ─── Run Planned DB Tools in Parallel ────────────────────────────────────────
export async function runChatTools(plan, text, { user = null, history = [], now = new Date(), timeContext = null, parsedDate = null, parsedTime = null, guestCount = null, lang = "vi" } = {}) {
    const tasks = [];
    const results = {};

    if (plan.tools.includes("menu_lookup")) {
        tasks.push(
            lookupMenuTool(text, {
                history,
                excludeSeen: plan.excludeSeen,
                priceMode: plan.priceMode,
                maxPrice: plan.maxPrice,
                lang,
            })
                .then((data) => {
                    results.menu = data;
                })
                .catch((err) => {
                    console.warn("[ChatTools] menu_lookup failed:", err?.message || err);
                })
        );
    }

    if (plan.tools.includes("voucher_lookup")) {
        tasks.push(
            lookupVouchersTool(now, lang)
                .then((data) => {
                    results.vouchers = data;
                })
                .catch((err) => {
                    console.warn("[ChatTools] voucher_lookup failed:", err?.message || err);
                })
        );
    }

    if (plan.tools.includes("table_availability")) {
        tasks.push(
            lookupTableAvailabilityTool({
                ctx: timeContext,
                parsedDate,
                parsedTime,
                guestCount,
            })
                .then((data) => {
                    results.tableAvailability = data;
                })
                .catch((err) => {
                    console.warn("[ChatTools] table_availability failed:", err?.message || err);
                })
        );
    }

    if (plan.tools.includes("my_status_lookup")) {
        tasks.push(
            lookupMyStatusTool(user)
                .then((data) => {
                    results.myStatus = data;
                })
                .catch((err) => {
                    console.warn("[ChatTools] my_status_lookup failed:", err?.message || err);
                })
        );
    }

    await Promise.all(tasks);
    return results;
}

export function extractProductSources(toolResults = {}) {
    const sources = [];
    const products = toolResults?.menu?.products;
    if (Array.isArray(products) && products.length > 0) {
        products.slice(0, 4).forEach((p) => {
            sources.push({
                type: "product",
                id: p.id,
                name: p.name,
                category: p.category,
                price: p.price,
                finalPrice: p.finalPrice,
                discount: p.discount,
                image: p.image,
                averageRating: p.averageRating,
                reviewCount: p.reviewCount,
                url: p.url,
            });
        });
    }

    // Compact quick-action CTA linking directly to existing RestoHub pages
    if (toolResults?.tableAvailability && toolResults.tableAvailability.mode !== "over_limit") {
        const ta = toolResults.tableAvailability;
        if (ta.mode === "summary" || (ta.mode === "slot_checked" && ta.availableCount > 0)) {
            sources.push({
                type: "action",
                id: "action-booking",
                label: "Đặt bàn ngay",
                sublabel: "Chọn bàn & giữ chỗ nhanh qua SePay",
                url: "/booking",
            });
        }
    } else if (toolResults?.myStatus) {
        if (toolResults.myStatus.authenticated) {
            sources.push({
                type: "action",
                id: "action-my-orders",
                label: "Xem đơn món & tiến độ",
                sublabel: "Theo dõi trạng thái chế biến trực tiếp",
                url: "/dashboard/my-orders",
            });
        } else {
            sources.push({
                type: "action",
                id: "action-login",
                label: "Đăng nhập tài khoản",
                sublabel: "Để xem lịch đặt bàn và đơn món của bạn",
                url: "/login",
            });
        }
    }

    return sources;
}

export function formatLiveToolContext(toolResults = {}) {
    const sections = [];

    if (toolResults.menu) {
        const { products, totalActive, cheapest, mostExpensive, maxPriceApplied } = toolResults.menu;
        if (products.length > 0) {
            const lines = products.map((p) => {
                const discountNote = p.discount > 0 ? ` (gốc ${formatVnd(p.price)}, giảm ${p.discount}%)` : "";
                const ratingNote = p.reviewCount > 0 ? ` | ★${p.averageRating}/5 (${p.reviewCount} đánh giá)` : "";
                return `- ${p.name} [${p.category}]: ${formatVnd(p.finalPrice)}${discountNote}${ratingNote}`;
            });
            const metaLine = [
                `Tổng món đang phục vụ: ${totalActive}`,
                cheapest ? `Món rẻ nhất toàn thực đơn: ${cheapest.name} (${formatVnd(cheapest.finalPrice)})` : null,
                mostExpensive ? `Món đắt nhất toàn thực đơn: ${mostExpensive.name} (${formatVnd(mostExpensive.finalPrice)})` : null,
                maxPriceApplied ? `Đã lọc theo ngân sách <= ${formatVnd(maxPriceApplied)}` : null,
            ]
                .filter(Boolean)
                .join(" | ");
            sections.push(`[THỰC ĐƠN LIVE TỪ MONGODB]\n${metaLine}\n${lines.join("\n")}`);
        } else {
            sections.push("[THỰC ĐƠN LIVE TỪ MONGODB]\nHiện chưa có món khả dụng khớp yêu cầu.");
        }
    }

    if (toolResults.vouchers) {
        const list = toolResults.vouchers.vouchers || [];
        if (list.length > 0) {
            const lines = list.map((v) => {
                const minNote = v.minOrderValue > 0 ? `, đơn tối thiểu ${formatVnd(v.minOrderValue)}` : "";
                const firstNote = v.isFirstTimeCustomer ? ", chỉ áp dụng khách lần đầu" : "";
                return `- Mã ${v.code}: ${v.name} — ${v.discountLabel}${minNote}${firstNote} (HSD: ${v.endDateFormatted})`;
            });
            sections.push(`[VOUCHER ĐANG HOẠT ĐỘNG TỪ MONGODB]\n${lines.join("\n")}`);
        } else {
            sections.push("[VOUCHER ĐANG HOẠT ĐỘNG TỪ MONGODB]\nHiện chưa có mã giảm giá nào đang áp dụng.");
        }
    }

    if (toolResults.tableAvailability) {
        const ta = toolResults.tableAvailability;
        if (ta.mode === "slot_checked") {
            const tableNames = ta.sampleTables.map((t) => `${t.tableNumber} (${t.capacity} chỗ${t.location ? `, ${t.location}` : ""})`).join("; ");
            sections.push(
                `[KIỂM TRA BÀN TRỐNG LIVE TỪ MONGODB]\nNgày giờ: ${ta.timeLabel}, ${ta.dateLabel} (${ta.slotWindow})${ta.guestCount ? ` | Số khách: ${ta.guestCount} người` : ""}\nKết quả: Còn ${ta.availableCount}/${ta.totalTablesMatched} bàn trống phù hợp.${tableNames ? ` Bàn gợi ý: ${tableNames}.` : ""}`
            );
        } else if (ta.mode === "summary") {
            sections.push(
                `[TÌNH TRẠNG BÀN LIVE TỪ MONGODB]\nTổng bàn hoạt động: ${ta.totalActiveTables} (trống ngay lúc này: ${ta.availableNowCount}, sức chứa ${ta.minCapacity}–${ta.maxCapacity} người/bàn).${ta.missingDate || ta.missingTime ? " Khách chưa nêu đủ ngày/giờ cụ thể -> hỏi thêm ngày, giờ và số khách để kiểm tra chính xác." : ""}`
            );
        } else if (ta.note) {
            sections.push(`[KIỂM TRA BÀN TRỐNG]\n${ta.note}`);
        }
    }

    if (toolResults.myStatus) {
        const st = toolResults.myStatus;
        if (!st.authenticated) {
            sections.push("[TRẠNG THÁI CÁ NHÂN]\nKhách chưa đăng nhập -> Nhắc nhẹ khách đăng nhập để kiểm tra lịch đặt bàn hoặc tiến độ đơn món của mình.");
        } else {
            const bLines = st.bookings.length
                ? st.bookings.map((b) => `- Đặt bàn ${b.tableNumber} lúc ${b.time} ngày ${b.date} (${b.guests} khách): ${b.status}${b.depositPaid ? " (đã cọc)" : " (chưa cọc)"}`)
                : ["- Chưa có lịch đặt bàn nào."];
            const oLines = st.tableOrders.length
                ? st.tableOrders.map((o) => `- Đơn bàn ${o.tableNumber} (${o.status}, tổng ${formatVnd(o.total)}): ${o.items.join(", ") || "chưa có món"}`)
                : ["- Chưa có đơn món tại bàn nào."];
            sections.push(`[TRẠNG THÁI CÁ NHÂN CỦA ${st.userName}]\nĐặt bàn gần nhất:\n${bLines.join("\n")}\nĐơn món gần nhất:\n${oLines.join("\n")}`);
        }
    }

    return sections.join("\n\n");
}

// ─── Smart Fallback when all Gemini models hit 429 / 503 / timeout ───────────
export function buildToolFallbackAnswer(toolResults = {}) {
    const blocks = [];

    if (toolResults.myStatus) {
        const st = toolResults.myStatus;
        if (!st.authenticated) {
            blocks.push("🔐 Bạn vui lòng đăng nhập tài khoản RestoHub để mình kiểm tra lịch đặt bàn và tiến độ đơn món giúp bạn nhé!");
        } else {
            const lines = [];
            if (st.bookings.length) {
                lines.push("📅 Lịch đặt bàn gần nhất của bạn:");
                st.bookings.forEach((b) => {
                    lines.push(`🔹 Bàn ${b.tableNumber} (${b.time} ngày ${b.date}, ${b.guests} khách): ${b.status}`);
                });
            }
            if (st.tableOrders.length) {
                lines.push("🍽️ Đơn món tại bàn gần nhất:");
                st.tableOrders.forEach((o) => {
                    lines.push(`🔹 Bàn ${o.tableNumber} — ${o.status} (${formatVnd(o.total)}): ${o.items.join(", ")}`);
                });
            }
            blocks.push(lines.length ? lines.join("\n") : "📋 Hiện bạn chưa có lịch đặt bàn hay đơn món nào trên hệ thống.");
        }
    }

    if (toolResults.tableAvailability) {
        const ta = toolResults.tableAvailability;
        if (ta.mode === "slot_checked") {
            if (ta.availableCount > 0) {
                const list = ta.sampleTables.map((t) => `${t.tableNumber} (${t.capacity} chỗ)`).join(", ");
                blocks.push(
                    `🪑 Khung giờ ${ta.timeLabel}, ${ta.dateLabel} hiện còn ${ta.availableCount} bàn trống phù hợp (${list}). Bạn có thể vào mục Đặt bàn trước và đặt cọc qua SePay (VietQR) để giữ chỗ ngay nhé!`
                );
            } else {
                blocks.push(
                    `⚠️ Rất tiếc, khung giờ ${ta.timeLabel}, ${ta.dateLabel} hiện đã kín bàn phù hợp. Bạn có thể chọn khung giờ lân cận hoặc bấm Kết nối với Quản lý để được hỗ trợ sắp xếp nhé!`
                );
            }
        } else if (ta.note) {
            blocks.push(`📅 ${ta.note}`);
        } else if (ta.mode === "summary") {
            blocks.push(
                `🪑 Hiện RestoHub có ${ta.availableNowCount}/${ta.totalActiveTables} bàn đang trống (sức chứa ${ta.minCapacity}–${ta.maxCapacity} người/bàn). Bạn cho mình biết ngày, giờ và số người dự kiến để kiểm tra chính xác nhé!`
            );
        }
    }

    if (toolResults.vouchers) {
        const list = toolResults.vouchers.vouchers || [];
        if (list.length) {
            const lines = ["🎁 Các mã ưu đãi đang áp dụng tại RestoHub:"];
            list.forEach((v) => {
                const minNote = v.minOrderValue > 0 ? ` (đơn từ ${formatVnd(v.minOrderValue)})` : "";
                lines.push(`🎟️ ${v.code}: ${v.discountLabel}${minNote} — HSD ${v.endDateFormatted}`);
            });
            blocks.push(lines.join("\n"));
        } else {
            blocks.push("🎁 Hiện tại chưa có mã voucher nào đang mở áp dụng.");
        }
    }

    if (toolResults.menu?.products?.length) {
        const lines = ["🍽️ Một số món đang phục vụ tại RestoHub:"];
        toolResults.menu.products.slice(0, 5).forEach((p) => {
            const ratingNote = p.reviewCount > 0 ? ` · ★ ${p.averageRating}` : "";
            lines.push(`🔹 ${p.name} (${p.category}) — ${formatVnd(p.finalPrice)}${ratingNote}`);
        });
        blocks.push(lines.join("\n"));
    }

    return blocks.length ? blocks.join("\n\n") : null;
}
