import "dotenv/config";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import morgan from "morgan";
import helmet from "helmet";
import http from "http";
import { Server } from "socket.io";
import connectDB from "./config/connectDB.js";
import userRouter from "./route/user.route.js";
import categoryRouter from "./route/category.route.js";
import subCategoryRouter from "./route/subCategory.route.js";
import uploadRouter from "./route/upload.route.js";
import productRouter from "./route/product.route.js";
import cartRouter from "./route/cart.route.js";
import orderRouter from './route/order.route.js';
import voucherRouter from './route/voucher.route.js';
import tableRouter from './route/table.route.js';
import bookingRouter from './route/booking.route.js';
import employeeRouter from './route/employee.route.js';
// Pruned unused legacy features: shift, attendance, performance, table-auth (QR table auto-login)
import tableOrderRouter from './route/tableOrder.route.js';
import chatRouter from './route/chat.route.js';
import supportChatRouter from './route/supportChat.route.js';
import notificationRouter from './route/notification.route.js';
import reviewRouter from './route/review.route.js';
import knowledgeRouter from './route/knowledge.route.js';
import { registerSupportChatSocket } from "./socket/supportChat.socket.js";
import { attachMongoSocketAdapter, initAppSocket } from "./socket/appSocket.js";
import {
    ensureDailyTableReset,
    resetStaleOccupiedTablesForNewDay,
    scheduleDailyTableReset,
} from "./utils/tableDailyReset.js";

const app = express();
const isVercel = process.env.VERCEL === "1";
const isProd = process.env.NODE_ENV === "production";
const rawTrustProxy = (process.env.TRUST_PROXY || "").trim().toLowerCase();

// Trust only the actual reverse proxy: 1 hop on Vercel edge, loopback (127.0.0.1/::1) behind local Caddy/Nginx in production
if (rawTrustProxy === "loopback") {
    app.set("trust proxy", "loopback");
} else if (rawTrustProxy === "1" || rawTrustProxy === "true") {
    app.set("trust proxy", 1);
} else if (rawTrustProxy === "false" || rawTrustProxy === "0") {
    app.set("trust proxy", false);
} else if (isVercel) {
    app.set("trust proxy", 1);
} else if (isProd) {
    app.set("trust proxy", "loopback");
}

const normalizeOrigin = (url) =>
    typeof url === "string" ? url.trim().replace(/\/+$/, "") : "";

const allowedOrigins = new Set(
    [
        "http://localhost:5173",
        "https://kltn-nhom-1.vercel.app",
        ...(process.env.FRONTEND_URL || "").split(","),
    ]
        .map(normalizeOrigin)
        .filter((origin) => origin && origin !== "*"),
);

const corsOptions = {
    origin(origin, callback) {
        if (!origin || allowedOrigins.has(normalizeOrigin(origin))) {
            return callback(null, true);
        }
        const err = new Error(`CORS blocked for origin: ${origin}`);
        err.status = 403;
        err.code = "CORS_NOT_ALLOWED";
        return callback(err);
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Chat-Token", "Idempotency-Key", "Accept-Language"],
    credentials: true,
    optionsSuccessStatus: 204,
};

app.use(cors(corsOptions));

app.use(express.json({ limit: "200kb" }));
// Express 5 leaves req.body undefined when request has no body or non-JSON Content-Type
const FORBIDDEN_BODY_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const hasForbiddenMongoKey = (value, depth = 0) => {
    if (depth > 20 || value === null || typeof value !== "object") return false;
    if (Array.isArray(value)) return value.some((item) => hasForbiddenMongoKey(item, depth + 1));
    for (const key of Object.keys(value)) {
        if (key.startsWith("$") || FORBIDDEN_BODY_KEYS.has(key)) return true;
        if (hasForbiddenMongoKey(value[key], depth + 1)) return true;
    }
    return false;
};
app.use((req, res, next) => {
    if (req.body === undefined) {
        req.body = {};
    } else if (hasForbiddenMongoKey(req.body)) {
        return res.status(400).json({
            message: "Dữ liệu đầu vào chứa khóa không hợp lệ",
            error: true,
            success: false,
        });
    }
    next();
});

app.use(cookieParser());
app.use(morgan('dev'));
app.use(
    helmet({
        crossOriginResourcePolicy: false,
    }),
);

const PORT = process.env.PORT || 8080;

app.get("/", (req, res) => {
    res.json({ message: "Server is running " + PORT });
});

app.use("/api", async (req, res, next) => {
    try {
        await connectDB();
        next();
    } catch (err) {
        next(err);
    }
});

app.use('/api/user', userRouter);
app.use('/api/category', categoryRouter);
app.use('/api/sub-category', subCategoryRouter);
app.use('/api/file', uploadRouter);
app.use('/api/product', productRouter);
app.use('/api/cart', cartRouter);
app.use('/api/order', orderRouter);
app.use('/api/voucher', voucherRouter);
app.use('/api/table', ensureDailyTableReset, tableRouter);
app.use('/api/booking', ensureDailyTableReset, bookingRouter);
app.use('/api/employee', employeeRouter);
app.use('/api/table-order', ensureDailyTableReset, tableOrderRouter);
app.use('/api/chat', chatRouter);
app.use('/api/support', supportChatRouter);
app.use('/api/notification', notificationRouter);
app.use('/api/review', reviewRouter);
app.use('/api/knowledge', knowledgeRouter);

// Catch-all JSON 404 handler (avoids Express default HTML error page)
app.use((req, res) => {
    return res.status(404).json({
        message: "Không tìm thấy đường dẫn API yêu cầu",
        error: true,
        success: false,
    });
});

// Central JSON error handler (malformed JSON, Multer errors, Mongoose ValidationError/CastError, etc.)
app.use((err, req, res, next) => {
    if (!err) return next();
    if (err.code === 'CORS_NOT_ALLOWED') {
        res.vary('Origin');
        return res.status(403).json({
            message: 'Origin không được phép truy cập theo chính sách CORS',
            error: true,
            success: false,
        });
    }
    if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
        return res.status(400).json({
            message: 'Dữ liệu JSON gửi lên không hợp lệ',
            error: true,
            success: false,
        });
    }
    if (err.type === 'entity.too.large') {
        return res.status(413).json({
            message: 'Dữ liệu gửi lên vượt quá dung lượng cho phép',
            error: true,
            success: false,
        });
    }
    if (err.name === 'MulterError') {
        const isSize = err.code === 'LIMIT_FILE_SIZE';
        return res.status(isSize ? 413 : 400).json({
            message: isSize
                ? 'Kích thước tệp vượt quá giới hạn 5MB'
                : 'Lỗi tải tệp lên: định dạng hoặc số lượng tệp không hợp lệ',
            error: true,
            success: false,
        });
    }
    if (err.code === 'INVALID_FILE_TYPE') {
        return res.status(400).json({
            message: err.message || 'Chỉ chấp nhận tệp ảnh JPEG, PNG, WebP hoặc GIF',
            error: true,
            success: false,
        });
    }
    if (err.name === 'ValidationError') {
        const firstMsg = Object.values(err.errors || {})[0]?.message;
        return res.status(400).json({
            message: firstMsg || 'Dữ liệu đầu vào không hợp lệ',
            error: true,
            success: false,
        });
    }
    if (err.name === 'CastError') {
        return res.status(400).json({
            message: 'Mã định danh không hợp lệ',
            error: true,
            success: false,
        });
    }
    if (err.code === 11000) {
        return res.status(409).json({
            message: 'Dữ liệu đã tồn tại',
            error: true,
            success: false,
        });
    }
    console.error('[Unhandled Express Error]', err);
    const status = err.status && err.status >= 400 && err.status < 500 ? err.status : 500;
    return res.status(status).json({
        message: status < 500 ? (err.message || 'Yêu cầu không hợp lệ') : 'Lỗi máy chủ',
        error: true,
        success: false,
    });
});

process.on('unhandledRejection', (reason) => {
    console.error('[UnhandledRejection]', reason);
});

if (!isVercel) {
    const httpServer = http.createServer(app);
    // Socket.io runs only on stateful Node servers; Vercel Serverless does not hold WebSockets
    const io = new Server(httpServer, {
        cors: {
            origin: corsOptions.origin,
            methods: ["GET", "POST"],
            credentials: true,
        },
    });
    registerSupportChatSocket(io);
    initAppSocket(io);

    connectDB()
        .then(async (mongoConnection) => {
            await attachMongoSocketAdapter(io, mongoConnection);
            let startupResetFailed = false;
            await resetStaleOccupiedTablesForNewDay().catch((err) => {
                startupResetFailed = true;
                console.error("[TableDailyReset] Startup error:", err?.message || err);
            });
            scheduleDailyTableReset({ initialRetryIfNeeded: startupResetFailed });
            httpServer.listen(PORT, () => {
                console.log("Server is running", PORT);
            });
        })
        .catch(() => {
            process.exit(1);
        });
}

export default app;