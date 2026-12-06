import "dotenv/config";
import crypto from "crypto";
import nodemailer from "nodemailer";

const SMTP_TIMEOUTS = {
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
};

const MAX_EMAIL_RETRIES_CAP = 4;
const DEFAULT_SYNC_ATTEMPTS = 2;
const DEFAULT_BG_ATTEMPTS = 3;
const DEFAULT_RETRY_BASE_MS = 400;
const DEDUPE_TTL_MS = 10 * 60 * 1000;
const DEDUPE_MAX_KEYS = 2_000;

function resolveSmtpConfig() {
    const host = (process.env.SMTP_HOST || "").trim();
    const rawPort = (process.env.SMTP_PORT || "").trim();
    const parsedPort = rawPort === "" ? 0 : Number(rawPort);
    const hasInvalidPort =
        rawPort !== "" && (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535);
    const port = host ? (rawPort === "" ? 587 : parsedPort) : 0;

    const rawSecure = (process.env.SMTP_SECURE || "").trim().toLowerCase();
    const secure =
        rawSecure === "true" || rawSecure === "1"
            ? true
            : rawSecure === "false" || rawSecure === "0"
            ? false
            : port === 465;

    const user = (process.env.SMTP_USER || process.env.EMAIL_USER || "").trim();
    const pass = (process.env.SMTP_PASS || process.env.EMAIL_PASS || "").trim();
    const from =
        (process.env.SMTP_FROM || "").trim() || (user ? `"RestoHub Restaurant" <${user}>` : "");

    const valid = Boolean(user && pass && !hasInvalidPort);
    return { host, port, secure, user, pass, from, valid, hasInvalidPort };
}

function computeSmtpConfigHash({ host, port, secure, user, pass }) {
    return crypto
        .createHash("sha256")
        .update(JSON.stringify([host, port, Boolean(secure), user, pass]))
        .digest("hex");
}

function sanitizeErrorMessage(rawMessage, secretPass) {
    let msg = typeof rawMessage === "string" ? rawMessage : "Unknown SMTP error";
    if (secretPass && msg.includes(secretPass)) {
        msg = msg.split(secretPass).join("[REDACTED]");
    }
    return msg.slice(0, 300);
}

export function isPermanentSmtpError(error) {
    if (!error) return false;
    const code = String(error.code || "").toUpperCase();
    const responseCode = Number(error.responseCode || 0);
    const message = String(error.message || "");

    if (code === "EAUTH") return true;
    if ([530, 534, 535].includes(responseCode)) return true;
    if (responseCode >= 500 && responseCode < 600) return true;
    if (/authentication failed|invalid login|username and password not accepted|bad credentials/i.test(message)) {
        return true;
    }
    return false;
}

export const createTransporter = (overrideConfig = null) => {
    const cfg = overrideConfig || resolveSmtpConfig();
    if (!cfg.valid) return null;

    if (cfg.host) {
        return nodemailer.createTransport({
            host: cfg.host,
            port: cfg.port,
            secure: cfg.secure,
            auth: { user: cfg.user, pass: cfg.pass },
            ...SMTP_TIMEOUTS,
        });
    }

    return nodemailer.createTransport({
        service: "gmail",
        auth: { user: cfg.user, pass: cfg.pass },
        ...SMTP_TIMEOUTS,
    });
};

let cachedTransporter = null;
let cachedKey = "";
const backgroundDedupeMap = new Map();

function closeTransporterSafely(transporter) {
    try {
        if (transporter && typeof transporter.close === "function") {
            transporter.close();
        }
    } catch {
        // ignore close errors
    }
}

export function resetEmailTransporterCache() {
    closeTransporterSafely(cachedTransporter);
    cachedTransporter = null;
    cachedKey = "";
}

export function getCachedTransporterMeta() {
    return {
        hasCached: Boolean(cachedTransporter),
        keyHash: cachedKey,
    };
}

function getOrCreateCachedTransporter(cfg) {
    if (!cfg.valid) {
        resetEmailTransporterCache();
        return null;
    }

    const nextKey = computeSmtpConfigHash(cfg);
    if (cachedTransporter && cachedKey === nextKey) {
        return cachedTransporter;
    }

    const nextTransporter = createTransporter(cfg);
    if (!nextTransporter) {
        resetEmailTransporterCache();
        return null;
    }

    closeTransporterSafely(cachedTransporter);
    cachedTransporter = nextTransporter;
    cachedKey = nextKey;
    return cachedTransporter;
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function claimBackgroundDedupeKey(dedupeKey) {
    if (!dedupeKey || typeof dedupeKey !== "string") return true;
    const now = Date.now();
    const existing = backgroundDedupeMap.get(dedupeKey);
    if (existing && existing.expiresAt > now) {
        return false;
    }
    if (backgroundDedupeMap.size >= DEDUPE_MAX_KEYS) {
        for (const [k, v] of backgroundDedupeMap.entries()) {
            if (v.expiresAt <= now) backgroundDedupeMap.delete(k);
            if (backgroundDedupeMap.size < DEDUPE_MAX_KEYS) break;
        }
        if (backgroundDedupeMap.size >= DEDUPE_MAX_KEYS) {
            const oldestKey = backgroundDedupeMap.keys().next().value;
            if (oldestKey !== undefined) backgroundDedupeMap.delete(oldestKey);
        }
    }
    backgroundDedupeMap.set(dedupeKey, { status: "pending", expiresAt: now + DEDUPE_TTL_MS });
    return true;
}

const sendEmail = async ({
    sendTo,
    subject,
    html,
    maxAttempts = DEFAULT_SYNC_ATTEMPTS,
    baseDelayMs = DEFAULT_RETRY_BASE_MS,
} = {}) => {
    const recipient = typeof sendTo === "string" ? sendTo.trim() : "";
    if (!recipient) {
        console.warn("Send email skipped: missing recipient");
        return null;
    }

    const cfg = resolveSmtpConfig();
    if (!cfg.valid) {
        resetEmailTransporterCache();
        console.warn(
            cfg.hasInvalidPort
                ? "Send email skipped: invalid SMTP_PORT configuration"
                : "Send email skipped: SMTP credentials not configured"
        );
        return null;
    }

    const attemptsCap = Math.min(
        MAX_EMAIL_RETRIES_CAP,
        Math.max(1, Number(maxAttempts) || DEFAULT_SYNC_ATTEMPTS)
    );
    const delayBase = Math.max(0, Number(baseDelayMs) || 0);

    for (let attempt = 1; attempt <= attemptsCap; attempt++) {
        const transporter = getOrCreateCachedTransporter(cfg);
        if (!transporter) return null;

        try {
            const info = await transporter.sendMail({
                from: cfg.from,
                to: recipient,
                subject,
                html,
            });
            return info;
        } catch (error) {
            const permanent = isPermanentSmtpError(error);
            if (permanent) {
                // Evict cached transporter on auth errors so rotated credentials take effect cleanly
                resetEmailTransporterCache();
            }

            const safeMsg = sanitizeErrorMessage(error?.message, cfg.pass);
            console.error(
                `Send email error (attempt ${attempt}/${attemptsCap}):`,
                error?.code || "SMTP_ERROR",
                error?.responseCode || "",
                safeMsg
            );

            if (permanent || attempt >= attemptsCap) {
                return null;
            }

            const waitMs = delayBase * Math.pow(2, attempt - 1);
            if (waitMs > 0) {
                await sleep(waitMs);
            }
        }
    }

    return null;
};

/**
 * Non-blocking email dispatch with bounded retries and optional in-memory deduplication.
 * Never throws or blocks the caller's HTTP response.
 */
export function sendEmailInBackground(
    payload,
    {
        dedupeKey = null,
        maxAttempts = DEFAULT_BG_ATTEMPTS,
        baseDelayMs = DEFAULT_RETRY_BASE_MS,
        label = "background",
    } = {}
) {
    if (!payload || typeof payload !== "object" || !payload.sendTo) {
        return { scheduled: false, duplicate: false };
    }

    if (dedupeKey && !claimBackgroundDedupeKey(dedupeKey)) {
        return { scheduled: false, duplicate: true };
    }

    // shortcut: in-process non-blocking dispatch without persistent outbox; switch to persistent queue if guaranteed cross-restart delivery is required
    setImmediate(() => {
        sendEmail({
            ...payload,
            maxAttempts,
            baseDelayMs,
        })
            .then((info) => {
                if (dedupeKey && backgroundDedupeMap.has(dedupeKey)) {
                    backgroundDedupeMap.set(dedupeKey, {
                        status: info ? "sent" : "failed",
                        expiresAt: Date.now() + DEDUPE_TTL_MS,
                    });
                }
            })
            .catch((err) => {
                console.error(`[sendEmailInBackground:${label}] unexpected error:`, err?.code || "ERR");
            });
    });

    return { scheduled: true, duplicate: false };
}

export default sendEmail;
