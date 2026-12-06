import { normalizeVietnamese, formatVnd, buildProductUrl } from "./chatTools.js";
import { localizeField } from "./i18nHelper.js";

export const ALLOWED_DIETARY_TAGS = [
    "vegetarian",
    "non_spicy",
    "no_seafood",
    "no_beef",
    "no_pork",
    "light_healthy",
];

export const ALLOWED_OCCASIONS = ["family", "couple", "date", "friends", "birthday", "business", "casual"];

const MEAT_RE = /\b(bo|thit bo|heo|thit heo|suon|ga|vit|thit|hai san|tom|cua|ghe|muc|ca|oc|ngao|so|hau|bach tuoc|beef|pork|chicken|duck|meat|ribs|seafood|shrimp|prawn|crab|squid|fish|salmon|oyster)\b/i;
const SEAFOOD_RE = /\b(hai san|tom|cua|ghe|muc|ca|oc|ngao|so|hau|bach tuoc|seafood|shrimp|prawn|crab|squid|fish|salmon|oyster|clam|mussel)\b/i;
const BEEF_RE = /\b(bo|thit bo|bap bo|duoi bo|beef|steak|brisket)\b/i;
const PORK_RE = /\b(heo|thit heo|suon|ba chi|gio heo|pork|ribs|bacon)\b/i;
const SPICY_RE = /\b(cay|sa te|ot|lau thai|tomyum|tom yum|tieu den|spicy|chili|chilli|hot pot|szechuan|kim chi|kimchi)\b/i;
const VEG_FRIENDLY_RE = /\b(chay|rau|nam|dau hu|dau phu|salad|goi chay|canh rau|trai cay|sinh to|tra|nuoc ep|ca phe|banh flan|che|kem|vegetarian|vegan|tofu|mushroom|vegetable|salad|fruit|tea|juice|coffee|dessert)\b/i;
const DRINK_OR_DESSERT_RE = /\b(do uong|thuc uong|nuoc|tra|ca phe|bia|sinh to|nuoc ep|soda|trang mieng|banh|kem|flan|che|trai cay|drink|beverage|tea|coffee|beer|juice|dessert|cake|ice cream)\b/i;
const APPETIZER_RE = /\b(khai vi|goi|salad|nem|cha gio|khoai tay|sup|soup|appetizer|starter|spring roll)\b/i;

export function validateMenuPlanInput(raw = {}) {
    const guestsNum = Number(raw.guests);
    if (!Number.isInteger(guestsNum) || guestsNum < 1 || guestsNum > 20) {
        return {
            error:
                raw.lang === "en"
                    ? "Number of guests must be an integer between 1 and 20."
                    : "Số lượng người ăn phải là số nguyên từ 1 đến 20 người.",
        };
    }

    const budgetNum = Number(raw.budget);
    if (!Number.isFinite(budgetNum) || budgetNum <= 0 || budgetNum > 100_000_000) {
        return {
            error:
                raw.lang === "en"
                    ? "Budget must be a valid positive amount (up to 100,000,000 VND)."
                    : "Ngân sách dự kiến phải là số dương hợp lệ (tối đa 100.000.000đ).",
        };
    }

    const dietaryInput = Array.isArray(raw.dietary) ? raw.dietary : [];
    const dietary = [...new Set(dietaryInput.filter((d) => ALLOWED_DIETARY_TAGS.includes(d)))];
    const occasion = ALLOWED_OCCASIONS.includes(raw.occasion) ? raw.occasion : "casual";
    const hardCap = raw.hardCap !== false; // default true so hard budget cap is respected unless disabled
    const customNote =
        typeof raw.customNote === "string" ? raw.customNote.trim().slice(0, 200) : "";
    const lang = raw.lang === "en" ? "en" : "vi";

    return {
        guests: guestsNum,
        budget: Math.round(budgetNum),
        dietary,
        occasion,
        hardCap,
        customNote,
        lang,
    };
}

export function computeProductFinalPrice(product) {
    const price = Math.max(0, Number(product?.price) || 0);
    const discount = Math.min(Math.max(Number(product?.discount) || 0, 0), 100);
    return discount > 0 ? Math.round(price * (1 - discount / 100)) : price;
}

export function normalizeCatalogProducts(products = [], lang = "vi") {
    return products
        .filter((p) => p && p.publish !== false && p.isDeleted !== true && p.status !== "out_of_stock")
        .map((p) => {
            const id = String(p._id || p.id);
            const price = Math.max(0, Number(p.price) || 0);
            const discount = Math.min(Math.max(Number(p.discount) || 0, 0), 100);
            const finalPrice = computeProductFinalPrice(p);
            const categoryObjs = Array.isArray(p.category) ? p.category : [];
            const categoryIds = categoryObjs.map((c) => String(c?._id || c)).filter(Boolean);
            const categoryLabel =
                categoryObjs
                    .map((c) => (typeof c === "object" ? localizeField(c, "name", lang) : ""))
                    .filter(Boolean)
                    .join(", ") || (lang === "en" ? "Menu" : "Thực đơn");
            const image = Array.isArray(p.image) ? p.image[0] || "" : p.image || "";
            const name = localizeField(p, "name", lang) || p.name;
            const description = localizeField(p, "description", lang) || p.description || "";
            const unit = localizeField(p, "unit", lang) || p.unit || "";

            const searchBlob = normalizeVietnamese(
                `${p.name || ""} ${p.description || ""} ${categoryObjs.map((c) => c?.name || "").join(" ")} ${p.i18n?.en?.name || ""} ${p.i18n?.en?.description || ""}`
            );

            let course = "main";
            if (DRINK_OR_DESSERT_RE.test(searchBlob)) course = "drink_dessert";
            else if (APPETIZER_RE.test(searchBlob)) course = "appetizer";

            return {
                id,
                name,
                rawName: p.name,
                category: categoryLabel,
                categoryIds,
                price,
                discount,
                finalPrice,
                description: String(description).replace(/\s+/g, " ").trim().slice(0, 140),
                unit,
                image,
                isFeatured: Boolean(p.isFeatured),
                course,
                searchBlob,
                url: buildProductUrl(p.name, id),
            };
        })
        .filter((p) => p.finalPrice > 0);
}

export function filterProductsByDietary(catalog = [], dietary = [], customNote = "") {
    const normNote = normalizeVietnamese(customNote);
    const excludeNoVeg = /\b(khong\s+rau|no\s+veg|khong\s+dau|khong\s+nam)\b/.test(normNote);

    return catalog.filter((item) => {
        const blob = item.searchBlob || "";
        if (dietary.includes("vegetarian")) {
            if (MEAT_RE.test(blob)) return false;
            // For strict vegetarian requests, require vegetarian/plant/drink/dessert cue
            if (!VEG_FRIENDLY_RE.test(blob) && item.course === "main") return false;
        }
        if (dietary.includes("no_seafood") && SEAFOOD_RE.test(blob)) return false;
        if (dietary.includes("no_beef") && BEEF_RE.test(blob)) return false;
        if (dietary.includes("no_pork") && PORK_RE.test(blob)) return false;
        if (dietary.includes("non_spicy") && SPICY_RE.test(blob)) return false;
        if (excludeNoVeg && /\b(rau|nam|dau|salad|vegetable|mushroom|tofu)\b/.test(blob)) return false;
        return true;
    });
}

export function computeBestVoucherForItems(vouchers = [], items = [], subtotal = 0, now = new Date()) {
    const safeSub = Math.max(0, Math.round(Number(subtotal) || 0));
    if (safeSub <= 0 || !Array.isArray(vouchers) || vouchers.length === 0) return null;

    const nowMs = new Date(now).getTime();
    let best = null;

    for (const v of vouchers) {
        if (!v || v.isActive !== true) continue;
        const startMs = new Date(v.startDate).getTime();
        const endMs = new Date(v.endDate).getTime();
        if (Number.isNaN(startMs) || Number.isNaN(endMs) || nowMs < startMs || nowMs > endMs) continue;

        const limit = v.usageLimit;
        if (limit !== null && limit !== undefined && limit >= 0 && Number(v.usageCount || 0) >= limit) {
            continue;
        }

        const minOrder = Math.max(0, Number(v.minOrderValue) || 0);
        if (safeSub < minOrder) continue;

        // Compute eligible subtotal when voucher is scoped to specific products/categories
        let eligibleSub = safeSub;
        if (v.applyForAllProducts === false) {
            const allowedProds = new Set((v.products || []).map(String));
            const allowedCats = new Set((v.categories || []).map(String));
            eligibleSub = items.reduce((acc, it) => {
                const matchProd = allowedProds.has(String(it.id));
                const matchCat = (it.categoryIds || []).some((cid) => allowedCats.has(String(cid)));
                return matchProd || matchCat ? acc + it.lineTotal : acc;
            }, 0);
            if (eligibleSub <= 0 || eligibleSub < minOrder) continue;
        }

        let discountAmount = 0;
        if (v.discountType === "percentage") {
            discountAmount = (eligibleSub * Math.max(0, Number(v.discountValue) || 0)) / 100;
            if (v.maxDiscount !== null && v.maxDiscount !== undefined) {
                discountAmount = Math.min(discountAmount, Math.max(0, Number(v.maxDiscount) || 0));
            }
        } else if (v.discountType === "fixed") {
            discountAmount = Math.max(0, Number(v.discountValue) || 0);
        }
        discountAmount = Math.round(Math.max(0, Math.min(discountAmount, safeSub)));
        if (discountAmount <= 0) continue;

        if (!best || discountAmount > best.discountAmount) {
            best = {
                code: v.code,
                name: v.name,
                i18n: v.i18n,
                discountType: v.discountType,
                discountValue: v.discountValue,
                minOrderValue: minOrder,
                maxDiscount: v.maxDiscount ?? null,
                isFirstTimeCustomer: Boolean(v.isFirstTimeCustomer),
                discountAmount,
            };
        }
    }

    return best;
}

/**
 * Deterministic server-side combo assembly & budget reconciliation.
 * If Gemini picks candidate IDs, we validate them strictly against live catalog;
 * otherwise (or if Gemini fails / 429) we assemble a balanced meal right on the server.
 * Guarantees 100% accurate arithmetic and strict adherence to `hardCap`.
 */
export function buildServerSideMenuPlan({
    products = [],
    vouchers = [],
    guests,
    budget,
    dietary = [],
    occasion = "casual",
    hardCap = true,
    customNote = "",
    aiPickedItems = null,
    lang = "vi",
    now = new Date(),
}) {
    const catalog = normalizeCatalogProducts(products, lang);
    const filtered = filterProductsByDietary(catalog, dietary, customNote);

    if (filtered.length === 0) {
        return {
            ok: false,
            reason: "NO_MATCHING_DISHES",
            message:
                lang === "en"
                    ? "No currently available dishes match all of your dietary requirements. Please relax one of the filters or connect with our Manager for custom preparation."
                    : "Hiện chưa tìm thấy món ăn đang phục vụ nào khớp hoàn toàn với tất cả ràng buộc khẩu vị của bạn. Bạn hãy thử bỏ bớt 1 điều kiện lọc hoặc bấm Kết nối Quản lý để bếp tư vấn riêng nhé!",
        };
    }

    const cheapestDish = [...filtered].sort((a, b) => a.finalPrice - b.finalPrice)[0];
    if (hardCap && budget < cheapestDish.finalPrice) {
        return {
            ok: false,
            reason: "BUDGET_TOO_LOW",
            minSuggestedBudget: cheapestDish.finalPrice,
            message:
                lang === "en"
                    ? `Your budget (${formatVnd(budget)}) is below our lowest-priced matching dish (${cheapestDish.name} — ${formatVnd(cheapestDish.finalPrice)}). Please increase your budget to at least ${formatVnd(cheapestDish.finalPrice)}.`
                    : `Ngân sách ${formatVnd(budget)} thấp hơn giá món phù hợp rẻ nhất hiện có (${cheapestDish.name} — ${formatVnd(cheapestDish.finalPrice)}). Bạn vui lòng điều chỉnh ngân sách tối thiểu từ ${formatVnd(cheapestDish.finalPrice)} trở lên nhé!`,
        };
    }

    const catalogMap = new Map(filtered.map((p) => [p.id, p]));
    const selectedMap = new Map(); // id -> { item, quantity }

    // 1. Seed from AI picks if provided & valid in filtered live catalog
    if (Array.isArray(aiPickedItems) && aiPickedItems.length > 0) {
        for (const pick of aiPickedItems) {
            const id = String(pick?.id || "");
            const prod = catalogMap.get(id);
            if (!prod) continue;
            const qty = Math.min(Math.max(Math.round(Number(pick?.quantity) || 1), 1), Math.max(guests, 4));
            if (selectedMap.has(id)) {
                selectedMap.get(id).quantity += qty;
            } else {
                selectedMap.set(id, { item: prod, quantity: qty });
            }
        }
    }

    // 2. Deterministic balanced fallback / top-up so meal fits guests & ~85–100% of budget
    const currentTotal = () =>
        Array.from(selectedMap.values()).reduce((sum, e) => sum + e.item.finalPrice * e.quantity, 0);

    const addItemIfFits = (prod, qty = 1, maxCeiling = budget) => {
        if (!prod) return false;
        const addedCost = prod.finalPrice * qty;
        if (hardCap && currentTotal() + addedCost > maxCeiling) return false;
        if (selectedMap.has(prod.id)) {
            selectedMap.get(prod.id).quantity += qty;
        } else {
            selectedMap.set(prod.id, { item: prod, quantity: qty });
        }
        return true;
    };

    const ceiling = hardCap ? budget : Math.round(budget * 1.08);

    if (selectedMap.size === 0) {
        const mains = filtered
            .filter((p) => p.course === "main")
            .sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured) || b.finalPrice - a.finalPrice);
        const appetizers = filtered
            .filter((p) => p.course === "appetizer")
            .sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured) || a.finalPrice - b.finalPrice);
        const drinksDesserts = filtered
            .filter((p) => p.course === "drink_dessert")
            .sort((a, b) => a.finalPrice - b.finalPrice);

        const targetDishVariety = Math.min(Math.max(Math.ceil(guests / 2) + 1, 2), 6);

        // Pick 1 appetizer if available & affordable
        for (const ap of appetizers) {
            if (addItemIfFits(ap, 1, ceiling)) break;
        }

        // Pick main dishes targeting balanced spend
        const mainPool = mains.length > 0 ? mains : filtered;
        for (const m of mainPool) {
            if (selectedMap.size >= targetDishVariety) break;
            if (selectedMap.has(m.id)) continue;
            addItemIfFits(m, 1, ceiling);
        }

        // Add drinks / desserts scaled lightly toward guest count if budget permits
        for (const dr of drinksDesserts) {
            if (selectedMap.size >= targetDishVariety + 2) break;
            if (selectedMap.has(dr.id)) continue;
            const remaining = ceiling - currentTotal();
            if (remaining < dr.finalPrice) continue;
            const fitQty = Math.min(guests, Math.max(1, Math.floor((remaining * 0.6) / dr.finalPrice)));
            addItemIfFits(dr, fitQty, ceiling);
            break;
        }

        // Top-up remaining budget (aim >= 80% of budget when possible)
        const ascending = [...filtered].sort((a, b) => b.finalPrice - a.finalPrice);
        for (const p of ascending) {
            if (currentTotal() >= budget * 0.85) break;
            if (selectedMap.has(p.id)) continue;
            if (selectedMap.size >= 7) break;
            addItemIfFits(p, 1, ceiling);
        }
        // If still well under budget, bump quantity of an existing dish up to guest scale
        if (currentTotal() < budget * 0.75 && selectedMap.size > 0) {
            const entries = Array.from(selectedMap.values()).sort((a, b) => b.item.finalPrice - a.item.finalPrice);
            for (const entry of entries) {
                while (
                    entry.quantity < Math.min(guests, 4) &&
                    currentTotal() + entry.item.finalPrice <= ceiling &&
                    currentTotal() < budget * 0.92
                ) {
                    entry.quantity += 1;
                }
            }
        }
    }

    // 3. Enforce HARD budget cap strictly (trim quantities / highest-cost items until subtotal <= budget)
    if (hardCap) {
        let guard = 0;
        while (currentTotal() > budget && selectedMap.size > 0 && guard < 100) {
            guard++;
            const entries = Array.from(selectedMap.values()).sort(
                (a, b) => b.item.finalPrice - a.item.finalPrice
            );
            const target = entries[0];
            if (target.quantity > 1) {
                target.quantity -= 1;
            } else {
                selectedMap.delete(target.item.id);
            }
        }
        // If trimming removed everything (e.g. AI picked only expensive dishes), add cheapest affordable dish
        if (selectedMap.size === 0 && cheapestDish.finalPrice <= budget) {
            selectedMap.set(cheapestDish.id, { item: cheapestDish, quantity: 1 });
        }
    }

    const items = Array.from(selectedMap.values()).map(({ item, quantity }) => ({
        id: item.id,
        name: item.name,
        category: item.category,
        categoryIds: item.categoryIds,
        price: item.price,
        discount: item.discount,
        finalPrice: item.finalPrice,
        quantity,
        lineTotal: item.finalPrice * quantity,
        image: item.image,
        unit: item.unit,
        url: item.url,
    }));

    const subtotal = items.reduce((sum, it) => sum + it.lineTotal, 0);
    const bestVoucher = computeBestVoucherForItems(vouchers, items, subtotal, now);
    const voucherDiscount = bestVoucher ? bestVoucher.discountAmount : 0;
    const finalTotal = Math.max(0, subtotal - voucherDiscount);
    const perGuest = Math.round(finalTotal / guests);

    const voucherObj = bestVoucher
        ? {
              code: bestVoucher.code,
              name: localizeField(bestVoucher, "name", lang) || bestVoucher.name,
              discountType: bestVoucher.discountType,
              discountValue: bestVoucher.discountValue,
              minOrderValue: bestVoucher.minOrderValue,
              maxDiscount: bestVoucher.maxDiscount,
              discountAmount: voucherDiscount,
              isFirstTimeCustomer: bestVoucher.isFirstTimeCustomer,
          }
        : null;

    const bookingSummaryNote = items
        .map((it) => `${it.name} x${it.quantity}`)
        .join(", ")
        .slice(0, 320);

    const sources = [
        ...items.slice(0, 4).map((it) => ({
            type: "product",
            id: it.id,
            name: it.name,
            category: it.category,
            price: it.price,
            finalPrice: it.finalPrice,
            discount: it.discount,
            quantity: it.quantity,
            image: it.image,
            url: it.url,
        })),
        {
            type: "action",
            id: "action-booking-plan",
            label: lang === "en" ? "Book a table with this menu" : "Đặt bàn ngay với thực đơn này",
            sublabel:
                lang === "en"
                    ? `${guests} guests · Est. ${formatVnd(finalTotal)}`
                    : `${guests} khách · Dự kiến ${formatVnd(finalTotal)}`,
            url: `/booking?guests=${Math.min(guests, 10)}&note=${encodeURIComponent(
                (lang === "en" ? "AI suggested menu: " : "Thực đơn AI gợi ý: ") + bookingSummaryNote
            )}`,
        },
    ];

    const dishLines = items.map(
        (it) =>
            `🔹 ${it.name} x${it.quantity} — ${formatVnd(it.finalPrice)}/${it.unit || (lang === "en" ? "item" : "phần")} = ${formatVnd(it.lineTotal)}`
    );

    const replyLines =
        lang === "en"
            ? [
                  `🍽️ AI Party Menu Suggestion for ${guests} guests (Budget: ${formatVnd(budget)}${hardCap ? ", strict cap" : ""}):`,
                  ...dishLines,
                  `🧾 Subtotal: ${formatVnd(subtotal)}`,
                  voucherObj
                      ? `🎁 Best Voucher (${voucherObj.code} — ${voucherObj.name}): -${formatVnd(voucherDiscount)}`
                      : `ℹ️ No extra voucher applies to this subtotal yet.`,
                  `💰 Estimated Total: ${formatVnd(finalTotal)} (~${formatVnd(perGuest)}/guest)`,
                  guests > 10
                      ? `📞 For groups over 10 guests, please click "Connect to Manager" to arrange a private party table.`
                      : `📅 Click the button below to reserve a table with this menu summary attached!`,
              ]
            : [
                  `🍽️ Gợi ý mâm ăn cho ${guests} người (Ngân sách: ${formatVnd(budget)}${hardCap ? " · giới hạn cứng" : ""}):`,
                  ...dishLines,
                  `🧾 Tạm tính: ${formatVnd(subtotal)}`,
                  voucherObj
                      ? `🎁 Voucher tối ưu nhất (${voucherObj.code} — ${voucherObj.name}): giảm ${formatVnd(voucherDiscount)}`
                      : `ℹ️ Hiện chưa có mã Voucher bổ sung nào đạt điều kiện cho mức tạm tính này.`,
                  `💰 Tổng dự kiến sau ưu đãi: ${formatVnd(finalTotal)} (~${formatVnd(perGuest)}/người)`,
                  guests > 10
                      ? `📞 Đoàn trên 10 khách vui lòng bấm "Kết nối Quản lý" để sắp xếp bàn tiệc riêng.`
                      : `📅 Bấm nút bên dưới để đặt bàn giữ chỗ ngay (đính kèm sẵn ghi chú thực đơn tham khảo)!`,
              ];

    return {
        ok: true,
        plan: {
            guests,
            budget,
            hardCap,
            occasion,
            dietary,
            items,
            subtotal,
            voucher: voucherObj,
            voucherDiscount,
            finalTotal,
            perGuest,
            bookingNote: bookingSummaryNote,
        },
        reply: replyLines.join("\n"),
        sources,
    };
}
