import KnowledgeDocModel from "../models/knowledgeDoc.model.js";
import { localizeField } from "./i18nHelper.js";

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
let cachedDocs = null;
let cacheExpiresAt = 0;

export const UNSAFE_HTML_RE =
    /<\s*(script|iframe|object|embed|style|svg|math|form|meta|link)\b|on[a-z]+\s*=|javascript\s*:/i;

export function hasUnsafeHtml(value) {
    return typeof value === "string" && UNSAFE_HTML_RE.test(value);
}

export function stripHtmlTags(value) {
    if (typeof value !== "string") return "";
    return value
        .replace(/<script[\s\S]*?<\/script>/gi, "")
        .replace(/<style[\s\S]*?<\/style>/gi, "")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

export function invalidateKnowledgeCache() {
    cachedDocs = null;
    cacheExpiresAt = 0;
}

export async function getActiveKnowledgeDocs({ forceRefresh = false } = {}) {
    const now = Date.now();
    if (!forceRefresh && cachedDocs !== null && now < cacheExpiresAt) {
        return cachedDocs;
    }

    const docs = await KnowledgeDocModel.find({
        isDeleted: { $ne: true },
        isActive: true,
    })
        .select("title slug category content keywords i18n priority updatedAt")
        .sort({ priority: -1, updatedAt: -1 })
        .limit(50)
        .lean();

    cachedDocs = docs;
    cacheExpiresAt = now + CACHE_TTL_MS;
    return docs;
}

function normStr(str) {
    return String(str || "")
        .toLowerCase()
        .replace(/đ/g, "d")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^\p{L}\p{N}\s]/gu, " ")
        .replace(/\s+/g, " ")
        .trim();
}

export function selectRelevantKnowledgeDocs(docs = [], queryText = "", maxDocs = 6) {
    if (!Array.isArray(docs) || docs.length === 0) return [];
    const normQuery = normStr(queryText);
    const tokens = normQuery.split(" ").filter((t) => t.length >= 2);

    const scored = docs.map((doc) => {
        const hay = normStr(
            `${doc.title || ""} ${doc.content || ""} ${(doc.keywords || []).join(" ")} ${doc.i18n?.en?.title || ""} ${doc.i18n?.en?.content || ""}`
        );
        let matchScore = 0;
        for (const tok of tokens) {
            if (hay.includes(tok)) matchScore += 3;
        }
        for (const kw of doc.keywords || []) {
            const nkw = normStr(kw);
            if (nkw && normQuery.includes(nkw)) matchScore += 8;
        }
        return {
            doc,
            matchScore,
            priority: Number(doc.priority || 5),
        };
    });

    scored.sort((a, b) => b.matchScore - a.matchScore || b.priority - a.priority);
    return scored.slice(0, maxDocs).map((s) => s.doc);
}

export function formatKnowledgeContextForPrompt(docs = [], lang = "vi", queryText = "") {
    const picked = selectRelevantKnowledgeDocs(docs, queryText, 6);
    if (picked.length === 0) return "";

    const lines = [];
    let charBudget = 2400;
    for (const doc of picked) {
        const title = localizeField(doc, "title", lang);
        const content = localizeField(doc, "content", lang);
        const entry = `- [${doc.category}] ${title}: ${content}`;
        if (entry.length > charBudget && lines.length > 0) break;
        lines.push(entry.slice(0, charBudget));
        charBudget -= entry.length;
        if (charBudget <= 120) break;
    }

    if (lines.length === 0) return "";
    return `[KHO TRI THỨC NHÀ HÀNG ĐANG KÍCH HOẠT]\n${lines.join("\n")}`;
}

export const DEFAULT_KNOWLEDGE_SEEDS = [
    {
        title: "Giờ mở cửa & Khung giờ đặt bàn RestoHub",
        slug: "gio-mo-cua-khung-gio-dat-ban",
        category: "policy",
        priority: 9,
        keywords: ["giờ mở cửa", "đóng cửa", "ca trưa", "ca tối", "opening hours"],
        content:
            "RestoHub mở cửa hàng ngày từ 08:00 đến 22:00 (giờ Việt Nam). Khung giờ đặt bàn trực tuyến gồm Ca Trưa (10:00 – 13:30) và Ca Tối (17:00 – 21:30). Quý khách vui lòng đặt trước ít nhất 15 phút và tối đa 60 ngày.",
        i18n: {
            en: {
                title: "Opening Hours & Online Reservation Windows",
                content:
                    "RestoHub is open daily from 08:00 to 22:00 (Vietnam Time, UTC+7). Online table reservation windows are Lunch (10:00 – 13:30) and Dinner (17:00 – 21:30). Please book at least 15 minutes and up to 60 days in advance.",
            },
        },
    },
    {
        title: "Chính sách đặt cọc 500.000đ & Hủy bàn",
        slug: "chinh-sach-dat-coc-va-huy-ban",
        category: "booking_guide",
        priority: 9,
        keywords: ["đặt cọc", "tiền cọc", "sepay", "vietqr", "hủy bàn", "deposit"],
        content:
            "Mỗi lượt đặt bàn trực tuyến áp dụng tiền cọc giữ chỗ 500.000 VNĐ thanh toán qua SePay VietQR trong vòng 15 phút (tự động hủy nếu quá hạn). Tiền cọc được khấu trừ 100% vào tổng hóa đơn khi dùng bữa tại nhà hàng. Đặt trực tuyến tối đa 10 khách/lần; đoàn trên 10 khách vui lòng kết nối Quản lý.",
        i18n: {
            en: {
                title: "500,000 VND Deposit & Cancellation Policy",
                content:
                    "Each online reservation requires a 500,000 VND deposit via SePay VietQR within 15 minutes (auto-cancelled if unpaid). The deposit is 100% deducted from your final bill when dining in. Online bookings support up to 10 guests; for larger parties, please connect with our Manager.",
            },
        },
    },
    {
        title: "Chính sách phục vụ tại chỗ (Dine-in) & Thanh toán",
        slug: "chinh-sach-phuc-vu-dine-in-thanh-toan",
        category: "faq",
        priority: 8,
        keywords: ["dine-in", "mang về", "giao hàng", "thanh toán", "tiền mặt", "delivery", "takeaway"],
        content:
            "RestoHub chỉ phục vụ ẩm thực trực tiếp tại chỗ (Dine-in), không hỗ trợ mang về hay giao hàng tận nơi. Khách gọi món trực tiếp khi đến nhà hàng và có thể thanh toán bằng tiền mặt tại quầy hoặc quét mã VietQR qua SePay (0% VAT).",
        i18n: {
            en: {
                title: "Dine-in Policy & Payment Methods",
                content:
                    "RestoHub exclusively offers Dine-in service and does not support takeaway or delivery. Guests order directly upon arrival and can pay by cash at the counter or via SePay VietQR bank transfer (0% VAT).",
            },
        },
    },
    {
        title: "Ưu đãi khách mới & Chia sẻ link theo dõi bàn",
        slug: "uu-dai-va-theo-doi-dat-ban-cong-khai",
        category: "promotion",
        priority: 7,
        keywords: ["voucher", "khuyến mãi", "theo dõi đặt bàn", "track", "chia sẻ"],
        content:
            "Khách hàng có thể sử dụng tính năng Gợi ý mâm/bàn tiệc AI để chọn combo vừa ngân sách và tự động tìm mã Voucher giảm lợi nhất. Sau khi đặt bàn, khách nhận được đường dẫn công khai /track/:code để chia sẻ cho bạn bè/gia đình theo dõi trạng thái bàn và tiến độ món mà không cần đăng nhập.",
        i18n: {
            en: {
                title: "Promotions & Public Booking Tracking Link",
                content:
                    "Use our AI Party Menu Planner to build a meal within your budget with the best applicable voucher automatically calculated. After booking, share your public /track/:code link with friends and family to view live booking and dish status without logging in.",
            },
        },
    },
];
