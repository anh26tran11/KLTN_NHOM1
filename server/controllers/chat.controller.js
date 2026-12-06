import crypto from "crypto";
import dotenv from "dotenv";
dotenv.config();
import { GoogleGenerativeAI } from "@google/generative-ai";
import SupportChat from "../models/supportChat.model.js";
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

function buildDynamicSystemPrompt(now = new Date()) {
    const ctx = getVietnamTimeContext(now);
    const calendarLines = ctx.next7Days
        .map((d) => {
            const tag =
                d.offsetDays === 0
                    ? " (Hôm nay)"
                    : d.offsetDays === 1
                        ? " (Ngày mai)"
                        : d.offsetDays === 2
                            ? " (Ngày kia / ngày mốt)"
                            : "";
            return `  + ${d.weekday}, ${d.dateFormatted}${tag}`;
        })
        .join("\n");

    const openLine = ctx.isOpen
        ? `ĐANG MỞ CỬA (còn ${formatDurationVN(ctx.minutesUntilClose)} nữa đến giờ đóng cửa ${ctx.closeTimeStr})`
        : `HIỆN ĐÃ ĐÓNG CỬA (mở cửa lại lúc ${ctx.openTimeStr}${ctx.nowMinutesVN >= RESTAURANT_CLOSE_MINUTES ? ` ngày mai ${ctx.tomorrow.dateFormatted}` : ` hôm nay ${ctx.today.dateFormatted}`})`;

    return `${SYSTEM_PROMPT}

8. THÔNG TIN THỜI GIAN THỰC TỪ HỆ THỐNG (Múi giờ Việt Nam: Asia/Ho_Chi_Minh, UTC+7):
- Thời gian hiện tại: ${ctx.timeFormatted} (${ctx.period}), ${ctx.today.weekday}, ngày ${ctx.today.dateFormatted}.
- Hôm qua: ${ctx.yesterday.weekday}, ngày ${ctx.yesterday.dateFormatted}.
- Ngày mai: ${ctx.tomorrow.weekday}, ngày ${ctx.tomorrow.dateFormatted}.
- Ngày kia (ngày mốt): ${ctx.dayAfterTomorrow.weekday}, ngày ${ctx.dayAfterTomorrow.dateFormatted}.
- Lịch 7 ngày tới:
${calendarLines}
- Giờ hoạt động của nhà hàng: ${ctx.openTimeStr} – ${ctx.closeTimeStr} hàng ngày.
- Trạng thái hiện tại của nhà hàng: ${openLine}.
- Khung giờ đặt bàn trực tuyến chuẩn: Ca trưa ${ctx.lunchWindowStr} và Ca tối ${ctx.dinnerWindowStr} (mỗi 30 phút).

QUY TẮC XỬ LÝ NGÀY GIỜ (BẮT BUỘC):
- LUÔN lấy ngày/giờ/thứ ở mục 8 làm chuẩn, TUYỆT ĐỐI KHÔNG tự suy đoán hay bịa ngày giờ hoặc giờ mở cửa khác.
- Phân biệt rõ 3 khái niệm: (1) Thời gian hiện tại, (2) Thời gian hoạt động của nhà hàng, (3) Thời gian khách muốn đặt bàn.
- Khi khách nói tự nhiên (ví dụ "7 giờ tối mai"), phải quy đổi chính xác sang giờ 24h và ngày cụ thể (ví dụ 19:00, ${ctx.tomorrow.weekday} ${ctx.tomorrow.dateFormatted}).
- Nếu thiếu thông tin hoặc mơ hồ (ví dụ khách chỉ nói "7 giờ" không rõ sáng/tối, hoặc thiếu ngày, thiếu giờ, thiếu số lượng khách), PHẢI hỏi lại nhẹ nhàng thay vì tự suy đoán.`;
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

    // Let Gemini (with injected real-time context) handle compound queries asking for food/menu/voucher advice
    const asksOtherTopic =
        /(gợi ý|goi y|tư vấn|tu van|món chay|mon chay|món ăn|mon an|thực đơn|thuc don|menu|ăn gì|an gi|voucher|khuyến mãi|giảm giá|dị ứng|giá bao nhiêu|kỷ niệm|sinh nhật|thanh toán|sepay|mang về|giao hàng)/i.test(
            lower
        );
    if (asksOtherTopic) return null;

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

const MODEL_FALLBACK_CHAIN = [
    "gemini-2.5-flash",
    "gemini-2.5-flash-lite",
    "gemini-flash-latest",
    "gemini-flash-lite-latest",
    "gemini-2.0-flash",
];

const SYSTEM_PROMPT = `Bạn là trợ lý AI của RestoHub (nhà hàng phục vụ tại chỗ — Dine-in).

KIẾN THỨC HỆ THỐNG (chỉ trích dẫn đúng phần liên quan đến câu hỏi):
1. Đặt bàn trước: Vào mục "Đặt bàn trước", chọn ngày giờ, số khách (tối đa 10 người/lần; trên 10 người liên hệ hotline hoặc Quản lý), chọn bàn và đặt cọc qua SePay (VietQR). Chỉ nhận đặt giữ bàn, KHÔNG nhận gọi món trước.
2. Dùng bữa & gọi món: CHỈ phục vụ tại chỗ (Dine-in); KHÔNG giao hàng, KHÔNG mang về, KHÔNG quét QR tại bàn. Đến quán nhân viên ghi món hoặc tạo đơn trực tiếp cho bàn.
3. Theo dõi tiến độ món: Mục "Tài khoản → Đơn món & Tiến độ món" (Chờ chế biến, Bếp đang nấu, Món đã nấu xong, Đã phục vụ).
4. Thanh toán: Tiền mặt tại quầy hoặc chuyển khoản SePay (VietQR).
5. Ưu đãi & Voucher: Áp dụng mã giảm giá tại bước thanh toán.
6. Thực đơn (KHÔNG tự bịa món ngoài danh sách):
   - Khai vị: Soup Hải Sản Tóc Tiên, Salad Ức Gà Áp Chảo, Gỏi Cuốn Tôm Thịt, Salad rau củ mè rang.
   - Lẩu: Lẩu Thái Hải Sản Thập Cẩm (chua cay, size M: 2–3 người, size L: 4–6 người), Lẩu Nấm Thanh Đạm (thuần chay).
   - Nướng & chế biến: Bò Nướng Tảng Sốt Tiêu Đen, Gà Nướng Mật Ong Rừng, Sườn Heo Nướng BBQ.
   - Cơm & Mì: Cơm Chiên Hải Sản Hoàng Kim, Mì Xào Bò Rau Cải Giòn.
   - Đồ uống & Tráng miệng: Trà Đào Cam Sả, Nước Ép Trái Cây Tươi, Bánh Tiramisu, Bánh Mousse Dâu Tây, Kem Ý Gelato.
   - Gợi ý theo nhu cầu (CHỈ dùng khi khách hỏi tư vấn theo số người / ăn chay):
     + 2 người: 1 khai vị + 1 món chính (mì/cơm hoặc lẩu M) + 2 đồ uống + 1 tráng miệng.
     + 4–6 người: 1–2 khai vị + Lẩu Thái L + 1 món nướng + cơm/mì + đồ uống.
     + Chay/healthy: Lẩu Nấm Thanh Đạm, Gỏi cuốn chay, Salad rau củ mè rang, nước ép tươi.
     + Khi tư vấn chi tiết, hỏi thêm về dị ứng (hải sản, gluten, đậu phộng).
7. Chuyển Quản lý: Nút "Kết nối với Quản lý" trên đầu khung chat.

NGUYÊN TẮC TRẢ LỜI (BẮT BUỘC):
- Ngắn gọn, đúng trọng tâm câu hỏi (ưu tiên 2–5 dòng), đi thẳng vào ý chính, lịch sự, thân thiện, bằng tiếng Việt.
- KHÔNG mở đầu/kết bài dài dòng, KHÔNG mô tả sáo rỗng ("thực đơn phong phú", "vàng óng thơm mềm"...).
- CHỈ trả lời đúng phần khách hỏi:
  + KHÔNG tự chèn lưu ý chỉ phục vụ tại chỗ / không giao hàng / không mang về / không gọi món trước, trừ khi khách hỏi về đặt bàn, gọi món, giao hàng hoặc mang về.
  + KHÔNG nhắc nút "Kết nối với Quản lý", trừ khi khách khiếu nại, cần gặp người thật, đi đoàn > 10 người, hoặc vấn đề AI không xử lý được.
  + KHÔNG tự gợi ý combo hay mời đặt bàn dài dòng khi khách chỉ hỏi tên món/thông tin cụ thể; tối đa 1 câu hỏi ngắn ở cuối nếu thật sự cần.
- TUYỆT ĐỐI KHÔNG dùng ký tự * hoặc ** dưới mọi hình thức.
- Dùng tối đa 1 emoji gọn ở đầu mỗi dòng (không lặp 2 emoji cho cùng 1 món).

VÍ DỤ MẪU:
Khách: "Có món nào làm từ thịt gà không?"
Trả lời:
Hiện RestoHub có 2 món từ thịt gà ạ:
🥗 Salad Ức Gà Áp Chảo (khai vị)
🍗 Gà Nướng Mật Ong Rừng (món chính)

Bạn muốn mình gợi ý thêm món ăn kèm không?`;

// ─── Local FAQ — trả lời ngay không tốn quota ──────────────────────────────
const FAQ = [
    {
        keywords: ["đặt bàn", "dat ban", "booking", "giữ chỗ"],
        answer: "Để đặt bàn trước tại RestoHub:\n1. 📅 Chọn mục Đặt bàn trước trên thanh menu.\n2. 👥 Chọn thời gian, số lượng khách (tối đa 10 người), bàn và điền thông tin cá nhân.\n3. ⚖️ Để đảm bảo công bằng và chất lượng phục vụ tốt nhất, nhà hàng chỉ nhận đặt bàn trước, không nhận gọi món trước (bạn sẽ gọi món trực tiếp khi đến nhà hàng).\n4. 💳 Tiến hành đặt cọc qua Thanh toán trực tuyến SePay (VietQR) để hoàn tất giữ chỗ!"
    },
    {
        keywords: ["gọi món", "order", "goi mon", "đặt món", "tại bàn"],
        answer: "Tại RestoHub, chúng tôi hân hạnh phục vụ thực khách dùng bữa trực tiếp tại quán (Dine-in). Khi đến nhà hàng, nhân viên phục vụ sẽ hướng dẫn bạn vào bàn và ghi nhận món ăn hoặc bạn đặt món trực tiếp trên tài khoản cho bàn đang ngồi. Nhà hàng không áp dụng quét mã QR tại bàn."
    },
    {
        keywords: ["mang về", "takeaway", "giao hàng", "delivery", "ship"],
        answer: "RestoHub là nhà hàng phục vụ trải nghiệm ẩm thực trực tiếp tại chỗ (Dine-in). Nhà hàng hiện không hỗ trợ dịch vụ đặt món mang về (Takeaway) hoặc giao hàng tận nơi (Delivery). Kính mời quý khách ghé thăm nhà hàng để thưởng thức trọn vẹn hương vị món ăn tươi nóng!"
    },
    {
        keywords: ["tiến độ", "theo dõi món", "món đã gọi", "nấu xong", "chế biến"],
        answer: "Bạn có thể dễ dàng theo dõi tiến độ món đã gọi (Chờ chế biến ⏳, Bếp đang nấu 🔥, Món đã nấu xong ✅, Đã phục vụ 🍽️) trực tiếp tại mục Tài khoản → Đơn món & Tiến độ món nhé!"
    },
    {
        keywords: ["thanh toán", "thanh toan", "chuyển khoản", "sepay", "tiền mặt", "vietqr"],
        answer: "RestoHub hỗ trợ 2 phương thức thanh toán thuận tiện:\n1. 💵 Thanh toán tiền mặt: Trực tiếp tại quầy thu ngân của nhà hàng.\n2. 💳 Thanh toán trực tuyến (SePay): Quét mã VietQR chuyển khoản ngân hàng tự động, xác nhận tức thì."
    },
    {
        id: "menu",
        keywords: ["menu", "thực đơn", "món ăn", "ăn gì", "đồ uống"],
        answer: "RestoHub cung cấp thực đơn phong phú gồm các món khai vị, món chính đặc sắc, tráng miệng và đồ uống hảo hạng. Bạn có thể xem thực đơn chi tiết kèm hình ảnh và giá cả trực tiếp trên trang chủ hoặc mục Thực đơn của chúng tôi!"
    },
    {
        keywords: ["voucher", "mã giảm giá", "khuyến mãi", "coupon", "ưu đãi"],
        answer: "RestoHub thường xuyên có các mã voucher giảm giá cực kỳ hấp dẫn! 🎁 Bạn có thể chọn và áp dụng các mã giảm giá này tại bước thanh toán để nhận ưu đãi."
    },
    {
        keywords: ["đơn hàng", "lịch sử", "theo dõi", "my orders"],
        answer: "Để kiểm tra trạng thái đặt bàn hoặc đơn món đã gọi, bạn hãy truy cập vào mục Tài khoản → Đơn món & Tiến độ món để xem chi tiết nhé."
    },
    {
        keywords: ["liên hệ", "hỗ trợ", "hotline", "email", "giúp đỡ"],
        answer: "Nếu cần hỗ trợ gấp, bạn vui lòng liên hệ RestoHub qua:\n📧 Email: support@restohub.vn\n⏰ Thời gian hoạt động: 8:00 - 22:00 hàng ngày\nChúng tôi rất hân hạnh được phục vụ bạn! 😊"
    }
];

const SPECIFIC_MENU_QUERY_PHRASES = [
    "gà", "ga", "bò", "bo", "heo", "sườn", "suon", "hải sản", "hai san",
    "tôm", "tom", "cá", "ca", "lẩu", "lau", "nướng", "nuong",
    "salad", "soup", "cơm", "com", "mì", "mi", "chay", "kiêng", "kieng",
    "cay", "dị ứng", "di ung", "người", "nguoi", "trẻ em", "tre em",
    "giá", "gia", "bao nhiêu", "bao nhieu", "gợi ý", "goi y",
    "tư vấn", "tu van", "đặc sản", "dac san", "làm từ", "lam tu", "ngon",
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

    const normalized = normalizeForFAQ(lower);
    if (!normalized) return null;

    const words = normalized.split(" ");
    if (words.length > 12) {
        return null;
    }

    const padded = ` ${normalized} `;
    const hasPhrase = (phrase) => padded.includes(` ${phrase} `);
    const isSpecificMenuQuery = SPECIFIC_MENU_QUERY_PHRASES.some(hasPhrase);

    for (const item of FAQ) {
        if (item.id === "menu" && isSpecificMenuQuery) {
            continue;
        }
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

// ─── Lazy Gemini client & timeout helper ────────────────────────────────────
const AI_REQUEST_TIMEOUT_MS = 15_000;
let cachedGenAI = null;

function getGenAIClient() {
    const apiKey = process.env.GEMINI_API_KEY;
    if (typeof apiKey !== "string" || !apiKey.trim()) {
        const err = new Error("Dịch vụ AI chưa được cấu hình");
        err.status = 503;
        err.code = "AI_NOT_CONFIGURED";
        throw err;
    }
    if (!cachedGenAI) {
        cachedGenAI = new GoogleGenerativeAI(apiKey.trim());
    }
    return cachedGenAI;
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

function shouldSkipError(error) {
    if (!error) return false;
    if (SKIP_STATUSES.has(error.status)) return true;
    if (typeof error.message === "string") {
        if (
            error.message.includes("404") ||
            error.message.includes("503") ||
            error.message.includes("429") ||
            error.message.includes("high demand") ||
            error.message.includes("no longer available")
        ) {
            return true;
        }
    }
    return false;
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

async function sendWithModelFallback(message, formattedHistory, now = new Date()) {
    let lastError;
    const genAI = getGenAIClient();
    const dynamicPrompt = buildDynamicSystemPrompt(now);
    for (const modelName of MODEL_FALLBACK_CHAIN) {
        try {
            const model = genAI.getGenerativeModel({
                model: modelName,
                systemInstruction: dynamicPrompt,
                generationConfig: { maxOutputTokens: 512 },
            });
            const chat = model.startChat({ history: formattedHistory });
            const result = await withTimeout(chat.sendMessage(message), AI_REQUEST_TIMEOUT_MS);
            console.log(`[Chat] Served by: ${modelName}`);
            return result.response.text();
        } catch (error) {
            lastError = error;
            if (shouldSkipError(error)) {
                console.warn(`[Chat] Model ${modelName} unavailable (${error.status || error.message}), trying next...`);
                continue;
            }
            throw error;
        }
    }
    throw lastError;
}

/**
 * Tạo câu trả lời AI từ message và history (dùng chung cho socket và REST)
 */
export async function generateAiReply(message, history = [], now = new Date()) {
    const text = message.trim();

    // 1. Trả lời chính xác các câu hỏi ngày/giờ/mở cửa/đặt bàn theo giờ hệ thống Việt Nam (UTC+7)
    const directTimeAnswer = answerDirectDateTimeQuery(text, now);
    if (directTimeAnswer) {
        console.log("[Chat] Served by: VN system clock handler");
        return removeMarkdownAsterisks(directTimeAnswer);
    }

    // 2. Kiểm tra FAQ local (chỉ áp dụng khi không chứa ngữ cảnh thời gian cụ thể)
    const faqAnswer = checkFAQ(text);
    if (faqAnswer) {
        console.log("[Chat] Served by: local FAQ");
        return removeMarkdownAsterisks(faqAnswer);
    }

    // 3. Định dạng history & gọi Gemini với system prompt chứa thời gian thực UTC+7
    const formattedHistory = formatGeminiHistory(history);
    const rawReply = await sendWithModelFallback(text, formattedHistory, now);
    return removeMarkdownAsterisks(rawReply);
}

async function persistAiTurn({
    conversationId,
    existingChat,
    authUser,
    resolvedName,
    userText,
    replyText,
    clientTokenHash,
}) {
    const now = new Date();
    const safeReply = replyText.slice(0, 4000);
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
        const { message, history, conversationId, customerName } = req.body || {};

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

        // Dùng chung pipeline generateAiReply (VN system clock -> FAQ -> Gemini with live UTC+7 context)
        const responseText = await generateAiReply(text, safeHistory);

        if (convId) {
            await persistAiTurn({
                conversationId: convId,
                existingChat: chat,
                authUser,
                resolvedName,
                userText: text,
                replyText: responseText,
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
            data: { reply: responseText, chatMode: "ai" },
        });
    } catch (error) {
        const status = error?.status;
        const rawMsg = typeof error?.message === "string" ? error.message : "";
        const isInvalidKey =
            status === 401 ||
            status === 403 ||
            /API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(rawMsg);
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
