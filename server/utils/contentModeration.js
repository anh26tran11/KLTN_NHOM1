// Customer review content moderation filter (Vietnamese + English + obfuscation + spam).
// Rejects profanity, insults, threats, illegal/adult/gambling spam & external links
// while avoiding false positives on legitimate Vietnamese restaurant & food vocabulary.

const ZERO_WIDTH_REGEX = /[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g;

const EXTERNAL_LINK_REGEX =
    /(?:https?:\/\/|www\.|[a-z0-9-]+\.(?:com|net|org|vn|io|me|xyz|top|vip|bet|club|online|site)\/\S*|\b(?:bit\.ly|tinyurl\.com|t\.me|zalo\.me)\b)/i;

const EXTERNAL_LINK_REGEX_G = new RegExp(EXTERNAL_LINK_REGEX.source, "gi");

// Explicit leetspeak / symbol-censored bypass tokens (checked before normalizing digits/symbols
// so normal phrases like "1 lon bia" or "các món" are never affected)
const OBFUSCATED_PATTERNS = [
    /(?:^|[\s,.;:!?()[\]"'])(?:đ|d)[*@!1][tṭ](?:$|[\s,.;:!?()[\]"'])/i,
    /(?:^|[\s,.;:!?()[\]"'])(?:đ|d)[*@._-][mkc]?m+(?:$|[\s,.;:!?()[\]"'])/i,
    /(?:^|[\s,.;:!?()[\]"'])l[*@0][nñ]+(?:$|[\s,.;:!?()[\]"'])/i,
    /(?:^|[\s,.;:!?()[\]"'])c[*@4][ck]+(?:$|[\s,.;:!?()[\]"'])/i,
    /(?:^|[\s,.;:!?()[\]"'])c[*@][t]+(?:$|[\s,.;:!?()[\]"'])/i,
    /(?:^|[\s,.;:!?()[\]"'])f[*@0uv][c*]k(?:ing|ed|er)?(?:$|[\s,.;:!?()[\]"'])/i,
    /(?:^|[\s,.;:!?()[\]"'])sh[*@!1][t]+(?:ty)?(?:$|[\s,.;:!?()[\]"'])/i,
    /(?:^|[\s,.;:!?()[\]"'])b[*@!1]tch(?:es)?(?:$|[\s,.;:!?()[\]"'])/i,
    /(?:^|[\s,.;:!?()[\]"'])a[$@5]{2}h[o0]le(?:$|[\s,.;:!?()[\]"'])/i,
    /(?:^|[\s,.;:!?()[\]"'])v[*@._-]c[*@._-]?l(?:$|[\s,.;:!?()[\]"'])/i,
];

// Diacritic-sensitive Vietnamese words/phrases — preserved accents prevent collisions with
// benign restaurant terms (lớn, lợn, lộn, lon bia, đủ mà, các, cực, cút/trứng cút, bưởi, ngủ,
// còn chờ, chỗ để xe, cơm dẻo ngon, bò tái xíu, cá đỏ, cần sả, từ từ, mất chỗ, còn đi, nó hư, lo để xe).
const DIACRITIC_PROFANITY_PHRASES = [
    "địt",
    "đụ",
    "đụ má",
    "đéo",
    "đếu",
    "lồn",
    "lòn",
    "cặc",
    "cặk",
    "cứt",
    "buồi",
    "dái",
    "đĩ",
    "con đĩ",
    "đồ đĩ",
    "đĩ điếm",
    "đồ chó",
    "con chó",
    "thằng chó",
    "lũ chó",
    "bọn chó",
    "mặt chó",
    "óc chó",
    "chó chết",
    "chó đẻ",
    "chó má",
    "ngu ngốc",
    "ngu si",
    "ngu dốt",
    "đồ ngu",
    "thằng ngu",
    "con ngu",
    "lũ ngu",
    "bọn ngu",
    "ngu vãi",
    "ngu như chó",
    "mất dạy",
    "vô học",
    "khốn nạn",
    "đồ khốn",
    "thằng khốn",
    "con khốn",
    "súc vật",
    "súc sinh",
    "đồ rác rưởi",
    "thứ rác rưởi",
    "cút đi",
    "cút xéo",
    "cút khỏi",
    "câm mồm",
    "im mồm",
    "ngậm mồm",
    "chết mẹ",
    "chết cha",
    "mẹ mày",
    "cha mày",
    "bố mày",
    "con mẹ mày",
    "đồ điên",
    "thằng điên",
    "con điên",
    "bố láo",
    "láo toét",
    "láo lếu",
    "xạo lồn",
    "vãi lồn",
    "như lồn",
    "mặt lồn",
    "cái lồn",
    "con cặc",
    "vãi cặc",
    "như cặc",
    "cái cặc",
    "đầu buồi",
    "cái buồi",
    "ăn cứt",
    "như cứt",
    "cục cứt",
    "vãi cứt",
    "vãi đái",
];

const DIACRITIC_HATE_VIOLENCE_PHRASES = [
    "tự tử",
    "tự sát",
    "giết chết",
    "chém chết",
    "đập chết",
    "đánh chết",
    "đốt quán",
    "đốt nhà hàng",
    "đánh bom",
    "khủng bố",
    "phản động",
];

const DIACRITIC_SPAM_ILLEGAL_PHRASES = [
    "cá độ",
    "lô đề",
    "tài xỉu",
    "nổ hũ",
    "cần sa",
    "nhà cái",
    "đánh bạc",
    "bắn cá đổi thưởng",
    "bán dâm",
    "mại dâm",
    "kích dục",
    "ma túy",
    "thuốc lắc",
];

// Unambiguous ASCII-folded profanity/slurs/abbreviations (vetted for zero collision with benign Vietnamese food terms)
const ASCII_PROFANITY_PHRASES = [
    // Vietnamese profanity abbreviations & slang
    "dm",
    "dkm",
    "dcm",
    "dmm",
    "cmm",
    "cmnr",
    "vcl",
    "vkl",
    "vl",
    "vlon",
    "clm",
    "clmm",
    "cl",
    "djt",
    "loz",
    "cak",
    "sml",
    // Unambiguous multi-word unaccented Vietnamese profanity/insults
    "dit me",
    "du me",
    "dit con",
    "dit cu",
    "dit ba",
    "dit bo",
    "dit may",
    "du may",
    "con me may",
    "chet me",
    "chet cha",
    "oc cho",
    "thang cho",
    "lu cho",
    "bon cho",
    "do cho de",
    "mat day",
    "vo hoc",
    "khon nan",
    "do khon",
    "thang khon",
    "con khon",
    "suc vat",
    "suc sinh",
    "thang ngu",
    "lu ngu",
    "bon ngu",
    "ngu ngoc",
    "ngu si",
    "ngu dot",
    "ngu vai",
    "ngu nhu cho",
    "xao lon",
    "vai lon",
    "nhu lon",
    "mat lon",
    "cai lon",
    "con cac",
    "vai cac",
    "nhu cac",
    "cai cac",
    "dau buoi",
    "cai buoi",
    "nhu cut",
    "cuc cut",
    "vai cut",
    "cut di",
    "cut xeo",
    "cut khoi",
    "vai dai",
    "cam mom",
    "im mom",
    "ngam mom",
    "bo lao",
    "lao toet",
    "deo gi",
    "deo them",
    "deo hieu",
    "deo biet",
    "deo quay lai",
    "di diem",
    // English profanity & hate slurs (whole-word only)
    "fuck",
    "fucking",
    "fucked",
    "fucker",
    "motherfucker",
    "fck",
    "fuk",
    "wtf",
    "stfu",
    "shit",
    "bullshit",
    "shitty",
    "bitch",
    "bitches",
    "asshole",
    "bastard",
    "dick",
    "dickhead",
    "cock",
    "pussy",
    "cunt",
    "whore",
    "slut",
    "retard",
    "retarded",
    "nigger",
    "nigga",
    "faggot",
    "kys",
];

const ASCII_HATE_VIOLENCE_PHRASES = [
    "giet chet",
    "chem chet",
    "dap chet",
    "danh chet",
    "dot quan",
    "dot nha hang",
    "danh bom",
    "khung bo",
    "tu sat",
    "phan dong",
];

const ASCII_SPAM_ILLEGAL_PHRASES = [
    "nha cai",
    "danh bac",
    "ban ca doi thuong",
    "ban dam",
    "mai dam",
    "kich duc",
    "phim sex",
    "web sex",
    "clip sex",
    "ma tuy",
    "thuoc lac",
    "porn",
    "hentai",
    "xxx",
];

function stripVietnameseAccents(str) {
    return str
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/g, "d");
}

// Collapses separator evasion like "v.c.l", "đ-m", "f_u_c_k" -> "vcl", "đm", "fuck"
function collapseIntraWordSeparators(str) {
    return str.replace(
        /(?<=^|[\s,.;:!?()[\]"'])([\p{L}])(?:[._\-*/|]+([\p{L}]))+(?=$|[\s,.;:!?()[\]"'])/gu,
        (match) => match.replace(/[._\-*/|]+/g, "")
    );
}

function normalizeTokens(text, { foldAscii = false, maxRepeat = 2 } = {}) {
    let cleaned = text.normalize("NFC").replace(ZERO_WIDTH_REGEX, "").toLowerCase();
    cleaned = collapseIntraWordSeparators(cleaned);
    if (foldAscii) {
        cleaned = stripVietnameseAccents(cleaned);
    }
    cleaned = cleaned.replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
    if (!cleaned) return "";

    if (maxRepeat === 1) {
        return cleaned.replace(/([\p{L}])\1+/gu, "$1");
    }
    return cleaned.replace(/([\p{L}])\1{2,}/gu, "$1$1");
}

function containsWholePhrase(paddedText, phrase) {
    return paddedText.includes(` ${phrase} `);
}

function matchesAnyPhrase(padded2, padded1, phrases) {
    for (const phrase of phrases) {
        if (containsWholePhrase(padded2, phrase)) return true;
        const squeezed = phrase.replace(/([\p{L}])\1+/gu, "$1");
        if (containsWholePhrase(padded1, squeezed)) return true;
    }
    return false;
}

function hasStandaloneCc(asciiPadded) {
    const tokens = asciiPadded.trim().split(" ");
    for (let i = 0; i < tokens.length; i++) {
        if (tokens[i] === "cc") {
            const prev = tokens[i - 1] || "";
            // Allow measurements like "300 cc"
            if (!/^\d+$/.test(prev)) {
                return true;
            }
        }
    }
    return false;
}

const MESSAGES = Object.freeze({
    profanity:
        "Nội dung đánh giá chứa từ ngữ phản cảm hoặc thiếu chuẩn mực. Vui lòng chỉnh sửa lại cho phù hợp.",
    hate_violence:
        "Nội dung đánh giá có dấu hiệu đe dọa, bạo lực hoặc vi phạm tiêu chuẩn cộng đồng. Vui lòng chỉnh sửa lại.",
    spam_illegal:
        "Nội dung đánh giá không được chứa liên kết ngoài, quảng cáo spam hoặc nội dung vi phạm tiêu chuẩn cộng đồng.",
});

const CHAT_MESSAGES = Object.freeze({
    profanity:
        "Không thể gửi tin nhắn vì chứa từ ngữ phản cảm hoặc thiếu chuẩn mực. Vui lòng chỉnh sửa lại.",
    hate_violence:
        "Không thể gửi tin nhắn vì có nội dung đe dọa, bạo lực hoặc vi phạm tiêu chuẩn cộng đồng.",
    spam_illegal:
        "Không thể gửi tin nhắn vì chứa liên kết ngoài, quảng cáo spam hoặc nội dung vi phạm tiêu chuẩn cộng đồng.",
});

function compilePhraseEntries(phrases) {
    return phrases.map((phrase) => {
        const words = phrase.split(" ");
        const squeezed = words.map((w) => w.replace(/([\p{L}])\1+/gu, "$1"));
        return { words, squeezed };
    });
}

const COMPILED_DIACRITIC_GROUPS = [
    compilePhraseEntries(DIACRITIC_HATE_VIOLENCE_PHRASES),
    compilePhraseEntries(DIACRITIC_SPAM_ILLEGAL_PHRASES),
    compilePhraseEntries(DIACRITIC_PROFANITY_PHRASES),
];

const COMPILED_ASCII_GROUPS = [
    compilePhraseEntries(ASCII_HATE_VIOLENCE_PHRASES),
    compilePhraseEntries(ASCII_SPAM_ILLEGAL_PHRASES),
    compilePhraseEntries(ASCII_PROFANITY_PHRASES),
];

function tokenizeWithSpans(text) {
    const tokens = [];
    const tokenRegex = /[\p{L}](?:[._\-*/|]+[\p{L}])+|\p{L}+|\p{N}+/gu;
    let m;
    while ((m = tokenRegex.exec(text)) !== null) {
        const raw = m[0];
        const collapsed = raw.normalize("NFC").toLowerCase().replace(/[._\-*/|]+/g, "");
        const ascii = stripVietnameseAccents(collapsed);
        tokens.push({
            start: m.index,
            end: m.index + raw.length,
            isDigits: /^\p{N}+$/u.test(raw),
            dia2: collapsed.replace(/([\p{L}])\1{2,}/gu, "$1$1"),
            dia1: collapsed.replace(/([\p{L}])\1+/gu, "$1"),
            asc2: ascii.replace(/([\p{L}])\1{2,}/gu, "$1$1"),
            asc1: ascii.replace(/([\p{L}])\1+/gu, "$1"),
        });
    }
    return tokens;
}

function markRange(maskFlags, start, end) {
    for (let i = Math.max(0, start); i < Math.min(maskFlags.length, end); i++) {
        maskFlags[i] = true;
    }
}

/**
 * Replaces every violating word, phrase, obfuscated token, or external link with `*`
 * of matching length while preserving clean text, spacing, and punctuation.
 */
export function maskOffensiveContent(rawText) {
    if (typeof rawText !== "string") return "";
    const text = rawText.replace(ZERO_WIDTH_REGEX, "");
    if (!text.trim()) return text;

    const maskFlags = new Array(text.length).fill(false);

    // 1. Mask external links
    EXTERNAL_LINK_REGEX_G.lastIndex = 0;
    let linkMatch;
    while ((linkMatch = EXTERNAL_LINK_REGEX_G.exec(text)) !== null) {
        markRange(maskFlags, linkMatch.index, linkMatch.index + linkMatch[0].length);
    }

    // 2. Mask explicit symbol/leetspeak obfuscated tokens (l0n, đ*t, c*c, f*ck, v.c.l, ...)
    const chunkRegex = /\S+/g;
    let chunkMatch;
    while ((chunkMatch = chunkRegex.exec(text)) !== null) {
        const full = chunkMatch[0];
        const leadingTrim = full.match(/^[,.;:!?()[\]"']+/)?.[0]?.length || 0;
        const trailingTrim = full.match(/[,.;:!?()[\]"']+$/)?.[0]?.length || 0;
        const coreStart = chunkMatch.index + leadingTrim;
        const coreEnd = chunkMatch.index + full.length - trailingTrim;
        if (coreEnd > coreStart) {
            const core = text.slice(coreStart, coreEnd);
            if (OBFUSCATED_PATTERNS.some((rx) => rx.test(core))) {
                markRange(maskFlags, coreStart, coreEnd);
            }
        }
    }

    // 3. Mask phrase & word matches using exact token spans
    const tokens = tokenizeWithSpans(text);
    const matchEntries = (entries, key2, key1) => {
        for (const { words, squeezed } of entries) {
            const len = words.length;
            if (len > tokens.length) continue;
            for (let i = 0; i <= tokens.length - len; i++) {
                let matched = true;
                for (let j = 0; j < len; j++) {
                    if (tokens[i + j][key2] !== words[j] && tokens[i + j][key1] !== squeezed[j]) {
                        matched = false;
                        break;
                    }
                }
                if (matched) {
                    markRange(maskFlags, tokens[i].start, tokens[i + len - 1].end);
                }
            }
        }
    };

    for (const group of COMPILED_DIACRITIC_GROUPS) {
        matchEntries(group, "dia2", "dia1");
    }
    for (const group of COMPILED_ASCII_GROUPS) {
        matchEntries(group, "asc2", "asc1");
    }

    // 4. Mask standalone "cc" slang (excluding volume measurements like "300 cc")
    for (let i = 0; i < tokens.length; i++) {
        if (tokens[i].asc2 === "cc" && !tokens[i - 1]?.isDigits) {
            markRange(maskFlags, tokens[i].start, tokens[i].end);
        }
    }

    let out = "";
    for (let i = 0; i < text.length; i++) {
        out += maskFlags[i] && !/\s/.test(text[i]) ? "*" : text[i];
    }
    return out;
}

/**
 * Checks customer review text against community standards.
 * Returns { ok: true } when clean, or { ok: false, category, message } on violation.
 */
export function moderateReviewContent(rawText) {
    if (typeof rawText !== "string") {
        return { ok: true };
    }
    const text = rawText.replace(ZERO_WIDTH_REGEX, "").trim();
    if (!text) {
        return { ok: true };
    }

    // 1. External spam/phishing links
    if (EXTERNAL_LINK_REGEX.test(text)) {
        return { ok: false, category: "spam_illegal", message: MESSAGES.spam_illegal };
    }

    // 2. Explicit symbol/leetspeak obfuscation patterns (l0n, đ*t, f*ck, v.c.l, ...)
    if (OBFUSCATED_PATTERNS.some((rx) => rx.test(text))) {
        return { ok: false, category: "profanity", message: MESSAGES.profanity };
    }

    // Build normalized forms: maxRepeat=2 preserves legitimate double letters; maxRepeat=1 catches stretching (đmmmm, fuuuuck)
    const dia2 = ` ${normalizeTokens(text, { foldAscii: false, maxRepeat: 2 })} `;
    const dia1 = ` ${normalizeTokens(text, { foldAscii: false, maxRepeat: 1 })} `;
    const asc2 = ` ${normalizeTokens(text, { foldAscii: true, maxRepeat: 2 })} `;
    const asc1 = ` ${normalizeTokens(text, { foldAscii: true, maxRepeat: 1 })} `;

    // 3. Violence / threats / self-harm
    if (
        matchesAnyPhrase(dia2, dia1, DIACRITIC_HATE_VIOLENCE_PHRASES) ||
        matchesAnyPhrase(asc2, asc1, ASCII_HATE_VIOLENCE_PHRASES)
    ) {
        return { ok: false, category: "hate_violence", message: MESSAGES.hate_violence };
    }

    // 4. Gambling / adult / illegal spam
    if (
        matchesAnyPhrase(dia2, dia1, DIACRITIC_SPAM_ILLEGAL_PHRASES) ||
        matchesAnyPhrase(asc2, asc1, ASCII_SPAM_ILLEGAL_PHRASES)
    ) {
        return { ok: false, category: "spam_illegal", message: MESSAGES.spam_illegal };
    }

    // 5. Profanity & insults (diacritic-sensitive Vietnamese + unambiguous ASCII Vietnamese & English)
    if (
        matchesAnyPhrase(dia2, dia1, DIACRITIC_PROFANITY_PHRASES) ||
        matchesAnyPhrase(asc2, asc1, ASCII_PROFANITY_PHRASES) ||
        hasStandaloneCc(asc2)
    ) {
        return { ok: false, category: "profanity", message: MESSAGES.profanity };
    }

    return { ok: true };
}

/**
 * Checks customer chat text against community standards.
 * On violation, blocks sending and returns a masked copy with offending words hidden as `*`.
 */
export function moderateChatMessage(rawText) {
    const result = moderateReviewContent(rawText);
    if (result.ok) {
        return { ok: true, maskedText: typeof rawText === "string" ? rawText : "" };
    }
    return {
        ok: false,
        category: result.category,
        message: CHAT_MESSAGES[result.category] || CHAT_MESSAGES.profanity,
        maskedText: maskOffensiveContent(rawText),
    };
}
