import crypto from "crypto";
import dotenv from "dotenv";
dotenv.config();
import { GoogleGenerativeAI } from "@google/generative-ai";
import SupportChat from "../models/supportChat.model.js";
import ProductModel from "../models/product.model.js";
import VoucherModel from "../models/voucher.model.js";
import CategoryModel from "../models/category.model.js";
import {
    isUuidV4,
    createRateLimiter,
    verifyAccessTokenUser,
    extractBearerToken,
    hashToken,
    safeEqual,
    getVietnamNowParts,
    getCookieOptions,
    handleControllerError,
} from "../utils/validation.js";
import { moderateChatMessage } from "../utils/contentModeration.js";
import {
    checkSecurityGuardrail,
    planChatTools,
    runChatTools,
    extractProductSources,
    formatLiveToolContext,
    buildToolFallbackAnswer,
} from "../utils/chatTools.js";
import {
    getActiveKnowledgeDocs,
    formatKnowledgeDocsForPrompt,
    mergeHybridKnowledgeDocs,
} from "../utils/knowledgeCache.js";
import { searchKnowledgeVectors } from "../services/vector.service.js";
import {
    validateMenuPlanInput,
    normalizeCatalogProducts,
    filterProductsByDietary,
    buildServerSideMenuPlan,
} from "../utils/menuPlanner.js";
import { localizeField } from "../utils/i18nHelper.js";

const RESTAURANT_OPEN_MINUTES = 8 * 60; // 08:00 (khớp booking.controller.js)
const RESTAURANT_CLOSE_MINUTES = 22 * 60; // 22:00
const LUNCH_SLOT_START = 10 * 60; // 10:00
const LUNCH_SLOT_END = 13 * 60 + 30; // 13:30
const DINNER_SLOT_START = 17 * 60; // 17:00
const DINNER_SLOT_END = 21 * 60 + 30; // 21:30
const VN_WEEKDAYS = [
    "Chủ Nhật",
    "Thứ Hai",
    "Thứ Ba",
    "Thứ Tư",
    "Thứ Năm",
    "Thứ Sáu",
    "Thứ Bảy",
];

const pad2 = (n) => String(n).padStart(2, "0");

function describeDayPeriod(hour) {
    if (hour >= 5 && hour < 11) return "sáng";
    if (hour >= 11 && hour < 14) return "trưa";
    if (hour >= 14 && hour < 18) return "chiều";
    if (hour >= 18 && hour < 22) return "tối";
    return "đêm";
}

function buildOffsetDayInfo(baseYear, baseMonth, baseDay, offsetDays) {
    // UTC noon arithmetic avoids DST/midnight rollover bugs while representing exact VN calendar days
    const d = new Date(Date.UTC(baseYear, baseMonth - 1, baseDay + offsetDays, 12, 0, 0));
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    const weekdayIdx = d.getUTCDay();
    return {
        offsetDays,
        year: y,
        month: m,
        day,
        weekdayIdx,
        weekday: VN_WEEKDAYS[weekdayIdx],
        isoDate: `${y}-${pad2(m)}-${pad2(day)}`,
        dateFormatted: `${pad2(day)}/${pad2(m)}/${y}`,
    };
}

export function getVietnamTimeContext(now = new Date()) {
    const { year, month, day, hour, minute, todayStr, nowMinutesVN } = getVietnamNowParts(now);
    const today = buildOffsetDayInfo(year, month, day, 0);
    const yesterday = buildOffsetDayInfo(year, month, day, -1);
    const tomorrow = buildOffsetDayInfo(year, month, day, 1);
    const dayAfterTomorrow = buildOffsetDayInfo(year, month, day, 2);
    const next7Days = Array.from({ length: 8 }, (_, i) => buildOffsetDayInfo(year, month, day, i));

    const isOpen = nowMinutesVN >= RESTAURANT_OPEN_MINUTES && nowMinutesVN < RESTAURANT_CLOSE_MINUTES;
    const minutesUntilClose = isOpen ? RESTAURANT_CLOSE_MINUTES - nowMinutesVN : 0;
    const minutesUntilOpen = isOpen
        ? 0
        : nowMinutesVN < RESTAURANT_OPEN_MINUTES
            ? RESTAURANT_OPEN_MINUTES - nowMinutesVN
            : 24 * 60 - nowMinutesVN + RESTAURANT_OPEN_MINUTES;

    return {
        year,
        month,
        day,
        hour,
        minute,
        isoDate: todayStr,
        nowMinutesVN,
        timeFormatted: `${pad2(hour)}:${pad2(minute)}`,
        period: describeDayPeriod(hour),
        today,
        yesterday,
        tomorrow,
        dayAfterTomorrow,
        next7Days,
        isOpen,
        minutesUntilClose,
        minutesUntilOpen,
        openTimeStr: "08:00",
        closeTimeStr: "22:00",
        lunchWindowStr: "10:00 – 13:30",
        dinnerWindowStr: "17:00 – 21:30",
    };
}

function formatDurationVN(totalMinutes) {
    const mins = Math.max(0, Math.round(totalMinutes));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h > 0 && m > 0) return `${h} giờ ${m} phút`;
    if (h > 0) return `${h} giờ`;
    return `${m} phút`;
}

export function buildDynamicSystemPrompt(now = new Date(), liveToolContext = "", lang = "vi", knowledgeContext = "") {
    const ctx = getVietnamTimeContext(now);
    const calendarLines = ctx.next7Days
        .map((d) => {
            const tag =
                d.offsetDays === 0
                    ? " (Hôm nay)"
                    : d.offsetDays === 1
                        ? " (Ngày mai)"
                        : d.offsetDays === 2
                            ? " (Ngày kia)"
                            : "";
            return `  + ${d.weekday}, ${d.dateFormatted}${tag}`;
        })
        .join("\n");

    const kbSection = knowledgeContext
        ? `\n\n${knowledgeContext}\n(Giữ đúng 100% ý chính, con số và quy định trong KHO TRI THỨC trên; hãy diễn đạt lại câu chữ tự nhiên, mềm mại, dễ nghe — không chép nguyên văn cộc lốc.)`
        : `\n\n[KHO TRI THỨC NHÀ HÀNG ĐANG KÍCH HOẠT]\n(Hiện chưa có tài liệu chính sách nào được kích hoạt.)`;

    const liveSection = liveToolContext
        ? `\n\nDỮ LIỆU THỰC TẾ TỪ HỆ THỐNG (BẮT BUỘC CHỈ DÙNG DỮ LIỆU NÀY, KHÔNG TỰ BỊA):\n${liveToolContext}`
        : "";

    const langRule =
        lang === "en"
            ? "\n\nLANGUAGE REQUIREMENT: The customer selected English (EN). Rewrite and express the facts in warm, natural, charming English matching the user's tone — never copy knowledge base text stiffly word-for-word (2–6 concise lines, no * or ** markdown). Keep all facts, prices in VND (e.g., 100,000 VND), and voucher codes exact."
            : "";

    return `${SYSTEM_PROMPT}

THỜI GIAN THỰC (UTC+7):
- Hiện tại: ${ctx.timeFormatted} (${ctx.period}), ${ctx.today.weekday} ${ctx.today.dateFormatted}.
- Lịch 7 ngày:
${calendarLines}${kbSection}${liveSection}${langRule}`;
}

function hasTimeOrScheduleIntent(text) {
    const lower = String(text || "").toLowerCase();
    return (
        /(hôm nay|hom nay|ngày mai|ngay mai|tối mai|toi mai|trưa mai|trua mai|sáng mai|sang mai|chiều mai|chieu mai|ngày kia|ngay kia|ngày mốt|ngay mot|hôm qua|hom qua|bây giờ|bay gio|hiện tại|hien tai|mấy giờ|may gio|thứ mấy|thu may|ngày bao nhiêu|ngay bao nhieu|ngày mấy|ngay may|tháng mấy|thang may|mở cửa|mo cua|đóng cửa|dong cua|giờ hoạt động|gio hoat dong|giờ phục vụ|gio phuc vu|giờ làm việc|gio lam viec|cuối tuần|cuoi tuan|tuần này|tuan nay|tuần sau|tuan sau|chủ nhật|chu nhat)/i.test(lower) ||
        /\bth[uứ]\s*(?:hai|ba|t[uư]|n[aă]m|s[aá]u|b[aả]y|[2-7])(?=$|[\s,.;:!?()\-/])/i.test(lower) ||
        /\b\d{1,2}\s*(?:h|gi[oờ]|:)\s*(?:\d{1,2}|r[uư][oỡ]i)?(?=$|[\s,.;:!?()\-/])/i.test(lower) ||
        /\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/.test(lower)
    );
}

function parseTargetDateFromText(lower, ctx) {
    if (/(hôm qua|hom qua)/.test(lower)) {
        return { info: ctx.yesterday, label: "hôm qua", isPast: true };
    }
    if (/(ngày kia|ngay kia|ngày mốt|ngay mot|tối kia|trưa kia|sáng kia|chiều kia)/.test(lower)) {
        return { info: ctx.dayAfterTomorrow, label: "ngày kia", isPast: false };
    }
    if (/(ngày mai|ngay mai|tối mai|toi mai|trưa mai|trua mai|sáng mai|sang mai|chiều mai|chieu mai|\bmai\b)/.test(lower)) {
        return { info: ctx.tomorrow, label: "ngày mai", isPast: false };
    }
    if (/(hôm nay|hom nay|tối nay|toi nay|trưa nay|trua nay|sáng nay|sang nay|chiều nay|chieu nay|đêm nay|dem nay)/.test(lower)) {
        return { info: ctx.today, label: "hôm nay", isPast: false };
    }

    const explicit = lower.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
    if (explicit) {
        const d = Number(explicit[1]);
        const m = Number(explicit[2]);
        let y = explicit[3] ? Number(explicit[3]) : ctx.year;
        if (y < 100) y += 2000;
        const candidate = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
        if (
            candidate.getUTCFullYear() !== y ||
            candidate.getUTCMonth() + 1 !== m ||
            candidate.getUTCDate() !== d
        ) {
            return { invalid: true, raw: explicit[0] };
        }
        const todayUtc = Date.UTC(ctx.year, ctx.month - 1, ctx.day, 12, 0, 0);
        const diffDays = Math.round((candidate.getTime() - todayUtc) / 86400000);
        return {
            info: buildOffsetDayInfo(ctx.year, ctx.month, ctx.day, diffDays),
            label: `${pad2(d)}/${pad2(m)}/${y}`,
            isPast: diffDays < 0,
        };
    }

    const weekdayPatterns = [
        { re: /(?:^|[\s,.;:!?()\-/])(?:ch[uủ]\s*nh[aậ]t|cn)(?=$|[\s,.;:!?()\-/])/, idx: 0 },
        { re: /(?:^|[\s,.;:!?()\-/])th[uứ]\s*(?:hai|2)(?=$|[\s,.;:!?()\-/])/, idx: 1 },
        { re: /(?:^|[\s,.;:!?()\-/])th[uứ]\s*(?:ba|3)(?=$|[\s,.;:!?()\-/])/, idx: 2 },
        { re: /(?:^|[\s,.;:!?()\-/])th[uứ]\s*(?:t[uư]|4)(?=$|[\s,.;:!?()\-/])/, idx: 3 },
        { re: /(?:^|[\s,.;:!?()\-/])th[uứ]\s*(?:n[aă]m|5)(?=$|[\s,.;:!?()\-/])/, idx: 4 },
        { re: /(?:^|[\s,.;:!?()\-/])th[uứ]\s*(?:s[aá]u|6)(?=$|[\s,.;:!?()\-/])/, idx: 5 },
        { re: /(?:^|[\s,.;:!?()\-/])th[uứ]\s*(?:b[aả]y|7)(?=$|[\s,.;:!?()\-/])/, idx: 6 },
    ];
    for (const wp of weekdayPatterns) {
        if (wp.re.test(lower)) {
            const isNextWeek = /(tuần sau|tuan sau)/.test(lower);
            let delta = (wp.idx - ctx.today.weekdayIdx + 7) % 7;
            if (isNextWeek) {
                const monOffsetToday = (ctx.today.weekdayIdx + 6) % 7;
                const monOffsetTarget = (wp.idx + 6) % 7;
                delta = 7 - monOffsetToday + monOffsetTarget;
            } else if (/(tới|toi)/.test(lower) && delta === 0) {
                delta = 7;
            }
            const info = buildOffsetDayInfo(ctx.year, ctx.month, ctx.day, delta);
            return { info, label: info.weekday, isPast: false };
        }
    }

    return null;
}

function parseTargetTimeFromText(lower) {
    const m = lower.match(/\b(\d{1,2})\s*(?:(gi[oờ]|h)|:)\s*(r[uư][oỡ]i|\d{1,2})?\s*(ph[uú]t)?\s*(s[aá]ng|tr[uư]a|chi[eề]u|t[oố]i|[đd][eê]m|am|pm)?(?=$|[\s,.;:!?()\-/])/);
    if (!m) {
        const hasPeriodOnly = /(s[aá]ng|tr[uư]a|chi[eề]u|t[oố]i|[đd][eê]m)/.exec(lower);
        return hasPeriodOnly ? { periodOnly: hasPeriodOnly[1] } : null;
    }

    const rawHour = Number(m[1]);
    const rawMinToken = m[3];
    const minute = rawMinToken
        ? (/^r/.test(rawMinToken) ? 30 : Number(rawMinToken))
        : 0;
    const isColon = !m[2];
    const cueAfter = m[5] || "";
    const cueAny =
        cueAfter ||
        (/(s[aá]ng|tr[uư]a|chi[eề]u|t[oố]i|[đd][eê]m)/.exec(lower)?.[1] || "");

    if (rawHour > 23 || minute > 59) {
        return { invalid: true, raw: m[0].trim() };
    }

    let hour = rawHour;
    if (/^(t[oố]i|chi[eề]u|pm)/.test(cueAny)) {
        if (hour >= 1 && hour <= 11) hour += 12;
    } else if (/^[đd][eê]m/.test(cueAny)) {
        if (hour >= 7 && hour <= 11) hour += 12;
        else if (hour === 12) hour = 0;
    } else if (/^tr[uư]a/.test(cueAny)) {
        if (hour >= 1 && hour <= 3) hour += 12;
    } else if (/^(s[aá]ng|am)/.test(cueAny)) {
        if (hour === 12) hour = 0;
    } else if (!isColon && rawHour >= 1 && rawHour <= 11) {
        // Explicit "7 giờ" without sáng/trưa/chiều/tối is ambiguous — ask instead of guessing
        return { ambiguous: true, rawHour, minute };
    }

    return {
        hour,
        minute,
        totalMinutes: hour * 60 + minute,
        formatted: `${pad2(hour)}:${pad2(minute)}`,
    };
}

export function answerDirectDateTimeQuery(text, now = new Date()) {
    const clean = String(text || "").trim();
    if (!clean) return null;
    const lower = clean.toLowerCase();
    const ctx = getVietnamTimeContext(now);

    // Let live DB lookup + Gemini handle menu, voucher, table availability, and personal order queries
    const asksLiveData =
        /(gợi ý|goi y|tư vấn|tu van|món chay|mon chay|món ăn|mon an|thực đơn|thuc don|menu|ăn gì|an gi|ăn no|an no|ăn vặt|an vat|vui miệng|vui mieng|nhâm nhi|nham nhi|ăn nhẹ|an nhe|đói bụng|doi bung|giải khát|giai khat|voucher|khuyến mãi|giảm giá|dị ứng|giá bao nhiêu|kỷ niệm|sinh nhật|thanh toán|sepay|mang về|giao hàng|còn bàn|con ban|bàn trống|ban trong|chỗ trống|cho trong|đơn của tôi|don cua toi|lịch đặt bàn|lich dat ban|trạng thái|trang thai)/i.test(
            lower
        );
    if (asksLiveData) return null;

    const isBookingIntent = /(đặt bàn|dat ban|giữ bàn|giu ban|giữ chỗ|giu cho|booking|book bàn|book ban)/i.test(lower);

    // 1. Booking inquiry containing time/date details
    if (isBookingIntent && hasTimeOrScheduleIntent(lower)) {
        const parsedDate = parseTargetDateFromText(lower, ctx);
        const parsedTime = parseTargetTimeFromText(lower);
        const guestMatch = lower.match(/\b(\d{1,2})\s*(?:người|nguoi|khách|khach|bạn|ban)\b/);
        const guestCount = guestMatch ? Number(guestMatch[1]) : null;

        if (parsedDate?.invalid) {
            return `⚠️ Ngày "${parsedDate.raw}" không hợp lệ trên lịch. Hiện tại là ${ctx.today.weekday}, ngày ${ctx.today.dateFormatted} (giờ Việt Nam). Bạn vui lòng cho mình biết lại ngày bạn muốn đặt bàn nhé!`;
        }
        if (parsedTime?.invalid) {
            return `⚠️ Giờ "${parsedTime.raw}" không hợp lệ. Nhà hàng hoạt động từ ${ctx.openTimeStr} – ${ctx.closeTimeStr} (khung đặt bàn trực tuyến: Ca trưa ${ctx.lunchWindowStr}, Ca tối ${ctx.dinnerWindowStr}). Bạn muốn đặt vào khung giờ nào ạ?`;
        }

        const headerNow = `🕒 Thời gian hiện tại: ${ctx.timeFormatted} (${ctx.period}), ${ctx.today.weekday} ngày ${ctx.today.dateFormatted} (UTC+7).\n🏪 Giờ hoạt động: ${ctx.openTimeStr} – ${ctx.closeTimeStr} hàng ngày (đặt bàn trực tuyến: Ca trưa ${ctx.lunchWindowStr} · Ca tối ${ctx.dinnerWindowStr}).`;

        if (parsedDate?.isPast) {
            return `${headerNow}\n\n⚠️ Ngày ${parsedDate.info.weekday}, ${parsedDate.info.dateFormatted} đã qua nên không thể đặt bàn. Bạn muốn chuyển sang đặt hôm nay (${ctx.today.dateFormatted}) hay ngày mai (${ctx.tomorrow.dateFormatted}) ạ?`;
        }

        if (parsedTime?.ambiguous) {
            const morningStr = `${pad2(parsedTime.rawHour)}:${pad2(parsedTime.minute)}`;
            const eveningStr = `${pad2(parsedTime.rawHour + 12)}:${pad2(parsedTime.minute)}`;
            const datePart = parsedDate
                ? `vào ${parsedDate.info.weekday}, ngày ${parsedDate.info.dateFormatted}`
                : "vào ngày nào";
            return `${headerNow}\n\n🤔 Bạn muốn đặt bàn ${datePart} lúc ${morningStr} sáng hay ${eveningStr} tối ạ?${!parsedDate ? ` Bạn cũng cho mình biết thêm ngày dự kiến (ví dụ hôm nay ${ctx.today.dateFormatted} hoặc ngày mai ${ctx.tomorrow.dateFormatted})` : ""}${!guestCount ? " và số lượng khách (tối đa 10 người/lần đặt trực tuyến)" : ""} để mình hỗ trợ chính xác nhé!`;
        }

        if (!parsedDate || !parsedTime || parsedTime.periodOnly) {
            const missing = [];
            if (!parsedDate) {
                missing.push(`ngày cụ thể (ví dụ hôm nay ${ctx.today.dateFormatted} hoặc ngày mai ${ctx.tomorrow.dateFormatted})`);
            }
            if (!parsedTime || parsedTime.periodOnly) {
                const hint = parsedTime?.periodOnly && /tr[uư]a/.test(parsedTime.periodOnly)
                    ? `Ca trưa ${ctx.lunchWindowStr}`
                    : parsedTime?.periodOnly && /t[oố]i|chi[eề]u/.test(parsedTime.periodOnly)
                        ? `Ca tối ${ctx.dinnerWindowStr}`
                        : `Ca trưa ${ctx.lunchWindowStr} hoặc Ca tối ${ctx.dinnerWindowStr}`;
                missing.push(`giờ cụ thể (gợi ý ${hint})`);
            }
            if (!guestCount) {
                missing.push("số lượng khách (tối đa 10 người/lần đặt trực tuyến)");
            }
            const knownParts = [];
            if (parsedDate) knownParts.push(`ngày ${parsedDate.info.weekday}, ${parsedDate.info.dateFormatted}`);
            if (parsedTime?.formatted) knownParts.push(`lúc ${parsedTime.formatted}`);
            else if (parsedTime?.periodOnly) knownParts.push(`buổi ${parsedTime.periodOnly}`);
            return `${headerNow}\n\n📅 Mình đã ghi nhận bạn muốn đặt bàn ${knownParts.join(" ")}.\n👉 Để hướng dẫn chính xác, bạn vui lòng bổ sung thêm: ${missing.join(", ")} nhé!`;
        }

        // Both date and time are concrete
        const isToday = parsedDate.info.isoDate === ctx.isoDate;
        if (isToday && parsedTime.totalMinutes <= ctx.nowMinutesVN) {
            return `${headerNow}\n\n⚠️ Khung giờ ${parsedTime.formatted} hôm nay (${ctx.today.dateFormatted}) đã qua so với giờ hiện tại (${ctx.timeFormatted}). Bạn muốn chọn khung giờ muộn hơn hôm nay hay chuyển sang ${parsedTime.formatted} ngày mai (${ctx.tomorrow.weekday}, ${ctx.tomorrow.dateFormatted}) ạ?`;
        }

        if (parsedTime.totalMinutes < RESTAURANT_OPEN_MINUTES || parsedTime.totalMinutes > RESTAURANT_CLOSE_MINUTES) {
            return `${headerNow}\n\n⚠️ Rất tiếc, ${parsedTime.formatted} (${parsedDate.info.weekday}, ${parsedDate.info.dateFormatted}) nằm ngoài giờ hoạt động của nhà hàng (${ctx.openTimeStr} – ${ctx.closeTimeStr}). Bạn vui lòng chọn khung giờ trong Ca trưa (${ctx.lunchWindowStr}) hoặc Ca tối (${ctx.dinnerWindowStr}) nhé!`;
        }

        const inLunch = parsedTime.totalMinutes >= LUNCH_SLOT_START && parsedTime.totalMinutes <= LUNCH_SLOT_END;
        const inDinner = parsedTime.totalMinutes >= DINNER_SLOT_START && parsedTime.totalMinutes <= DINNER_SLOT_END;
        const slotNote = inLunch
            ? "✅ Khung giờ này thuộc Ca trưa đặt bàn trực tuyến (10:00 – 13:30)."
            : inDinner
                ? "✅ Khung giờ này thuộc Ca tối đặt bàn trực tuyến (17:00 – 21:30)."
                : `💡 Nhà hàng mở cửa từ ${ctx.openTimeStr} – ${ctx.closeTimeStr}, tuy nhiên khung giờ đặt bàn trực tuyến chuẩn là Ca trưa (${ctx.lunchWindowStr}) và Ca tối (${ctx.dinnerWindowStr}). Bạn có thể chọn khung gần nhất trên trang Đặt bàn trước hoặc liên hệ Quản lý để được hỗ trợ.`;

        const guestLine = guestCount
            ? guestCount > 10
                ? `\n⚠️ Đoàn ${guestCount} khách vượt giới hạn đặt trực tuyến (tối đa 10 người/lần). Bạn hãy bấm "Kết nối với Quản lý" hoặc liên hệ hotline để sắp xếp bàn tiệc riêng nhé!`
                : `\n👥 Số lượng khách: ${guestCount} người (hợp lệ).`
            : "\n👉 Bạn dự kiến đi mấy người ạ? (Đặt trực tuyến tối đa 10 người/lần).";

        return `${headerNow}\n\n📅 Thời gian bạn muốn đặt bàn: ${parsedTime.formatted}, ${parsedDate.info.weekday} ngày ${parsedDate.info.dateFormatted}.\n${slotNote}${guestLine}\n\n📌 Cách hoàn tất đặt bàn:\n1. Vào mục "Đặt bàn trước" trên menu, chọn ngày ${parsedDate.info.dateFormatted}, giờ ${parsedTime.formatted} và chọn vị trí bàn phù hợp.\n2. Thanh toán tiền cọc qua SePay (VietQR) để xác nhận giữ chỗ.\n💡 Lưu ý: RestoHub chỉ nhận đặt bàn trước và phục vụ tại chỗ (không nhận gọi món trước, bạn sẽ gọi món khi đến nhà hàng).`;
    }

    // 2. Direct opening hours / "is it open right now?" queries
    const asksOpenStatus = /(còn mở cửa|con mo cua|đang mở cửa|dang mo cua|mở cửa chưa|mo cua chua|đóng cửa chưa|dong cua chua|có mở cửa không|co mo cua khong)/i.test(lower);
    const asksOpeningHours = /(giờ mở cửa|gio mo cua|giờ đóng cửa|gio dong cua|mấy giờ mở|may gio mo|mấy giờ đóng|may gio dong|giờ hoạt động|gio hoat dong|giờ phục vụ|gio phuc vu|giờ làm việc|gio lam viec)/i.test(lower);
    if (asksOpenStatus || asksOpeningHours) {
        const statusText = ctx.isOpen
            ? `✅ Hiện tại nhà hàng ĐANG MỞ CỬA (còn ${formatDurationVN(ctx.minutesUntilClose)} nữa đến giờ đóng cửa lúc ${ctx.closeTimeStr}).`
            : `🔴 Hiện tại nhà hàng ĐÃ ĐÓNG CỬA. Nhà hàng sẽ mở cửa lại lúc ${ctx.openTimeStr} ${ctx.nowMinutesVN >= RESTAURANT_CLOSE_MINUTES ? `ngày mai (${ctx.tomorrow.weekday}, ${ctx.tomorrow.dateFormatted})` : `hôm nay (${ctx.today.weekday}, ${ctx.today.dateFormatted})`}.`;
        return `🕒 Thời gian hiện tại: ${ctx.timeFormatted} (${ctx.period}), ${ctx.today.weekday}, ngày ${ctx.today.dateFormatted} (giờ Việt Nam, UTC+7).\n${statusText}\n\n⏰ Giờ hoạt động hàng ngày: ${ctx.openTimeStr} – ${ctx.closeTimeStr}.\n📅 Khung giờ đặt bàn trực tuyến:\n🔹 Ca trưa: ${ctx.lunchWindowStr}\n🔹 Ca tối: ${ctx.dinnerWindowStr}`;
    }

    // 3. Direct factual queries for current time / today / tomorrow / yesterday
    const parts = [];
    const asksNowTime = /(bây giờ.*mấy giờ|bay gio.*may gio|mấy giờ rồi|may gio roi|hiện tại.*mấy giờ|hien tai.*may gio|giờ hiện tại|gio hien tai|^mấy giờ\??$)/i.test(lower);
    const asksTodayWeekday = /(hôm nay|hom nay|bữa nay|bua nay).*(thứ mấy|thu may)/i.test(lower) || /^(thứ mấy|thu may)( rồi| vậy| nhỉ)?\??$/i.test(lower);
    const asksTodayDate = /(hôm nay|hom nay|bữa nay|bua nay).*(ngày bao nhiêu|ngay bao nhieu|ngày mấy|ngay may|mùng mấy|mung may|tháng mấy|thang may)/i.test(lower) || /^(ngày bao nhiêu|ngay bao nhieu|ngày mấy|ngay may)( rồi| vậy)?\??$/i.test(lower);
    const asksTomorrow = /(ngày mai|ngay mai).*(ngày bao nhiêu|ngay bao nhieu|ngày mấy|ngay may|thứ mấy|thu may)/i.test(lower);
    const asksDayAfter = /(ngày kia|ngay kia|ngày mốt|ngay mot).*(ngày bao nhiêu|ngay bao nhieu|ngày mấy|ngay may|thứ mấy|thu may)/i.test(lower);
    const asksYesterday = /(hôm qua|hom qua).*(ngày bao nhiêu|ngay bao nhieu|ngày mấy|ngay may|thứ mấy|thu may)/i.test(lower);

    if (asksNowTime) {
        parts.push(`⏰ Bây giờ là ${ctx.timeFormatted} (${ctx.period}), ${ctx.today.weekday}, ngày ${ctx.today.dateFormatted} (giờ Việt Nam, UTC+7).`);
    }
    if ((asksTodayWeekday || asksTodayDate) && !asksNowTime) {
        parts.push(`📅 Hôm nay là ${ctx.today.weekday}, ngày ${ctx.today.dateFormatted} (giờ Việt Nam, UTC+7).`);
    }
    if (asksTomorrow) {
        parts.push(`📅 Ngày mai là ${ctx.tomorrow.weekday}, ngày ${ctx.tomorrow.dateFormatted} (giờ Việt Nam, UTC+7).`);
    }
    if (asksDayAfter) {
        parts.push(`📅 Ngày kia là ${ctx.dayAfterTomorrow.weekday}, ngày ${ctx.dayAfterTomorrow.dateFormatted} (giờ Việt Nam, UTC+7).`);
    }
    if (asksYesterday) {
        parts.push(`📅 Hôm qua là ${ctx.yesterday.weekday}, ngày ${ctx.yesterday.dateFormatted} (giờ Việt Nam, UTC+7).`);
    }

    if (parts.length > 0) {
        return parts.join("\n");
    }

    return null;
}

// Dropped gemini-2.5-flash / gemini-2.0-flash (404 on v1beta); prioritize fast live models
const MODEL_FALLBACK_CHAIN = [
    "gemini-flash-lite-latest",
    "gemini-3.1-flash-lite",
    "gemini-flash-latest",
    "gemini-3.5-flash-lite",
];

const SYSTEM_PROMPT = `Bạn là trợ lý AI của nhà hàng RestoHub.

QUY TẮC BẮT BUỘC:
- CHÍNH SÁCH, QUY ĐỊNH & CÂU HỎI TRONG KHO TRI THỨC (giờ mở cửa, phục vụ tại chỗ/giao hàng/mang về, đặt bàn/đặt cọc/hủy bàn, thanh toán, theo dõi món, bãi đỗ xe, phòng riêng, ưu đãi đặc biệt hoặc câu hỏi riêng của quán...): CHỈ dùng ý chính và thông tin có trong mục KHO TRI THỨC NHÀ HÀNG ĐANG KÍCH HOẠT. Tuyệt đối không bịa thêm quy định, dịch vụ, tiện ích hay nhân sự (như bảo vệ, giữ xe miễn phí...) ngoài kho tri thức; nếu không có thông tin về điều khách hỏi, chỉ lịch sự báo hiện chưa có thông tin và gợi ý khách bấm "Chat quản lý" để được hỗ trợ trực tiếp.
- Chỉ sử dụng dữ liệu trong mục DỮ LIỆU THỰC TẾ TỪ HỆ THỐNG khi nêu tên món, giá, đánh giá, voucher, số bàn trống hay trạng thái đơn/đặt bàn. Không tự bịa món hoặc giá.
- Hiểu đúng ngữ nghĩa tự nhiên của khách hàng khi hỏi món: "ăn no / chắc bụng / đói bụng" nghĩa là muốn món chính ăn no (cơm, mì, lẩu, sườn nướng...), TUYỆT ĐỐI không hiểu "no" là tên món ăn; tương tự "ăn vui miệng / ăn vặt / nhâm nhi / lai rai" là món nhâm nhi, khai vị nhẹ hoặc tráng miệng (như khoai tây, gỏi cuốn, bánh flan, kem, trái cây); "ăn nhẹ / thanh đạm" là salad, gỏi cuốn, súp; "ấm bụng" là súp, lẩu; "cho trẻ em / không cay" là món dịu vị không cay.
- Khi có cả thực đơn và voucher cho câu hỏi nhóm/ngân sách, hãy nêu ngắn gọn tổng tạm tính và mã voucher giảm lợi nhất nếu đủ điều kiện đơn tối thiểu.
- Chỉ báo "nhà hàng chưa có món này" khi khách hỏi đích danh một tên món cụ thể không có trong dữ liệu (ví dụ phở bò, pizza); sau đó gợi ý món gần nhất có trong thực đơn.
- Nếu khách hỏi về thời gian mơ hồ hoặc thiếu ngày/giờ/số khách khi đặt bàn, hỏi lại nhẹ nhàng.
- Cách viết câu trả lời (QUAN TRỌNG): KHÔNG chép nguyên văn cộc lốc từ Kho tri thức hay danh sách dữ liệu. Hãy luôn viết lại bằng giọng điệu thân thiện, tự nhiên, duyên dáng và giàu cảm xúc phù hợp với sắc thái câu hỏi (vui vẻ, hóm hỉnh khi khách hỏi đùa/giao lưu; ấm áp, gợi vị giác khi tư vấn món cho gia đình, nhóm bạn, hẹn hò; rõ ràng, lịch sự khi giải đáp chính sách). Giữ chính xác tuyệt đối mọi ý chính, tên món, giá tiền, mã voucher, thời gian và điều kiện; chỉ gợi mở món ăn hoặc đặt bàn khi thực sự liên quan đến câu hỏi của khách.
- Trình bày mạch lạc (2–6 dòng), tiếng Việt tự nhiên, không rập khuôn.
- Không thêm mục "Nguồn dữ liệu" (giao diện tự hiển thị thẻ món ăn).
- Tuyệt đối không dùng ký tự * hoặc ** dưới mọi hình thức; dùng tối đa 1 emoji gọn đầu mỗi dòng.`;

// ─── Local FAQ — chỉ giữ chính sách tĩnh (món ăn, voucher, đơn hàng, bàn trống đi qua Live MongoDB Lookup)
const FAQ = [
    {
        id: "booking_how",
        keywords: ["cách đặt bàn", "cach dat ban", "làm sao đặt bàn", "lam sao dat ban", "làm sao để đặt bàn", "lam sao de dat ban", "hướng dẫn đặt bàn", "huong dan dat ban"],
        answer: "Để đặt bàn trước tại RestoHub:\n1. 📅 Chọn mục Đặt bàn trước trên thanh menu.\n2. 👥 Chọn ngày, khung giờ (Ca trưa 10:00–13:30 · Ca tối 17:00–21:30), số khách (tối đa 10 người) và chọn bàn.\n3. 💳 Thanh toán tiền cọc qua SePay (VietQR) để xác nhận giữ chỗ.\n💡 Lưu ý: RestoHub chỉ nhận đặt giữ bàn và phục vụ tại chỗ (gọi món trực tiếp khi đến nhà hàng)."
    },
    {
        keywords: ["gọi món", "goi mon", "quét qr tại bàn", "quet qr tai ban"],
        answer: "Tại RestoHub, chúng tôi phục vụ thực khách dùng bữa trực tiếp tại quán (Dine-in). Khi đến nhà hàng, nhân viên sẽ hướng dẫn bạn vào bàn và ghi món trực tiếp (nhà hàng không áp dụng quét mã QR gọi món tại bàn)."
    },
    {
        keywords: ["mang về", "takeaway", "giao hàng", "delivery", "ship"],
        answer: "RestoHub là nhà hàng phục vụ ẩm thực trực tiếp tại chỗ (Dine-in), hiện chưa hỗ trợ đặt món mang về (Takeaway) hoặc giao hàng tận nơi (Delivery). Rất hân hạnh được đón tiếp bạn tại nhà hàng!"
    },
    {
        keywords: ["thanh toán", "thanh toan", "chuyển khoản", "sepay", "tiền mặt", "vietqr"],
        answer: "RestoHub hỗ trợ 2 phương thức thanh toán:\n1. 💵 Tiền mặt trực tiếp tại quầy thu ngân.\n2. 💳 Chuyển khoản SePay (VietQR): quét mã QR tự động xác nhận tức thì."
    },
    {
        keywords: ["liên hệ", "hotline", "email nhà hàng", "số điện thoại nhà hàng"],
        answer: "Bạn có thể liên hệ RestoHub qua:\n📧 Email: support@restohub.vn\n⏰ Giờ hoạt động: 08:00 – 22:00 hàng ngày\nHoặc nhấn nút Kết nối với Quản lý ngay trên đầu khung chat để trao đổi trực tiếp!"
    }
];

function normalizeForFAQ(message) {
    if (typeof message !== "string") return "";
    return message
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, " ")
        .replace(/\s+/g, " ")
        .trim();
}

export function checkFAQ(message) {
    if (typeof message !== "string") return null;
    const lower = message.toLowerCase().trim();
    if (!lower) return null;
    if (hasTimeOrScheduleIntent(lower)) {
        return null;
    }

    // Never intercept live-data questions (menu, vouchers, personal status, table availability)
    // Use Unicode letter boundaries so "giao hàng" doesn't match "gia"
    if (/(?<![\p{L}])(?:còn bàn|con ban|bàn trống|ban trong|voucher|giảm giá|giam gia|khuyến mãi|khuyen mai|của tôi|cua toi|gần nhất|gan nhat|món|mon|thực đơn|thuc don|menu|giá|gia)(?![\p{L}])/iu.test(lower)) {
        return null;
    }

    const normalized = normalizeForFAQ(lower);
    if (!normalized) return null;

    const words = normalized.split(" ");
    if (words.length > 14) {
        return null;
    }

    const padded = ` ${normalized} `;
    const hasPhrase = (phrase) => padded.includes(` ${phrase} `);

    for (const item of FAQ) {
        const matched = item.keywords.some((kw) => hasPhrase(normalizeForFAQ(kw)));
        if (matched) return item.answer;
    }
    return null;
}

// ─── Shared bounded AI rate limiter (REST & Socket) ─────────────────────────
const aiRateLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 15,
    maxKeys: 5_000,
    message: "Vui lòng chờ vài giây trước khi gửi tin tiếp theo ⏳",
});

export function checkAiRateLimit(key) {
    if (process.env.DISABLE_RATE_LIMIT === "true") {
        return { allowed: true, retryAfterSec: 0 };
    }
    return aiRateLimiter.checkKey(String(key || "unknown"));
}

// ─── Shared SupportChat authorization helpers ───────────────────────────────
export function extractChatClientToken(req, conversationId) {
    const headerToken = req.headers?.["x-chat-token"];
    if (typeof headerToken === "string" && headerToken.trim()) {
        return headerToken.trim();
    }
    const perConvCookie = conversationId ? req.cookies?.[`chat_token_${conversationId}`] : null;
    if (typeof perConvCookie === "string" && perConvCookie.trim()) {
        return perConvCookie.trim();
    }
    const sharedCookie = req.cookies?.support_chat_token;
    if (typeof sharedCookie === "string" && sharedCookie.trim()) {
        return sharedCookie.trim();
    }
    const bodyToken = req.body?.clientToken;
    if (typeof bodyToken === "string" && bodyToken.trim()) {
        return bodyToken.trim();
    }
    return null;
}

export function canAccessSupportChat(chat, authUser, rawClientToken) {
    if (!chat) return false;
    if (authUser?.role === "MANAGER") return true;
    if (chat.customerId) {
        return Boolean(authUser && String(authUser._id) === String(chat.customerId));
    }
    if (chat.clientTokenHash) {
        return Boolean(
            typeof rawClientToken === "string" &&
            rawClientToken.length > 0 &&
            safeEqual(chat.clientTokenHash, hashToken(rawClientToken))
        );
    }
    return false;
}

export async function resolveOptionalRequestUser(req) {
    const token = extractBearerToken(req.headers?.authorization) || req.cookies?.accessToken;
    return verifyAccessTokenUser(token);
}

// ─── Lazy Gemini client cache & multi-key failover ──────────────────────────
const AI_REQUEST_TIMEOUT_MS = 12_000;
const genAICache = new Map();

export function getChatApiKeys(env = process.env) {
    const candidates = [
        {
            label: "chat",
            apiKey: typeof env?.GEMINI_CHAT_API_KEY === "string" ? env.GEMINI_CHAT_API_KEY.trim() : "",
        },
        {
            label: "default",
            apiKey: typeof env?.GEMINI_API_KEY === "string" ? env.GEMINI_API_KEY.trim() : "",
        },
    ];
    const seen = new Set();
    const keys = [];
    for (const item of candidates) {
        if (!item.apiKey || seen.has(item.apiKey)) continue;
        seen.add(item.apiKey);
        keys.push(item);
    }
    return keys;
}

function getGenAIClient(rawKey) {
    const apiKey = typeof rawKey === "string" ? rawKey.trim() : getChatApiKeys()[0]?.apiKey || "";
    if (!apiKey) {
        const err = new Error("Dịch vụ AI chưa được cấu hình");
        err.status = 503;
        err.code = "AI_NOT_CONFIGURED";
        throw err;
    }
    if (!genAICache.has(apiKey)) {
        genAICache.set(apiKey, new GoogleGenerativeAI(apiKey));
    }
    return genAICache.get(apiKey);
}

function withTimeout(promise, ms = AI_REQUEST_TIMEOUT_MS) {
    let timer;
    const guarded = Promise.resolve(promise);
    guarded.catch(() => {});
    return Promise.race([
        guarded,
        new Promise((_, reject) => {
            timer = setTimeout(() => {
                const err = new Error("AI request timed out");
                err.status = 503;
                reject(err);
            }, ms);
        }),
    ]).finally(() => clearTimeout(timer));
}

// ─── Gemini fallback chain ──────────────────────────────────────────────────
const SKIP_STATUSES = new Set([429, 404, 503]);

export function isInvalidApiKeyError(error) {
    if (!error) return false;
    const status = error.status;
    const rawMsg = typeof error.message === "string" ? error.message : "";
    return (
        status === 401 ||
        status === 403 ||
        /API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(rawMsg)
    );
}

function isModelNotFoundError(error) {
    if (!error) return false;
    if (error.status === 404) return true;
    const rawMsg = typeof error.message === "string" ? error.message : "";
    return rawMsg.includes("404") || rawMsg.includes("no longer available");
}

function shouldSkipError(error) {
    if (!error) return false;
    if (SKIP_STATUSES.has(error.status)) return true;
    if (typeof error.message === "string") {
        if (/404|503|429|high demand|no longer available|quota|resource_exhausted|timed out/i.test(error.message)) {
            return true;
        }
    }
    return false;
}

export async function runGeminiWithKeyFallback(
    invoke,
    { apiKeys = getChatApiKeys(), models = MODEL_FALLBACK_CHAIN, logPrefix = "[Chat]" } = {}
) {
    if (!apiKeys.length) {
        const err = new Error("Dịch vụ AI chưa được cấu hình");
        err.status = 503;
        err.code = "AI_NOT_CONFIGURED";
        throw err;
    }

    let lastError;
    const badKeys = new Set();

    for (const modelName of models) {
        for (const keyEntry of apiKeys) {
            if (badKeys.has(keyEntry.apiKey)) continue;
            try {
                return await invoke({ modelName, keyEntry });
            } catch (error) {
                lastError = error;
                if (error?.skipModel || isModelNotFoundError(error)) {
                    console.warn(`${logPrefix} Model ${modelName} unavailable (${error.status || error.message}), trying next model...`);
                    break;
                }
                if (isInvalidApiKeyError(error)) {
                    badKeys.add(keyEntry.apiKey);
                    console.warn(`${logPrefix} Key "${keyEntry.label}" rejected (auth error), trying next key...`);
                    continue;
                }
                if (shouldSkipError(error)) {
                    console.warn(`${logPrefix} Model ${modelName} on key "${keyEntry.label}" unavailable (${error.status || error.message}), trying next...`);
                    continue;
                }
                throw error;
            }
        }
    }
    throw lastError;
}

function formatGeminiHistory(history = []) {
    const valid = [];
    for (const msg of history) {
        if (!msg || !msg.text) continue;
        if (msg.senderRole === "system") continue;
        const role = (msg.role === "user" || msg.senderRole === "customer") ? "user" : "model";
        const last = valid[valid.length - 1];
        // Merge consecutive turns of the same role so Gemini SDK strictly alternates user <-> model
        if (last && last.role === role) {
            last.parts[0].text += `\n${msg.text}`;
        } else {
            valid.push({ role, parts: [{ text: msg.text }] });
        }
    }
    // Drop leading model messages because Gemini requires history to start with 'user'
    while (valid.length > 0 && valid[0].role !== "user") {
        valid.shift();
    }
    // Drop trailing user message because sendMessage() will send the current user turn
    while (valid.length > 0 && valid[valid.length - 1].role === "user") {
        valid.pop();
    }
    return valid;
}

/**
 * Làm sạch văn bản: Loại bỏ hoàn toàn dấu sao markdown (*) và thay bằng icon / định dạng sạch
 */
export function removeMarkdownAsterisks(text) {
    if (!text || typeof text !== "string") return text;

    return text
        // Chuyển gạch đầu dòng con (cấp 2) có dấu * thành icon
        .replace(/^[ \t]{2,}\*[ \t]+/gm, "   🔸 ")
        // Chuyển gạch đầu dòng cấp 1 có dấu * thành icon
        .replace(/^[ \t]*\*[ \t]+/gm, "🔹 ")
        // Xóa cặp ** (in đậm)
        .replace(/\*\*([^*]+)\*\*/g, "$1")
        // Xóa cặp * (in nghiêng)
        .replace(/\*([^*]+)\*/g, "$1")
        // Xóa mọi ký tự * còn sót lại
        .replace(/\*/g, "");
}

async function sendWithModelFallback(message, formattedHistory, now = new Date(), liveToolContext = "", lang = "vi", knowledgeContext = "") {
    const dynamicPrompt = buildDynamicSystemPrompt(now, liveToolContext, lang, knowledgeContext);
    return runGeminiWithKeyFallback(async ({ modelName, keyEntry }) => {
        const genAI = getGenAIClient(keyEntry.apiKey);
        const model = genAI.getGenerativeModel({
            model: modelName,
            systemInstruction: dynamicPrompt,
            generationConfig: { maxOutputTokens: 600, temperature: 0.65 },
        });
        const chat = model.startChat({ history: formattedHistory });
        const result = await withTimeout(chat.sendMessage(message), AI_REQUEST_TIMEOUT_MS);
        const usage = result.response.usageMetadata || {};
        console.log(`[Chat] Served by: ${modelName} (key:${keyEntry.label})`);
        return {
            text: result.response.text(),
            model: modelName,
            keyLabel: keyEntry.label,
            usage: {
                promptTokens: usage.promptTokenCount || 0,
                outputTokens: usage.candidatesTokenCount || 0,
                totalTokens: usage.totalTokenCount || 0,
            },
        };
    });
}

export function resolveLiveToolPayload({ matchedKbDoc = null, isDefaultMenu = false, toolResults = {} } = {}) {
    // Skip catch-all default menu when a KnowledgeDoc directly matched and the user didn't ask about food
    if (matchedKbDoc && isDefaultMenu) {
        return { liveToolContext: "", sources: [] };
    }
    return {
        liveToolContext: formatLiveToolContext(toolResults),
        sources: extractProductSources(toolResults),
    };
}

export function buildQuotaFallbackReply({
    matchedKbDoc = null,
    topKbDoc = null,
    toolResults = {},
    isDefaultMenu = false,
    sources = [],
    lang = "vi",
} = {}) {
    const toolFallback = buildToolFallbackAnswer(toolResults);
    const formatKb = (doc) =>
        `📘 ${localizeField(doc, "title", lang)}\n${localizeField(doc, "content", lang)}`;

    if (matchedKbDoc) {
        const kbBlock = formatKb(matchedKbDoc);
        // Drop catch-all default menu_lookup so keyword-matched KB policy isn't buried under unrelated dishes
        if (isDefaultMenu) {
            return { text: kbBlock, sources: [] };
        }
        return {
            text: toolFallback ? `${kbBlock}\n\n${toolFallback}` : kbBlock,
            sources,
        };
    }

    if (toolFallback) {
        return { text: toolFallback, sources };
    }

    if (topKbDoc) {
        return { text: formatKb(topKbDoc), sources };
    }

    return { text: null, sources };
}

/**
 * Pipeline lai 2 tầng nhẹ (chỉ 1 lượt LLM):
 * Tầng 0 (0ms, 0 quota): Guardrail bảo mật
 * Tầng 1 (~20ms, 0 LLM): Intent Router -> Live MongoDB Lookup (Menu/Voucher/Bàn trống/Đơn cá nhân) + KnowledgeDoc đang bật
 * Tầng 2 (1 lượt LLM): Gemini tổng hợp từ dữ liệu live + Kho tri thức động + Smart Fallback khi 429/503
 */
export async function generateAiReplyDetailed(message, history = [], options = {}) {
    const { now = new Date(), user = null, forceLlmFailure = false, lang = "vi" } = options;
    const safeLang = lang === "en" ? "en" : "vi";
    const text = String(message || "").trim();

    // Tầng 0a: Security & Prompt-Injection Guardrail (0ms, 0 token)
    const guard = checkSecurityGuardrail(text);
    if (guard.blocked) {
        console.log(`[Chat] Blocked by security guardrail (${guard.reason})`);
        return {
            text:
                safeLang === "en"
                    ? "I cannot assist with requests regarding security credentials, environment variables, API keys, database internals, source code, or bypassing access controls. I'd be happy to help with menu recommendations, vouchers, or table reservations!"
                    : guard.reply,
            sources: [],
            meta: {
                path: `guardrail:${guard.reason}`,
                tools: [],
                blocked: true,
                fallback: false,
                llmCalls: 0,
                dbLatencyMs: 0,
                llmLatencyMs: 0,
                usage: { promptTokens: 0, outputTokens: 0, totalTokens: 0 },
            },
        };
    }

    // Tầng 1: Truy xuất song song — KnowledgeDoc (RAM Cache + Supabase Vector timeout 1.5s) + Live MongoDB Tools
    const dbStart = Date.now();
    const ctx = getVietnamTimeContext(now);
    const lower = text.toLowerCase();
    const plan = planChatTools(text, { hasUser: Boolean(user?._id) });
    const parsedDate = plan.tools.includes("table_availability") ? parseTargetDateFromText(lower, ctx) : null;
    const parsedTime = plan.tools.includes("table_availability") ? parseTargetTimeFromText(lower) : null;
    const guestMatch = lower.match(/\b(\d{1,2})\s*(?:người|nguoi|khách|khach|bạn|ban|guests?|people)\b/);
    const guestCount = guestMatch ? Number(guestMatch[1]) : null;

    // Policies are managed exclusively through active KnowledgeDocs (never revive hardcoded FAQ/opening-hour fallbacks)
    const activeKbDocs = await getActiveKnowledgeDocs().catch(() => []);
    const [vectorHits, toolResults] = await Promise.all([
        activeKbDocs.length > 0
            ? searchKnowledgeVectors(text, {
                  matchThreshold: 0.55,
                  matchCount: 8,
                  timeoutMs: 3500,
              })
            : Promise.resolve([]),
        plan.tools.length
            ? runChatTools(plan, text, {
                  user,
                  history,
                  now,
                  timeContext: ctx,
                  parsedDate,
                  parsedTime,
                  guestCount,
                  lang: safeLang,
              })
            : Promise.resolve({}),
    ]);
    const dbLatencyMs = Date.now() - dbStart;

    const hybridKb = mergeHybridKnowledgeDocs(activeKbDocs, text, vectorHits, { maxDocs: 6 });
    const kbContext = formatKnowledgeDocsForPrompt(hybridKb.rankedDocs, safeLang);
    const matchedKbDoc = hybridKb.matchedDoc;
    const topKbDoc = hybridKb.topDoc;

    const { liveToolContext, sources } = resolveLiveToolPayload({
        matchedKbDoc,
        isDefaultMenu: Boolean(plan.isDefaultMenu),
        toolResults,
    });

    // Tầng 2: 1 lượt gọi Gemini tổng hợp từ dữ liệu live + KnowledgeDoc động + Smart Fallback khi 429/503
    const formattedHistory = formatGeminiHistory(history);
    const llmStart = Date.now();
    try {
        if (forceLlmFailure) {
            const simErr = new Error("Simulated 429 quota exceeded");
            simErr.status = 429;
            throw simErr;
        }
        const llmRes = await sendWithModelFallback(text, formattedHistory, now, liveToolContext, safeLang, kbContext);
        return {
            text: removeMarkdownAsterisks(llmRes.text),
            sources,
            meta: {
                path: `llm:${llmRes.model}`,
                keySlot: llmRes.keyLabel,
                tools: plan.tools,
                knowledgeDocsUsed: activeKbDocs.length,
                vectorHits: hybridKb.vectorHitCount,
                blocked: false,
                fallback: false,
                llmCalls: 1,
                dbLatencyMs,
                llmLatencyMs: Date.now() - llmStart,
                usage: llmRes.usage,
            },
        };
    } catch (error) {
        const isQuotaOrUnavailable =
            shouldSkipError(error) ||
            error?.code === "AI_NOT_CONFIGURED" ||
            /timed out|quota|429|503/i.test(String(error?.message || ""));
        const fallbackRes = isQuotaOrUnavailable
            ? buildQuotaFallbackReply({
                  matchedKbDoc,
                  topKbDoc,
                  toolResults,
                  isDefaultMenu: Boolean(plan.isDefaultMenu),
                  sources,
                  lang: safeLang,
              })
            : { text: null, sources };
        if (fallbackRes.text) {
            console.warn(`[Chat] LLM unavailable (${error?.status || error?.code || "err"}), served live DB/KB fallback`);
            return {
                text: removeMarkdownAsterisks(fallbackRes.text),
                sources: fallbackRes.sources,
                meta: {
                    path: "db_fallback",
                    tools: plan.tools,
                    knowledgeDocsUsed: activeKbDocs.length,
                    vectorHits: hybridKb.vectorHitCount,
                    blocked: false,
                    fallback: true,
                    llmCalls: 1,
                    dbLatencyMs,
                    llmLatencyMs: Date.now() - llmStart,
                    usage: { promptTokens: 0, outputTokens: 0, totalTokens: 0 },
                },
            };
        }
        throw error;
    }
}

/**
 * Wrapper tương thích ngược trả về chuỗi text thuần
 */
export async function generateAiReply(message, history = [], now = new Date(), user = null) {
    const result = await generateAiReplyDetailed(message, history, { now, user });
    return result.text;
}

async function persistAiTurn({
    conversationId,
    existingChat,
    authUser,
    resolvedName,
    userText,
    replyText,
    sources,
    clientTokenHash,
}) {
    const now = new Date();
    const safeReply = replyText.slice(0, 4000);
    const cleanSources = Array.isArray(sources) && sources.length > 0 ? sources.slice(0, 5) : undefined;
    const pair = [
        {
            sender: authUser ? String(authUser._id) : "guest",
            senderName: resolvedName,
            senderRole: "customer",
            text: userText.slice(0, 4000),
            createdAt: now,
        },
        {
            sender: "ai",
            senderName: "Trợ lý AI",
            senderRole: "ai",
            text: safeReply,
            ...(cleanSources ? { sources: cleanSources } : {}),
            createdAt: now,
        },
    ];

    if (existingChat) {
        return SupportChat.findOneAndUpdate(
            { conversationId, chatMode: "ai" },
            {
                $push: { messages: { $each: pair } },
                $set: { status: "open", lastMessage: safeReply.slice(0, 500), lastMessageAt: now },
            },
            { new: true }
        );
    }

    return SupportChat.create({
        conversationId,
        customerName: resolvedName,
        customerId: authUser ? String(authUser._id) : null,
        clientTokenHash: clientTokenHash || null,
        chatMode: "ai",
        messages: pair,
        lastMessage: safeReply.slice(0, 500),
        lastMessageAt: now,
    });
}

// ─── Controller ─────────────────────────────────────────────────────────────
export async function chatController(req, res) {
    try {
        const { message, history, conversationId, customerName, lang } = req.body || {};
        const safeLang = lang === "en" ? "en" : "vi";

        if (typeof message !== "string") {
            return res.status(400).json({
                message: "Tin nhắn phải là chuỗi ký tự hợp lệ",
                error: true,
                success: false,
            });
        }

        const text = message.trim();
        if (text.length === 0 || text.length > 1000) {
            return res.status(400).json({
                message: "Tin nhắn phải có độ dài từ 1 đến 1000 ký tự",
                error: true,
                success: false,
            });
        }

        const moderation = moderateChatMessage(text);
        if (!moderation.ok) {
            return res.status(400).json({
                message: moderation.message,
                code: "CONTENT_VIOLATION",
                maskedText: moderation.maskedText,
                error: true,
                success: false,
            });
        }

        const hasConvId =
            conversationId !== undefined && conversationId !== null && conversationId !== "";
        let convId = null;
        if (hasConvId) {
            if (!isUuidV4(conversationId)) {
                return res.status(400).json({
                    message: "Mã hội thoại không hợp lệ",
                    error: true,
                    success: false,
                });
            }
            convId = conversationId.trim();
        }

        const authUser = await resolveOptionalRequestUser(req);
        const rawClientToken = convId ? extractChatClientToken(req, convId) : null;

        let chat = null;
        if (convId) {
            chat = await SupportChat.findOne({ conversationId: convId }).select("+clientTokenHash");
            if (chat) {
                if (!canAccessSupportChat(chat, authUser, rawClientToken)) {
                    return res.status(403).json({
                        message: "Bạn không có quyền truy cập hội thoại này",
                        error: true,
                        success: false,
                    });
                }
                if (chat.chatMode === "manager") {
                    return res.json({
                        message: "Hội thoại đang ở chế độ Quản lý",
                        error: false,
                        success: true,
                        data: {
                            reply: "Yêu cầu của bạn đã được chuyển tới Quản lý. Vui lòng chờ phản hồi trong giây lát!",
                            chatMode: "manager",
                        },
                    });
                }
            }
        }

        // Ignore client-supplied history when loading an existing conversation
        let safeHistory = [];
        if (chat) {
            safeHistory = (chat.messages || []).slice(-16);
        } else if (history !== undefined) {
            if (!Array.isArray(history)) {
                return res.status(400).json({
                    message: "Lịch sử hội thoại phải là một mảng hợp lệ",
                    error: true,
                    success: false,
                });
            }
            for (const item of history.slice(-12)) {
                if (!item || typeof item !== "object" || typeof item.text !== "string") {
                    return res.status(400).json({
                        message: "Phần tử lịch sử hội thoại không hợp lệ",
                        error: true,
                        success: false,
                    });
                }
                if (item.role !== "user" && item.role !== "model") {
                    return res.status(400).json({
                        message: "Vai trò trong lịch sử hội thoại chỉ hỗ trợ 'user' hoặc 'model'",
                        error: true,
                        success: false,
                    });
                }
                const itemText = item.text.trim();
                if (itemText.length > 1000) {
                    return res.status(400).json({
                        message: "Nội dung tin nhắn trong lịch sử tối đa 1000 ký tự",
                        error: true,
                        success: false,
                    });
                }
                if (itemText.length > 0) {
                    safeHistory.push({ role: item.role, text: itemText });
                }
            }
        }

        const ip = req.ip || req.socket?.remoteAddress || "unknown";
        const rateCheck = checkAiRateLimit(`ip:${ip}`);
        if (!rateCheck.allowed) {
            res.setHeader("Retry-After", String(rateCheck.retryAfterSec));
            return res.status(429).json({
                message: "Vui lòng chờ vài giây trước khi gửi tin tiếp theo ⏳",
                error: true,
                success: false,
            });
        }

        const resolvedName = authUser?.name
            ? authUser.name.trim().slice(0, 120)
            : (typeof customerName === "string" && customerName.trim()
                ? customerName.trim().slice(0, 120)
                : "Khách");

        const newGuestToken = convId && !chat && !authUser
            ? crypto.randomBytes(24).toString("hex")
            : null;
        const newGuestTokenHash = newGuestToken ? hashToken(newGuestToken) : null;

        // Dùng chung pipeline lai (Guardrail -> KnowledgeDoc -> Live MongoDB Lookup -> 1-call Gemini + Fallback)
        const aiResult = await generateAiReplyDetailed(text, safeHistory, { user: authUser, lang: safeLang });
        const responseText = aiResult.text;

        if (convId) {
            await persistAiTurn({
                conversationId: convId,
                existingChat: chat,
                authUser,
                resolvedName,
                userText: text,
                replyText: responseText,
                sources: aiResult.sources,
                clientTokenHash: newGuestTokenHash,
            });
            if (newGuestToken) {
                res.cookie(`chat_token_${convId}`, newGuestToken, getCookieOptions(7 * 86400 * 1000));
            }
        }

        return res.json({
            message: "Thành công",
            error: false,
            success: true,
            data: {
                reply: responseText,
                sources: aiResult.sources || [],
                fallback: Boolean(aiResult.meta?.fallback),
                chatMode: "ai",
            },
        });
    } catch (error) {
        const status = error?.status;
        const rawMsg = typeof error?.message === "string" ? error.message : "";
        const isInvalidKey = isInvalidApiKeyError(error);
        console.error("[Chat] AI error:", status || error?.code || "ERR", isInvalidKey ? "API_KEY_OR_AUTH_ERROR" : rawMsg.slice(0, 200));

        if (error?.code === "AI_NOT_CONFIGURED" || status === 503 || isInvalidKey) {
            return res.status(503).json({
                message: "Dịch vụ AI tạm thời không khả dụng. Vui lòng thử lại sau.",
                error: true,
                success: false,
            });
        }

        if (status === 429) {
            return res.status(429).json({
                message: "AI đang bận, vui lòng thử lại sau vài phút! ⏳",
                error: true,
                success: false,
            });
        }

        return handleControllerError(res, error, "Lỗi kết nối AI. Vui lòng thử lại sau.");
    }
}

// ─── Feature 1 (PB22 / US22): AI Party / Budget Menu Planner ────────────────
async function pickDishesWithGemini(candidates, { guests, budget, dietary, occasion, hardCap, customNote }) {
    try {
        const menuList = candidates
            .slice(0, 35)
            .map((c) => `${c.id} | ${c.name} [${c.course}] | ${c.finalPrice} VND`)
            .join("\n");

        const prompt = `Select a balanced restaurant meal combo for ${guests} guests, occasion: ${occasion}, target budget: ${budget} VND (${hardCap ? "STRICTLY <= budget" : "approx budget"}), dietary: ${dietary.join(", ") || "none"}, note: ${customNote || "none"}.
ONLY pick IDs from the list below. Return ONLY valid JSON array: [{"id":"<exact_id>","quantity":1}]. Aim for 85-100% of budget, balanced starter/main/drink if available.
AVAILABLE MENU:
${menuList}`;

        return await runGeminiWithKeyFallback(
            async ({ modelName, keyEntry }) => {
                const genAI = getGenAIClient(keyEntry.apiKey);
                const model = genAI.getGenerativeModel({
                    model: modelName,
                    generationConfig: { maxOutputTokens: 320, temperature: 0.25 },
                });
                const res = await withTimeout(model.generateContent(prompt), 9_000);
                const raw = res.response.text() || "";
                const jsonMatch = raw.match(/\[[\s\S]*\]/);
                if (!jsonMatch) {
                    throw Object.assign(new Error("Invalid JSON array from model"), { skipModel: true });
                }
                const parsed = JSON.parse(jsonMatch[0]);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    return { items: parsed, usedLlm: true, model: modelName };
                }
                throw Object.assign(new Error("Empty JSON array from model"), { skipModel: true });
            },
            { logPrefix: "[MenuPlanner]" }
        );
    } catch {
        // Fallback to deterministic server planner if Gemini key missing or unavailable
    }
    return { items: null, usedLlm: false, model: null };
}

export async function planMenuController(req, res) {
    try {
        const validated = validateMenuPlanInput(req.body || {});
        if (validated.error) {
            return res.status(400).json({
                message: validated.error,
                error: true,
                success: false,
            });
        }

        if (validated.customNote) {
            const mod = moderateChatMessage(validated.customNote);
            if (!mod.ok) {
                return res.status(400).json({
                    message: mod.message,
                    code: "CONTENT_VIOLATION",
                    maskedText: mod.maskedText,
                    error: true,
                    success: false,
                });
            }
        }

        const ip = req.ip || req.socket?.remoteAddress || "unknown";
        const rateCheck = checkAiRateLimit(`plan:${ip}`);
        if (!rateCheck.allowed) {
            res.setHeader("Retry-After", String(rateCheck.retryAfterSec));
            return res.status(429).json({
                message:
                    validated.lang === "en"
                        ? "Please wait a few seconds before creating another menu plan."
                        : "Vui lòng chờ vài giây trước khi tạo thực đơn mới ⏳",
                error: true,
                success: false,
            });
        }

        const { conversationId, customerName } = req.body || {};
        const hasConvId =
            conversationId !== undefined && conversationId !== null && conversationId !== "";
        let convId = null;
        if (hasConvId) {
            if (!isUuidV4(conversationId)) {
                return res.status(400).json({
                    message: "Mã hội thoại không hợp lệ",
                    error: true,
                    success: false,
                });
            }
            convId = conversationId.trim();
        }

        const authUser = await resolveOptionalRequestUser(req);
        const rawClientToken = convId ? extractChatClientToken(req, convId) : null;
        let chat = null;
        if (convId) {
            chat = await SupportChat.findOne({ conversationId: convId }).select("+clientTokenHash");
            if (chat && !canAccessSupportChat(chat, authUser, rawClientToken)) {
                return res.status(403).json({
                    message: "Bạn không có quyền truy cập hội thoại này",
                    error: true,
                    success: false,
                });
            }
        }

        void CategoryModel;
        const now = new Date();
        const [products, vouchers] = await Promise.all([
            ProductModel.find({
                isDeleted: { $ne: true },
                publish: true,
                status: { $ne: "out_of_stock" },
            })
                .populate("category", "name i18n")
                .select("name image category price discount description unit isFeatured i18n status publish isDeleted")
                .lean(),
            VoucherModel.find({
                isActive: true,
                startDate: { $lte: now },
                endDate: { $gte: now },
            })
                .select("code name description i18n discountType discountValue minOrderValue maxDiscount startDate endDate usageLimit usageCount isActive isFirstTimeCustomer applyForAllProducts products categories")
                .lean(),
        ]);

        const catalog = normalizeCatalogProducts(products, validated.lang);
        const filtered = filterProductsByDietary(catalog, validated.dietary, validated.customNote);

        let aiPickResult = { items: null, usedLlm: false, model: null };
        if (filtered.length > 0 && (!validated.hardCap || validated.budget >= Math.min(...filtered.map((p) => p.finalPrice)))) {
            aiPickResult = await pickDishesWithGemini(filtered, validated);
        }

        const result = buildServerSideMenuPlan({
            products,
            vouchers,
            guests: validated.guests,
            budget: validated.budget,
            dietary: validated.dietary,
            occasion: validated.occasion,
            hardCap: validated.hardCap,
            customNote: validated.customNote,
            aiPickedItems: aiPickResult.items,
            lang: validated.lang,
            now,
        });

        const userSummary =
            validated.lang === "en"
                ? `Suggest a menu for ${validated.guests} guests, budget ${validated.budget.toLocaleString("vi-VN")} VND${validated.dietary.length ? ` (${validated.dietary.join(", ")})` : ""}${validated.hardCap ? " [strict cap]" : ""}`
                : `Gợi ý mâm cho ${validated.guests} người, ngân sách ${validated.budget.toLocaleString("vi-VN")}đ${validated.dietary.length ? ` (${validated.dietary.join(", ")})` : ""}${validated.hardCap ? " [không vượt ngân sách]" : ""}`;

        const replyText = result.ok ? result.reply : result.message;
        const sources = result.ok ? result.sources : [];

        if (convId && (!chat || chat.chatMode === "ai")) {
            const resolvedName = authUser?.name
                ? authUser.name.trim().slice(0, 120)
                : typeof customerName === "string" && customerName.trim()
                  ? customerName.trim().slice(0, 120)
                  : "Khách";
            const newGuestToken = !chat && !authUser ? crypto.randomBytes(24).toString("hex") : null;
            await persistAiTurn({
                conversationId: convId,
                existingChat: chat,
                authUser,
                resolvedName,
                userText: userSummary,
                replyText,
                sources,
                clientTokenHash: newGuestToken ? hashToken(newGuestToken) : null,
            });
            if (newGuestToken) {
                res.cookie(`chat_token_${convId}`, newGuestToken, getCookieOptions(7 * 86400 * 1000));
            }
        }

        return res.status(200).json({
            message: result.ok ? "Gợi ý thực đơn thành công" : result.message,
            error: false,
            success: true,
            data: {
                matched: result.ok,
                reason: result.ok ? null : result.reason,
                reply: replyText,
                plan: result.ok ? result.plan : null,
                sources,
                userSummary,
                fallback: !aiPickResult.usedLlm,
            },
        });
    } catch (error) {
        return handleControllerError(res, error, "Không thể tạo gợi ý thực đơn lúc này");
    }
}
