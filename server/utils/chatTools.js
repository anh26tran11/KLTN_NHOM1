import ProductModel from "../models/product.model.js";
import CategoryModel from "../models/category.model.js";
import SubCategoryModel from "../models/subCategory.model.js";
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
            isDefaultMenu: false,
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
        /\b(mon|thuc\s+don|menu|an\s+gi|an\s+no|no\s+bung|no\s+ne|chac\s+bung|doi\s+bung|qua\s+doi|an\s+vat|vui\s+mieng|an\s+choi|nham\s+nhi|lai\s+rai|an\s+nhau|do\s+nhau|an\s+nhe|lot\s+da|giai\s+khat|khat\s+nuoc|uong\s+gi|am\s+bung|thanh\s+dam|giai\s+nhiet|do\s+ngot|khoai\s+tay|do\s+uong|thuc\s+uong|nuoc|tra|ca\s+phe|bia|trang\s+mieng|banh|kem|flan|lau|nuong|com|mi|bun|pho|salad|soup|sup|goi|ga|bo|heo|suon|hai\s+san|tom|ca|muc|chay|kieng|healthy|cay|khong\s+cay|tre\s+em|di\s+ung|gia|bao\s+nhieu|re\s+nhat|dat\s+nhat|cao\s+nhat|thap\s+nhat|ban\s+chay|noi\s+bat|ngon|goi\s+y|tu\s+van|combo|nhom\s+\d+|di\s+\d+\s+nguoi|cho\s+\d+\s+nguoi|khai\s+vi|mon\s+chinh|them\s+mon|mon\s+khac)\b/.test(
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
    const isDefaultMenu = tools.length === 0;
    if (isDefaultMenu) {
        tools.push("menu_lookup");
    }

    return {
        tools,
        isDefaultMenu,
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
    // Descriptive / conversational intent words — never literal dish names
    "no", "ne", "chac", "bung", "doi", "bua", "chinh", "phu", "vui", "mieng",
    "vat", "choi", "nham", "nhi", "lai", "rai", "nhau", "moi", "nhe", "lot", "da", "nhap",
    "khat", "uong", "giai", "nhiet", "mat", "me", "thanh", "dam", "ngay", "beo", "kieng",
    "am", "nong", "hoi", "lanh", "troi", "mua", "de", "tieu", "ngot", "ngao",
    "tre", "nho", "be", "con", "lon", "tuoi", "nguoi", "nhom", "gia", "dinh", "tiec", "chung",
    "khac", "thich", "hop", "qua", "lam", "rat", "it", "nha", "roi", "chua", "xem", "thu",
    "chon", "dung", "hom", "nay", "mai", "toi", "trua", "sang", "chieu", "duoi", "tren",
    "khoang", "tu", "den", "bang", "de", "bi", "ma", "thi", "cai", "nay", "kia",
    "filling", "hearty", "hungry", "snack", "light", "bite", "food", "dish", "dishes",
    "eat", "eating", "want", "any", "some", "good", "best", "nice", "for", "with", "without",
    "kids", "child", "children", "mild", "warm", "fresh", "healthy", "spicy", "sweet", "drink", "drinks",
]);

function hasWholeTerm(normHaystack, normTerm) {
    if (!normHaystack || !normTerm) return false;
    return ` ${normHaystack} `.includes(` ${normTerm} `);
}

export function extractSearchTerms(normText) {
    const normalized = normalizeVietnamese(normText);
    const words = normalized
        .replace(/[./:-]/g, " ")
        .split(" ")
        .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
    const bigrams = [];
    for (let i = 0; i < words.length - 1; i++) {
        bigrams.push(`${words[i]} ${words[i + 1]}`);
    }
    return [...new Set([...bigrams, ...words])].slice(0, 12);
}

const MENU_INTENT_RULES = [
    {
        id: "filling",
        labelVi: "Khách muốn món ăn no / bữa chính chắc bụng (ưu tiên cơm, mì, lẩu, nướng — không gợi ý đồ uống/tráng miệng thay bữa chính)",
        re: /\b(?:an\s+no|no\s+bung|no\s+ne|chac\s+bung|doi\s+bung|qua\s+doi|doi\s+qua|bua\s+chinh|mon\s+chinh|an\s+chinh|an\s+com|hearty|filling|hungry|main\s+(?:dish|course)s?)\b/,
        preferredCatRe: /\b(?:mon\s+chinh|chinh|com\s+mi|mon\s+lau|mon\s+nuong|nuong\s+than|mon\s+hap|main)\b/,
        preferredDishRe: /\b(?:com|mi|bun|pho|lau|suon|nuong|bo|ga|thit|bbq|xao|chien|rice|noodle|hotpot|ribs|steak)\b/,
        avoidCatRe: /\b(?:do\s+uong|thuc\s+uong|trang\s+mieng|nuoc\s+ngot|bia|banh\s+kem|trai\s+cay|beverage|drink|dessert)\b/,
    },
    {
        id: "snack",
        labelVi: "Khách muốn món ăn vặt / ăn vui miệng / nhâm nhi / lai rai nhẹ nhàng (ưu tiên Nhâm Nhi, Khai vị nhẹ, Tráng miệng)",
        re: /\b(?:an\s+vat|vui\s+mieng|an\s+choi|nham\s+nhi|lai\s+rai|an\s+nhau|do\s+nhau|moi\s+nhau|an\s+nhe|lot\s+da|nham\s+nhap|khai\s+vi|mon\s+phu|snack|snacks|finger\s+food|light\s+bite|appetizer|starter)\b/,
        preferredCatRe: /\b(?:nham\s+nhi|kho\s+kho|khai\s+vi|goi\s+cuon|trang\s+mieng|banh\s+kem|trai\s+cay|sup\s+salad|appetizer|snack|dessert)\b/,
        preferredDishRe: /\b(?:khoai\s+tay|khoai|goi\s+cuon|nem|cha\s+gio|salad|flan|kem|trai\s+cay|sup|soup|banh|lac\s+rang|fries|spring\s+roll)\b/,
        boostExtraRe: /\b(?:nham\s+nhi|kho\s+kho|khoai\s+tay|goi\s+cuon|banh\s+flan|kem\s+trai\s+dua)\b/,
        avoidCatRe: /\b(?:mon\s+chinh|com\s+mi|mon\s+lau|do\s+uong|main)\b/,
        avoidDishRe: /\b(?:com\s+chien|mi\s+xao|lau\s+thai)\b/,
    },
    {
        id: "dessert",
        labelVi: "Khách muốn món tráng miệng / đồ ngọt mát lành",
        re: /\b(?:trang\s+mieng|do\s+ngot|an\s+ngot|ngot\s+ngao|banh\s+flan|flan|kem|trai\s+cay|hoa\s+qua|che|dessert|sweet)\b/,
        preferredCatRe: /\b(?:trang\s+mieng|banh\s+kem|trai\s+cay|dessert)\b/,
        preferredDishRe: /\b(?:flan|caramel|kem|trai\s+cay|banh|che|dua|xoai|dessert|cake|ice\s+cream|fruit)\b/,
        avoidCatRe: /\b(?:mon\s+chinh|khai\s+vi|nham\s+nhi|main|appetizer)\b/,
    },
    {
        id: "drink",
        labelVi: "Khách muốn đồ uống / thức uống giải khát",
        re: /\b(?:do\s+uong|thuc\s+uong|nuoc\s+uong|giai\s+khat|khat\s+nuoc|khat\s+qua|uong\s+gi|tra\s+dao|ca\s+phe|cafe|bia|nuoc\s+ngot|sinh\s+to|nuoc\s+ep|drink|drinks|beverage|thirsty)\b/,
        preferredCatRe: /\b(?:do\s+uong|thuc\s+uong|nuoc\s+ngot|tra|bia|beverage|drink)\b/,
        preferredDishRe: /\b(?:ca\s+phe|tra|bia|nuoc|sinh\s+to|soda|coffee|tea|beer|juice)\b/,
        avoidCatRe: /\b(?:mon\s+chinh|khai\s+vi|nham\s+nhi|trang\s+mieng|main|appetizer|dessert)\b/,
    },
    {
        id: "warm",
        labelVi: "Khách muốn món nóng hổi / ấm bụng / dễ tiêu",
        re: /\b(?:am\s+bung|nong\s+hoi|troi\s+lanh|troi\s+mua|de\s+tieu|mon\s+nuoc|lanh\s+lanh|warm|hot\s+soup|comfort\s+food)\b/,
        preferredCatRe: /\b(?:mon\s+lau|com\s+mi)\b/,
        preferredDishRe: /\b(?:sup|soup|lau|pho|bun|canh|am\s+bung|nong|hotpot)\b/,
        boostExtraRe: /\b(?:sup|soup|lau|am\s+bung)\b/,
        avoidCatRe: /\b(?:trang\s+mieng|do\s+uong|dessert|drink)\b/,
        avoidDishRe: /\b(?:salad|goi\s+cuon|kem|trai\s+cay|lanh)\b/,
    },
    {
        id: "fresh_healthy",
        labelVi: "Khách muốn món thanh đạm / tươi mát / ít béo / đỡ ngấy",
        re: /\b(?:thanh\s+dam|thanh\s+mat|giai\s+nhiet|mat\s+me|healthy|it\s+beo|an\s+kieng|giam\s+can|nhe\s+bung|khong\s+ngay|do\s+ngay|eat\s+clean|fresh|light)\b/,
        preferredCatRe: /\b(?:khai\s+vi|sup\s+salad|goi\s+cuon|trai\s+cay)\b/,
        preferredDishRe: /\b(?:salad|goi\s+cuon|sup|soup|trai\s+cay|tra\s+dao|uc\s+ga|rau|nam|hap|thanh\s+mat)\b/,
        avoidDishRe: /\b(?:suon\s+nuong|ran\s+gion|chien|bia)\b/,
    },
    {
        id: "kids_mild",
        labelVi: "Khách cần món không cay / dịu vị / phù hợp trẻ em hoặc người lớn tuổi",
        re: /\b(?:khong\s+cay|it\s+cay|dung\s+cay|tre\s+em|tre\s+nho|be\s+an|em\s+be|con\s+nho|nguoi\s+gia|nguoi\s+lon\s+tuoi|kids?|child(?:ren)?|non\s+spicy|mild)\b/,
        preferredDishRe: /\b(?:sup|soup|com\s+chien|mi\s+xao|khoai\s+tay|goi\s+cuon|suon\s+nuong|flan|kem|trai\s+cay|salad)\b/,
        avoidDishRe: /\b(?:chua\s+cay|lau\s+thai|cay|ot|sa\s+te|bia|ca\s+phe|coffee|beer|spicy)\b/,
        avoidPenalty: 28,
    },
    {
        id: "spicy",
        labelVi: "Khách thích món cay / chua cay đậm vị",
        re: /\b(?:chua\s+cay|cay\s+nong|mon\s+cay|an\s+cay|vi\s+cay|sa\s+te|spicy|chili)\b/,
        guard: (norm) => !/\b(?:khong|it|dung|bot|chong|non)\s+cay\b/.test(norm),
        preferredDishRe: /\b(?:lau\s+thai|chua\s+cay|cay|ot|sa\s+te|tieu|spicy)\b/,
        avoidCatRe: /\b(?:trang\s+mieng|do\s+uong|dessert|drink)\b/,
    },
    {
        id: "seafood",
        labelVi: "Khách muốn món hải sản (tôm, mực, ngao, cá...)",
        re: /\b(?:hai\s+san|tom|cua|ghe|muc|ngao|so|hau|bach\s+tuoc|seafood|shrimp|squid|crab)\b/,
        preferredDishRe: /\b(?:hai\s+san|tom|muc|ngao|ca\s+vien|cua|ghe|seafood|shrimp|squid)\b/,
    },
    {
        id: "meat_grill",
        labelVi: "Khách muốn món thịt / nướng BBQ",
        re: /\b(?:thit|suon|bbq|nuong|ga|bo|heo|grill|meat|ribs|chicken|beef|pork)\b/,
        preferredCatRe: /\b(?:mon\s+nuong|nuong\s+than)\b/,
        preferredDishRe: /\b(?:suon|bbq|nuong|uc\s+ga|thit|bo|heo|ga|ribs|chicken|beef|pork)\b/,
    },
    {
        id: "sharing",
        labelVi: "Khách đi nhóm / gia đình cần món chia sẻ chung",
        re: /\b(?:nhom\s+\d+|di\s+\d+\s+nguoi|cho\s+\d+\s+nguoi|gia\s+dinh|tiec|lien\s+hoan|tu\s+tap|an\s+chung|chia\s+se|group|family|sharing)\b/,
        preferredDishRe: /\b(?:lau|khong\s+lo|suon\s+nuong|thap\s+cam|dia\s+trai\s+cay|com\s+chien|mi\s+xao|goi\s+cuon|khoai\s+tay)\b/,
    },
];

export function detectMenuIntents(text) {
    const norm = normalizeVietnamese(text);
    if (!norm) return [];
    const matched = [];
    for (const rule of MENU_INTENT_RULES) {
        if (rule.guard && !rule.guard(norm)) continue;
        if (rule.re.test(norm)) {
            matched.push(rule);
        }
    }
    return matched;
}

export function rankMenuProducts(pool = [], text = "", { limit = 8 } = {}) {
    const normQuery = normalizeVietnamese(text);
    const intents = detectMenuIntents(normQuery);
    const terms = extractSearchTerms(normQuery);

    const scored = pool.map((p) => {
        const normName = normalizeVietnamese(p.name);
        const normCat = normalizeVietnamese(p.category);
        const normSubCat = normalizeVietnamese(p.subCategory || "");
        const normDesc = normalizeVietnamese(p.description || "");
        const catBlob = `${normCat} ${normSubCat}`.trim();
        const dishBlob = `${normName} ${normDesc}`.trim();
        const nameCatBlob = `${normName} ${catBlob}`.trim();

        let termScore = 0;
        for (const term of terms) {
            if (hasWholeTerm(normName, term)) termScore += 12;
            else if (hasWholeTerm(catBlob, term)) termScore += 8;
            else if (hasWholeTerm(normDesc, term)) termScore += 4;
        }

        let intentScore = 0;
        for (const intent of intents) {
            const penalty = intent.avoidPenalty || 14;
            if (intent.preferredCatRe && intent.preferredCatRe.test(catBlob)) intentScore += 14;
            if (intent.preferredDishRe && intent.preferredDishRe.test(dishBlob)) intentScore += 10;
            if (intent.boostExtraRe && intent.boostExtraRe.test(nameCatBlob)) intentScore += 10;
            if (intent.avoidCatRe && intent.avoidCatRe.test(catBlob)) intentScore -= penalty;
            if (intent.avoidDishRe && intent.avoidDishRe.test(dishBlob)) intentScore -= penalty;
        }

        const popularityBoost =
            (p.isFeatured ? 2 : 0) +
            (p.reviewCount > 0 ? Math.min(p.averageRating * 0.5, 2.5) : 0);

        return {
            item: p,
            termScore,
            intentScore,
            totalScore: termScore + intentScore + popularityBoost,
        };
    });

    scored.sort(
        (a, b) =>
            b.totalScore - a.totalScore ||
            b.intentScore - a.intentScore ||
            b.termScore - a.termScore ||
            b.item.reviewCount - a.item.reviewCount ||
            a.item.finalPrice - b.item.finalPrice
    );

    const hasIntentHit = intents.length > 0 && scored.some((s) => s.intentScore > 0);
    const hasTermHit = terms.length > 0 && scored.some((s) => s.termScore > 0);
    const noExactMatch = terms.length > 0 && intents.length === 0 && !hasTermHit;

    let picked;
    if (hasIntentHit) {
        const positives = scored.filter((s) => s.intentScore + s.termScore > 0);
        picked = (positives.length > 0 ? positives : scored).slice(0, limit);
    } else if (hasTermHit) {
        const hits = scored.filter((s) => s.termScore > 0);
        picked = (hits.length >= 3 ? hits : scored).slice(0, limit);
    } else {
        picked = scored.slice(0, limit);
    }

    return {
        products: picked.map((s) => s.item),
        intents: intents.map((i) => ({ id: i.id, labelVi: i.labelVi })),
        noExactMatch,
        unmatchedTerms: noExactMatch ? terms : [],
    };
}

function getRecentAssistantText(history = []) {
    return (Array.isArray(history) ? history : [])
        .filter((m) => m && (m.role === "model" || m.senderRole === "ai"))
        .slice(-6)
        .map((m) => m.text || m.content || "")
        .join(" ");
}

async function lookupMenuTool(text, { history = [], excludeSeen = false, priceMode = "relevance", maxPrice = null, lang = "vi" } = {}) {
    // Ensure Category & SubCategory models are registered before populate
    void CategoryModel;
    void SubCategoryModel;

    const products = await ProductModel.find({
        isDeleted: { $ne: true },
        publish: true,
        status: { $ne: "out_of_stock" },
    })
        .populate("category", "name i18n")
        .populate("subCategory", "name i18n")
        .select("name image category subCategory price discount description isFeatured preparationTime unit i18n")
        .lean();

    if (!products.length) {
        return { products: [], totalActive: 0, cheapest: null, mostExpensive: null, categories: [], intents: [], noExactMatch: false, unmatchedTerms: [] };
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
        const subCategoryNames = Array.isArray(p.subCategory)
            ? p.subCategory.map((s) => localizeField(s, "name", lang) || s?.name).filter(Boolean)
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
            subCategory: subCategoryNames.join(", "),
            price,
            finalPrice,
            discount,
            description: String(displayDesc).replace(/\s+/g, " ").trim().slice(0, 140),
            isFeatured: Boolean(p.isFeatured),
            preparationTime: p.preparationTime || 15,
            image,
            averageRating: review.averageRating,
            reviewCount: review.reviewCount,
            url: buildProductUrl(p.name, id),
        };
    });

    const categories = [...new Set(enriched.map((p) => p.category).filter(Boolean))];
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
    let intents = [];
    let noExactMatch = false;
    let unmatchedTerms = [];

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
        const ranked = rankMenuProducts(pool, text, { limit: 8 });
        selected = ranked.products;
        intents = ranked.intents;
        noExactMatch = ranked.noExactMatch;
        unmatchedTerms = ranked.unmatchedTerms;
    }

    return {
        products: selected,
        totalActive: enriched.length,
        categories,
        cheapest,
        mostExpensive,
        maxPriceApplied: maxPrice,
        intents,
        noExactMatch,
        unmatchedTerms,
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
        const {
            products,
            totalActive,
            categories = [],
            cheapest,
            mostExpensive,
            maxPriceApplied,
            intents = [],
            noExactMatch = false,
            unmatchedTerms = [],
        } = toolResults.menu;
        if (products.length > 0) {
            const lines = products.map((p) => {
                const catLabel = p.subCategory ? `${p.category} · ${p.subCategory}` : p.category;
                const discountNote = p.discount > 0 ? ` (gốc ${formatVnd(p.price)}, giảm ${p.discount}%)` : "";
                const ratingNote = p.reviewCount > 0 ? ` | ★${p.averageRating}/5 (${p.reviewCount} đánh giá)` : "";
                const descNote = p.description ? ` — ${p.description}` : "";
                return `- ${p.name} [${catLabel}]: ${formatVnd(p.finalPrice)}${discountNote}${ratingNote}${descNote}`;
            });
            const metaLine = [
                `Tổng món đang phục vụ: ${totalActive}`,
                categories.length ? `Nhóm món: ${categories.join(", ")}` : null,
                cheapest ? `Món rẻ nhất: ${cheapest.name} (${formatVnd(cheapest.finalPrice)})` : null,
                mostExpensive ? `Món đắt nhất: ${mostExpensive.name} (${formatVnd(mostExpensive.finalPrice)})` : null,
                maxPriceApplied ? `Đã lọc ngân sách <= ${formatVnd(maxPriceApplied)}` : null,
            ]
                .filter(Boolean)
                .join(" | ");
            const intentLine = intents.length
                ? `Ý định ẩm thực: ${intents.map((i) => i.labelVi).join("; ")}. (Tuyệt đối KHÔNG hiểu các từ mô tả như "no", "vui miệng", "vặt", "nhẹ", "ấm bụng" là tên món ăn.)`
                : null;
            const missLine = noExactMatch && unmatchedTerms.length
                ? `Lưu ý: Thực đơn hiện chưa có món khớp trực tiếp từ khóa "${unmatchedTerms.slice(0, 3).join(", ")}"; hãy lịch sự báo chưa có món đó và gợi ý các món phù hợp nhất trong danh sách bên dưới.`
                : null;
            const headerLines = [metaLine, intentLine, missLine].filter(Boolean).join("\n");
            sections.push(`[THỰC ĐƠN LIVE TỪ MONGODB]\n${headerLines}\n${lines.join("\n")}`);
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
