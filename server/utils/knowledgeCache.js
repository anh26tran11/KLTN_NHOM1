import KnowledgeDocModel from "../models/knowledgeDoc.model.js";
import { localizeField } from "./i18nHelper.js";

const CACHE_TTL_MS = 30 * 1000; // 30s so serverless instances pick up newly added docs quickly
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

const KB_STOP_WORDS = new Set([
    "co", "khong", "la", "gi", "nao", "nhung", "cac", "mot", "cho", "voi",
    "va", "hay", "hoac", "cua", "tai", "trong", "hien", "dang", "duoc",
    "toi", "minh", "ban", "em", "anh", "chi", "nha", "hang", "quan",
    "restohub", "mon", "an", "nhe", "giup", "xin", "hoi", "muon", "can",
]);

function hasWholePhrase(normHaystack, normPhrase) {
    if (!normHaystack || !normPhrase) return false;
    return ` ${normHaystack} `.includes(` ${normPhrase} `);
}

function scoreKnowledgeDocsByKeyword(docs = [], queryText = "") {
    if (!Array.isArray(docs) || docs.length === 0) return [];
    const normQuery = normStr(queryText);
    const tokens = normQuery
        .split(" ")
        .filter((t) => t.length >= 2 && !KB_STOP_WORDS.has(t));

    return docs.map((doc) => {
        const hay = normStr(
            `${doc.title || ""} ${doc.content || ""} ${(doc.keywords || []).join(" ")} ${doc.i18n?.en?.title || ""} ${doc.i18n?.en?.content || ""}`
        );
        let matchScore = 0;
        let keywordMatches = 0;
        for (const tok of tokens) {
            if (hasWholePhrase(hay, tok)) matchScore += 3;
        }
        for (const kw of doc.keywords || []) {
            const nkw = normStr(kw);
            if (nkw && hasWholePhrase(normQuery, nkw)) {
                matchScore += 10;
                keywordMatches += 1;
            }
        }
        return {
            doc,
            matchScore,
            keywordMatches,
            priority: Number(doc.priority || 5),
        };
    });
}

export function selectRelevantKnowledgeDocs(
    docs = [],
    queryText = "",
    maxDocs = 6,
    { requireKeywordMatch = false } = {}
) {
    const scored = scoreKnowledgeDocsByKeyword(docs, queryText);
    if (scored.length === 0) return [];

    const candidates = requireKeywordMatch ? scored.filter((s) => s.keywordMatches > 0) : scored;
    candidates.sort((a, b) => b.matchScore - a.matchScore || b.priority - a.priority);
    return candidates.slice(0, maxDocs).map((s) => s.doc);
}

const HYBRID_RRF_K = 60;
const HYBRID_VECTOR_WEIGHT = 1.2;
const HYBRID_KEYWORD_WEIGHT = 1.0;

function getDocKey(doc, fallbackIndex) {
    if (doc?._id !== undefined && doc?._id !== null) return String(doc._id);
    if (doc?.slug) return `slug:${doc.slug}`;
    return `idx:${fallbackIndex}`;
}

export function mergeHybridKnowledgeDocs(
    activeDocs = [],
    queryText = "",
    vectorHits = [],
    {
        maxDocs = 6,
        strongVectorThreshold = 0.58,
        minVectorMargin = 0.04,
    } = {}
) {
    if (!Array.isArray(activeDocs) || activeDocs.length === 0) {
        return { rankedDocs: [], matchedDoc: null, topDoc: null, vectorHitCount: 0 };
    }

    const activeIds = new Set();
    const docKeys = activeDocs.map((doc, idx) => {
        const key = getDocKey(doc, idx);
        activeIds.add(key);
        return key;
    });

    const kwScored = scoreKnowledgeDocsByKeyword(activeDocs, queryText).map((item, idx) => ({
        ...item,
        key: docKeys[idx],
    }));

    const kwRankMap = new Map();
    const kwMatched = kwScored
        .filter((item) => item.matchScore > 0)
        .sort((a, b) => b.matchScore - a.matchScore || b.priority - a.priority);
    kwMatched.forEach((item, idx) => {
        kwRankMap.set(item.key, idx + 1);
    });

    // Lọc kết quả Supabase theo danh sách bài đang bật (không bao giờ lấy bài đã tắt/xóa)
    const vecSimByKey = new Map();
    if (Array.isArray(vectorHits)) {
        for (const hit of vectorHits) {
            const mongoId = hit?.metadata?.mongoId ? String(hit.metadata.mongoId) : "";
            if (!mongoId || !activeIds.has(mongoId)) continue;
            const sim = Number(hit.similarity || 0);
            const prev = vecSimByKey.get(mongoId);
            if (prev === undefined || sim > prev) {
                vecSimByKey.set(mongoId, sim);
            }
        }
    }

    const sortedVecEntries = [...vecSimByKey.entries()].sort((a, b) => b[1] - a[1]);
    const vecRankMap = new Map();
    sortedVecEntries.forEach(([key], idx) => {
        vecRankMap.set(key, idx + 1);
    });
    const topVecSim = sortedVecEntries[0]?.[1] || 0;
    const secondVecSim = sortedVecEntries[1]?.[1] || 0;
    const hasClearVectorWinner =
        topVecSim >= strongVectorThreshold &&
        (topVecSim >= 0.74 || topVecSim - secondVecSim >= minVectorMargin);

    const combined = kwScored.map((item) => {
        const vecRank = vecRankMap.get(item.key);
        const kwRank = kwRankMap.get(item.key);
        const vectorSimilarity = vecSimByKey.get(item.key) || 0;
        const rrfScore =
            (vecRank ? HYBRID_VECTOR_WEIGHT / (HYBRID_RRF_K + vecRank) : 0) +
            (kwRank ? HYBRID_KEYWORD_WEIGHT / (HYBRID_RRF_K + kwRank) : 0);

        return {
            ...item,
            vectorSimilarity,
            rrfScore,
        };
    });

    // Độ liên quan (RRF) luôn đứng trước; độ ưu tiên (priority) chỉ phân thắng bại khi đồng hạng hoặc không có bài nào khớp
    combined.sort(
        (a, b) =>
            b.rrfScore - a.rrfScore ||
            b.vectorSimilarity - a.vectorSimilarity ||
            b.priority - a.priority
    );

    const rankedDocs = combined.slice(0, maxDocs).map((item) => item.doc);
    const matchedEntry =
        combined.find(
            (item) =>
                item.keywordMatches > 0 ||
                (hasClearVectorWinner && item.key === sortedVecEntries[0]?.[0])
        ) || null;
    const matchedDoc = matchedEntry ? matchedEntry.doc : null;
    const topDoc = matchedDoc || rankedDocs[0] || null;

    return {
        rankedDocs,
        matchedDoc,
        topDoc,
        vectorHitCount: vecSimByKey.size,
    };
}

export function formatKnowledgeDocsForPrompt(picked = [], lang = "vi") {
    if (!Array.isArray(picked) || picked.length === 0) return "";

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

export function formatKnowledgeContextForPrompt(docs = [], lang = "vi", queryText = "") {
    const picked = selectRelevantKnowledgeDocs(docs, queryText, 6);
    return formatKnowledgeDocsForPrompt(picked, lang);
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
    {
        title: "Tư vấn chọn món: Ăn no, Ăn vặt, Vui miệng & Nhâm nhi",
        slug: "tu-van-mon-an-no-an-vat-nham-nhi",
        category: "menu_guide",
        priority: 9,
        keywords: [
            "ăn no",
            "no bụng",
            "chắc bụng",
            "đói bụng",
            "ăn vặt",
            "vui miệng",
            "ăn chơi",
            "nhâm nhi",
            "lai rai",
            "ăn nhẹ",
            "snack",
            "filling",
        ],
        content:
            "Khi khách hỏi món ăn no / chắc bụng / bữa chính: ưu tiên tư vấn nhóm Món chính (như Cơm Chiên Hải Sản, Mì Xào Giòn Hải Sản, Sườn Nướng BBQ Khổng Lồ, Lẩu Thái Hải Sản Thập Cẩm), không gợi ý đồ uống hay tráng miệng thay bữa chính. Khi khách hỏi món ăn vặt / ăn vui miệng / nhâm nhi / lai rai / ăn nhẹ: ưu tiên nhóm Nhâm Nhi (Khoai Tây), Khai vị nhẹ (Gỏi Cuốn Tôm Thịt, Salad Ức Gà Áp Chảo) và Tráng miệng (Bánh Flan Caramel, Kem Trái Dừa, Đĩa Trái Cây). Luôn nêu giá chính xác theo dữ liệu thực đơn hiện có.",
        i18n: {
            en: {
                title: "Menu Guide: Filling Mains, Snacks & Light Bites",
                content:
                    "For guests asking for filling or hearty meals, prioritize Main Courses (Fried Rice, Crispy Stir-fried Noodles, Giant BBQ Ribs, Thai Seafood Hotpot). For snacks, light bites, or nibbles, recommend items from Nhâm Nhi / Snacks (French Fries), light Appetizers (Fresh Spring Rolls, Grilled Chicken Salad), and Desserts (Caramel Flan, Coconut Ice Cream, Fresh Fruit Platter). Always quote exact live menu prices.",
            },
        },
    },
    {
        title: "Tư vấn khẩu vị: Thanh đạm, Không cay cho trẻ em, Ấm bụng & Nhóm đông",
        slug: "tu-van-khau-vi-tre-em-nhom-dong-thanh-dam",
        category: "menu_guide",
        priority: 8,
        keywords: [
            "thanh đạm",
            "healthy",
            "ít béo",
            "giảm cân",
            "không cay",
            "trẻ em",
            "ấm bụng",
            "trời lạnh",
            "món cay",
            "nhóm đông",
            "gia đình",
            "kids",
            "spicy",
        ],
        content:
            "Khách thích thanh đạm / ít ngấy / healthy: gợi ý Salad Ức Gà Áp Chảo, Gỏi Cuốn Tôm Thịt, Soup Hải Sản Tóc Tiên và Đĩa Trái Cây. Khách muốn món ấm bụng / trời lạnh / dễ tiêu: gợi ý Soup Hải Sản Tóc Tiên hoặc Lẩu Thái Hải Sản. Khách đi cùng trẻ em hoặc ăn không cay: ưu tiên Soup Hải Sản, Cơm Chiên, Mì Xào Giòn, Khoai Tây, Gỏi Cuốn, Sườn Nướng BBQ mật ong, Bánh Flan, Kem Trái Dừa (tránh Lẩu Thái chua cay, bia và cà phê). Nhóm 3–10 người: kết hợp khai vị/nhâm nhi + món chia sẻ chủ lực (Lẩu Thái, Sườn BBQ, Cơm/Mì) + đồ uống/tráng miệng và kiểm tra mã Voucher phù hợp.",
        i18n: {
            en: {
                title: "Taste & Group Guide: Light/Healthy, Kid-Friendly, Warm & Sharing",
                content:
                    "For light/healthy preferences, suggest Grilled Chicken Salad, Fresh Spring Rolls, Seafood Soup, and Fresh Fruit. For warm comfort dishes, recommend Seafood Soup or Thai Seafood Hotpot. For children or non-spicy diners, recommend mild dishes like Seafood Soup, Fried Rice, Crispy Noodles, Fries, Spring Rolls, Honey BBQ Ribs, Caramel Flan, and Coconut Ice Cream (avoiding spicy Thai Hotpot, beer, and coffee). For groups of 3–10, pair starters with sharing mains and check active vouchers.",
            },
        },
    },
    {
        title: "Gợi ý kết hợp Đồ uống giải khát & Tráng miệng",
        slug: "goi-y-do-uong-va-trang-mieng",
        category: "menu_guide",
        priority: 7,
        keywords: [
            "đồ uống",
            "giải khát",
            "khát nước",
            "trà",
            "cà phê",
            "bia",
            "tráng miệng",
            "đồ ngọt",
            "kem",
            "bánh flan",
            "trái cây",
            "drinks",
            "dessert",
        ],
        content:
            "Đồ uống giải khát tại RestoHub gồm Trà Đào Sả Cam Tươi (thanh mát, rất hợp dùng kèm món chiên nướng để đỡ ngấy), Cà Phê Sữa Đá Sài Gòn (đậm vị Robusta pha phin) và Bia Heineken ướp lạnh (hợp lai rai cùng Sườn Nướng BBQ, Khoai Tây và Lẩu Thái). Tráng miệng nhẹ nhàng có Bánh Flan Caramel mịn béo, Kem Trái Dừa Côn Đảo mát lạnh và Đĩa Trái Cây Thập Cẩm Mùa Hè thích hợp chia sẻ cả bàn.",
        i18n: {
            en: {
                title: "Drinks & Desserts Pairing Guide",
                content:
                    "Refreshing beverages include Peach Lemongrass Orange Tea (ideal alongside grilled or fried mains), Saigon Iced Milk Coffee (traditional phin-brewed Robusta), and chilled Heineken Beer (great with BBQ Ribs, Fries, and Hotpot). Desserts include Caramel Flan, Con Dao Coconut Ice Cream, and Mixed Seasonal Fruit Platter for sharing.",
            },
        },
    },
];
