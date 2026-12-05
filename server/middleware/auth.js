import jwt from "jsonwebtoken";
import UserModel from "../models/user.model.js";
import { extractBearerToken } from "../utils/validation.js";

const auth = async (req, res, next) => {
    const authHeader = req.headers?.authorization;
    const headerToken = extractBearerToken(authHeader);
    const token = headerToken || req.cookies?.accessToken;

    if (!token) {
        return res.status(401).json({
            success: false,
            error: true,
            message: "Yêu cầu xác thực"
        });
    }

    let decoded;
    try {
        decoded = jwt.verify(token, process.env.SECRET_KEY_ACCESS_TOKEN);
    } catch (err) {
        return res.status(401).json({
            success: false,
            error: true,
            message:
                err.name === "TokenExpiredError"
                    ? "Token hết hạn"
                    : "Token không hợp lệ"
        });
    }

    if (
        decoded?.type === "reset_password" ||
        decoded?.purpose === "verify_email" ||
        (decoded?.purpose && decoded.purpose !== "access")
    ) {
        return res.status(401).json({
            success: false,
            error: true,
            message: "Token không hợp lệ cho phiên đăng nhập"
        });
    }

    try {
        req.userId = decoded.id || decoded._id;

        const user = await UserModel.findById(req.userId)
            .select("role name email mobile verify_email employeeStatus status tokenVersion");

        if (!user) {
            return res.status(401).json({
                success: false,
                error: true,
                code: "TOKEN_REVOKED",
                message: "Người dùng không tồn tại"
            });
        }

        const currentTokenVersion = user.tokenVersion || 0;
        const tokenPayloadVersion = decoded.tokenVersion ?? 0;
        if (tokenPayloadVersion !== currentTokenVersion) {
            return res.status(401).json({
                success: false,
                error: true,
                code: "TOKEN_REVOKED",
                message: "Phiên đăng nhập đã bị hủy (Token revoked). Vui lòng đăng nhập lại."
            });
        }

        if (
            user.status !== "Active" ||
            ["inactive", "suspended"].includes(user.employeeStatus)
        ) {
            return res.status(403).json({
                success: false,
                error: true,
                code: "TOKEN_REVOKED",
                accountLocked: true,
                message: "Tài khoản của bạn đã bị khóa hoặc ngừng hoạt động"
            });
        }

        req.user = user;
        return next();
    } catch (dbErr) {
        console.error("[Auth Middleware DB Error]", dbErr);
        return res.status(500).json({
            success: false,
            error: true,
            message: "Lỗi máy chủ khi xác thực phiên đăng nhập"
        });
    }
};

export default auth;
