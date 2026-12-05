import "dotenv/config";
import nodemailer from "nodemailer";

const SMTP_TIMEOUTS = {
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
};

function resolveSmtpConfig() {
    const host = (process.env.SMTP_HOST || "").trim();
    const port = Number(process.env.SMTP_PORT || 0);
    const user = (process.env.SMTP_USER || process.env.EMAIL_USER || "").trim();
    const pass = (process.env.SMTP_PASS || process.env.EMAIL_PASS || "").trim();
    const from = (process.env.SMTP_FROM || "").trim() || (user ? `"RestoHub Restaurant" <${user}>` : "");
    return { host, port, user, pass, from };
}

export const createTransporter = () => {
    const { host, port, user, pass } = resolveSmtpConfig();
    if (!user || !pass) return null;

    if (host) {
        const resolvedPort = Number.isInteger(port) && port > 0 ? port : 587;
        return nodemailer.createTransport({
            host,
            port: resolvedPort,
            secure: resolvedPort === 465,
            auth: { user, pass },
            ...SMTP_TIMEOUTS,
        });
    }

    return nodemailer.createTransport({
        service: "gmail",
        auth: { user, pass },
        ...SMTP_TIMEOUTS,
    });
};

let cachedTransporter = null;
let cachedKey = "";

const sendEmail = async ({ sendTo, subject, html }) => {
    const { host, port, user, pass, from } = resolveSmtpConfig();
    if (!user || !pass) {
        console.warn("Send email skipped: SMTP credentials not configured");
        return null;
    }
    try {
        const nextKey = `${host}:${port}:${user}`;
        if (!cachedTransporter || cachedKey !== nextKey) {
            cachedTransporter = createTransporter();
            cachedKey = nextKey;
        }
        const info = await cachedTransporter.sendMail({
            from,
            to: sendTo,
            subject,
            html,
        });
        return info;
    } catch (error) {
        // Log only safe error metadata (never credentials or auth headers)
        console.error(
            "Send email error:",
            error?.code || "SMTP_ERROR",
            error?.responseCode || "",
            error?.message || "Unknown SMTP error"
        );
        return null;
    }
};

export default sendEmail;
