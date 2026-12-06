export function sanitizeI18nEn(raw, allowedFields = ["name", "description"]) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
    const enSource = raw.en && typeof raw.en === "object" && !Array.isArray(raw.en) ? raw.en : null;
    if (!enSource) return undefined;

    const maxLengths = {
        name: 200,
        title: 200,
        description: 2000,
        content: 4000,
        unit: 50,
    };

    const en = {};
    let hasAny = false;
    for (const field of allowedFields) {
        if (typeof enSource[field] === "string") {
            const limit = maxLengths[field] || 500;
            en[field] = enSource[field].trim().slice(0, limit);
            hasAny = true;
        }
    }
    return hasAny ? { en } : undefined;
}

export function localizeField(doc, field, lang = "vi") {
    if (!doc) return "";
    if (lang === "en") {
        const translated = doc?.i18n?.en?.[field];
        if (typeof translated === "string" && translated.trim()) {
            return translated.trim();
        }
    }
    const base = doc?.[field];
    return typeof base === "string" ? base : "";
}
