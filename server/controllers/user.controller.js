import crypto from 'crypto';
import bcryptjs from 'bcryptjs';
import jwt from 'jsonwebtoken';
import sendEmail, { sendEmailInBackground } from '../config/sendEmail.js';
import UserModel from '../models/user.model.js';
import OrderModel from '../models/order.model.js';
import verifyEmailTemplate from './../utils/verifyEmailTemplate.js';
import generatedAccessToken from '../utils/generatedAccessToken.js';
import generatedRefreshToken from '../utils/generatedRefreshToken.js';
import uploadImageCloudinary from '../utils/uploadImageCloudinary.js';
import generatedOtp from '../utils/generatedOtp.js';
import forgotPasswordTemplate from '../utils/forgotPasswordTemplate.js';
import welcomeEmailTemplate from '../utils/welcomeEmailTemplate.js';
import { emitAccountRevoked } from '../socket/appSocket.js';
import { getOrderGrossRevenue, computeUnappliedDepositSummary } from '../utils/depositRevenue.js';
import {
    isValidEmail,
    isValidVNPhone,
    normalizeVNPhone,
    isValidHttpUrl,
    validatePasswordStrength,
    hashToken,
    safeEqual,
    extractBearerToken,
    getCookieOptions,
    handleControllerError,
    parsePagination,
    parseVNDate,
    isValidObjectIdStr,
    getVietnamNowParts,
} from '../utils/validation.js';

const ACCESS_COOKIE_MAX_AGE = 1 * 3600 * 1000;
const REFRESH_COOKIE_MAX_AGE = 7 * 86400 * 1000;
const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_COOLDOWN_KEYS = 10_000;
const INTERNAL_STAFF_ROLES = ['MANAGER', 'WAITER', 'CHEF', 'CASHIER'];
const ALLOWED_USER_STATUS_FILTERS = ['ALL', 'Active', 'Suspended', 'Locked', 'Inactive'];
const ALLOWED_USER_STATUSES = ['Active', 'Suspended', 'Inactive'];
const INVALID_CRED_MSG = "Email hoặc mật khẩu không chính xác";
const INVALID_RESET_MSG = "Phiên đặt lại mật khẩu không hợp lệ hoặc đã hết hạn. Vui lòng xác thực lại mã OTP.";
const SAFE_USER_SELECT =
    '-password -refresh_token -forgot_password_otp -forgot_password_expiry -forgot_password_otp_attempts -forgot_password_verified_at -password_verified_at -reset_password_token_hash -pendingEmail -verify_email_token_hash -tokenVersion';

// shortcut: in-memory per-email resend cooldown; move to Redis on multi-instance deploy
const resendCooldownMap = new Map();

const escapeRegex = (str = '') => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const findUserByEmailInsensitive = (email = '') => {
    const trimmed = String(email).trim();
    return UserModel.findOne({ email: new RegExp(`^${escapeRegex(trimmed)}$`, 'i') });
};

const isAccountRestricted = (user) =>
    !user || user.status !== 'Active' || ['inactive', 'suspended'].includes(user.employeeStatus);

const isDisallowedSessionToken = (decoded) =>
    decoded?.type === 'reset_password' || decoded?.purpose === 'verify_email';

const mintVerifyEmailToken = (userId, email) =>
    jwt.sign(
        {
            id: userId.toString(),
            email: email.toLowerCase().trim(),
            jti: crypto.randomUUID(),
            purpose: 'verify_email',
        },
        process.env.SECRET_KEY_ACCESS_TOKEN,
        { expiresIn: '24h' }
    );

// Register Controller
export async function registerUserController(req, res) {
    try {
        const { name, email, password, mobile } = req.body || {};

        if (
            typeof name !== 'string' ||
            typeof email !== 'string' ||
            typeof password !== 'string' ||
            typeof mobile !== 'string'
        ) {
            return res.status(400).json({
                message: "Vui lòng nhập đầy đủ các trường bắt buộc hợp lệ",
                error: true,
                success: false
            });
        }

        const trimmedName = name.trim();
        if (trimmedName.length < 2 || trimmedName.length > 100) {
            return res.status(400).json({
                message: "Họ tên phải từ 2 đến 100 ký tự",
                error: true,
                success: false
            });
        }

        const normalizedEmail = email.toLowerCase().trim();
        if (!isValidEmail(normalizedEmail)) {
            return res.status(400).json({
                message: "Định dạng email không hợp lệ",
                error: true,
                success: false
            });
        }

        if (!isValidVNPhone(mobile)) {
            return res.status(400).json({
                message: "Số điện thoại Việt Nam không hợp lệ (10 chữ số, đầu 03/05/07/08/09)",
                error: true,
                success: false
            });
        }
        const normalizedMobile = normalizeVNPhone(mobile);

        const pwErr = validatePasswordStrength(password);
        if (pwErr) {
            return res.status(400).json({
                message: pwErr,
                error: true,
                success: false
            });
        }

        const user = await findUserByEmailInsensitive(normalizedEmail);
        if (user) {
            return res.status(409).json({
                message: "Email đã tồn tại",
                error: true,
                success: false
            });
        }

        const phoneExists = await UserModel.findOne({ mobile: normalizedMobile });
        if (phoneExists) {
            return res.status(409).json({
                message: "Số điện thoại này đã được sử dụng",
                error: true,
                success: false
            });
        }

        const salt = await bcryptjs.genSalt(10);
        const hashPassword = await bcryptjs.hash(password, salt);

        const newUser = new UserModel({
            name: trimmedName,
            email: normalizedEmail,
            password: hashPassword,
            mobile: normalizedMobile,
        });

        const verifyToken = mintVerifyEmailToken(newUser._id, normalizedEmail);
        newUser.verify_email_token_hash = hashToken(verifyToken);

        const save = await newUser.save();

        const verifyEmailUrl = `${process.env.FRONTEND_URL}/verify-email?code=${encodeURIComponent(verifyToken)}`;
        const mailInfo = await sendEmail({
            sendTo: normalizedEmail,
            subject: "Xác nhận email từ RestoHub Restaurant",
            html: verifyEmailTemplate({
                name: trimmedName,
                url: verifyEmailUrl
            })
        });
        const emailSent = Boolean(mailInfo);

        return res.status(201).json({
            message: emailSent
                ? "Đăng ký thành công. Vui lòng kiểm tra email để xác nhận tài khoản."
                : "Đăng ký thành công, nhưng hiện chưa thể gửi email xác nhận. Vui lòng sử dụng chức năng gửi lại email xác nhận sau.",
            error: false,
            success: true,
            emailSent,
            data: {
                _id: save._id,
                name: save.name,
                email: save.email,
                mobile: save.mobile,
                emailSent,
            }
        });
    } catch (error) {
        return handleControllerError(res, error, "Đã xảy ra lỗi khi đăng ký tài khoản");
    }
}

// Resend Email Verification Link
export async function resendVerificationController(req, res) {
    try {
        const { email } = req.body || {};

        if (typeof email !== 'string' || !isValidEmail(email)) {
            return res.status(400).json({
                message: "Vui lòng nhập địa chỉ email hợp lệ",
                error: true,
                success: false
            });
        }

        const normalizedEmail = email.toLowerCase().trim();
        const now = Date.now();
        const lastSentAt = resendCooldownMap.get(normalizedEmail);
        if (lastSentAt && now - lastSentAt < RESEND_COOLDOWN_MS) {
            const retryAfterSec = Math.max(1, Math.ceil((RESEND_COOLDOWN_MS - (now - lastSentAt)) / 1000));
            res.setHeader('Retry-After', String(retryAfterSec));
            return res.status(429).json({
                message: `Vui lòng đợi ${retryAfterSec} giây trước khi yêu cầu gửi lại email xác nhận.`,
                error: true,
                success: false
            });
        }

        if (resendCooldownMap.size >= MAX_COOLDOWN_KEYS) {
            const oldest = resendCooldownMap.keys().next().value;
            if (oldest !== undefined) resendCooldownMap.delete(oldest);
        }
        resendCooldownMap.set(normalizedEmail, now);

        const genericMsg = "Nếu email tồn tại và chưa được xác thực, liên kết xác nhận mới đã được gửi.";
        const user = await findUserByEmailInsensitive(normalizedEmail);

        if (!user || isAccountRestricted(user) || user.verify_email) {
            return res.status(200).json({
                message: genericMsg,
                error: false,
                success: true,
                emailSent: false
            });
        }

        const verifyToken = mintVerifyEmailToken(user._id, user.email);
        await UserModel.updateOne(
            { _id: user._id },
            { $set: { verify_email_token_hash: hashToken(verifyToken) } }
        );

        const verifyEmailUrl = `${process.env.FRONTEND_URL}/verify-email?code=${encodeURIComponent(verifyToken)}`;
        const mailInfo = await sendEmail({
            sendTo: user.email,
            subject: "Xác nhận email từ RestoHub Restaurant",
            html: verifyEmailTemplate({
                name: user.name,
                url: verifyEmailUrl
            })
        });
        const emailSent = Boolean(mailInfo);

        return res.status(200).json({
            message: emailSent
                ? genericMsg
                : "Hệ thống hiện chưa thể gửi email xác nhận. Vui lòng thử lại sau.",
            error: false,
            success: true,
            emailSent
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi gửi lại email xác nhận");
    }
}

// Verify Email (single-use, supports initial verification & pendingEmail confirmation)
export async function verifyEmailController(req, res) {
    try {
        const { code } = req.body || {};

        if (typeof code !== 'string' || !code.trim()) {
            return res.status(400).json({
                message: "Thiếu mã xác nhận email hợp lệ",
                error: true,
                success: false
            });
        }

        const rawCode = code.trim();
        let decoded;
        try {
            decoded = jwt.verify(rawCode, process.env.SECRET_KEY_ACCESS_TOKEN);
        } catch (jwtErr) {
            if (jwtErr.name === 'TokenExpiredError') {
                return res.status(400).json({
                    message: "Liên kết xác nhận đã hết hạn (quá 24 giờ)",
                    error: true,
                    success: false
                });
            }
            return res.status(400).json({
                message: "Mã xác nhận không hợp lệ",
                error: true,
                success: false
            });
        }

        if (
            decoded?.purpose !== 'verify_email' ||
            !isValidObjectIdStr(decoded?.id) ||
            typeof decoded?.email !== 'string'
        ) {
            return res.status(400).json({
                message: "Mã xác nhận không hợp lệ",
                error: true,
                success: false
            });
        }

        const user = await UserModel.findById(decoded.id).select('+pendingEmail +verify_email_token_hash');
        if (!user || !user.verify_email_token_hash) {
            return res.status(400).json({
                message: "Mã xác nhận không hợp lệ hoặc đã được sử dụng",
                error: true,
                success: false
            });
        }

        const incomingHash = hashToken(rawCode);
        if (!safeEqual(user.verify_email_token_hash, incomingHash)) {
            return res.status(400).json({
                message: "Mã xác nhận không hợp lệ hoặc đã được sử dụng",
                error: true,
                success: false
            });
        }

        const tokenEmail = decoded.email.toLowerCase().trim();
        const currentEmail = String(user.email || '').toLowerCase().trim();
        const pendingEmail = user.pendingEmail ? String(user.pendingEmail).toLowerCase().trim() : null;

        if (pendingEmail && tokenEmail === pendingEmail) {
            const emailTaken = await UserModel.findOne({
                email: new RegExp(`^${escapeRegex(pendingEmail)}$`, 'i'),
                _id: { $ne: user._id }
            });
            if (emailTaken) {
                return res.status(409).json({
                    message: "Email này đã được sử dụng bởi tài khoản khác",
                    error: true,
                    success: false
                });
            }

            const updated = await UserModel.findOneAndUpdate(
                { _id: user._id, verify_email_token_hash: user.verify_email_token_hash },
                {
                    $set: {
                        email: pendingEmail,
                        pendingEmail: null,
                        verify_email: true,
                        verify_email_token_hash: null
                    }
                },
                { new: true }
            );
            if (!updated) {
                return res.status(400).json({
                    message: "Mã xác nhận không hợp lệ hoặc đã được sử dụng",
                    error: true,
                    success: false
                });
            }
        } else if (tokenEmail === currentEmail) {
            const updated = await UserModel.findOneAndUpdate(
                { _id: user._id, verify_email_token_hash: user.verify_email_token_hash },
                {
                    $set: {
                        verify_email: true,
                        verify_email_token_hash: null
                    }
                },
                { new: true }
            );
            if (!updated) {
                return res.status(400).json({
                    message: "Mã xác nhận không hợp lệ hoặc đã được sử dụng",
                    error: true,
                    success: false
                });
            }
        } else {
            return res.status(400).json({
                message: "Mã xác nhận không khớp với địa chỉ email hiện tại",
                error: true,
                success: false
            });
        }

        return res.json({
            message: "Xác nhận email thành công",
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi xác nhận email");
    }
}

// Login Controller
export async function loginController(req, res) {
    try {
        const { email, password } = req.body || {};

        if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
            return res.status(400).json({
                message: "Vui lòng nhập email và mật khẩu hợp lệ",
                error: true,
                success: false
            });
        }

        const user = await findUserByEmailInsensitive(email).select('+password');

        if (!user || !user.password) {
            return res.status(400).json({
                message: INVALID_CRED_MSG,
                error: true,
                success: false
            });
        }

        const checkPassword = await bcryptjs.compare(password, user.password);
        if (!checkPassword) {
            return res.status(400).json({
                message: INVALID_CRED_MSG,
                error: true,
                success: false
            });
        }

        if (isAccountRestricted(user)) {
            return res.status(403).json({
                message: user.status === "Suspended" || ["inactive", "suspended"].includes(user.employeeStatus)
                    ? "Tài khoản của bạn đã bị khóa hoặc tạm ngưng hoạt động. Vui lòng liên hệ Quản lý để được hỗ trợ"
                    : "Tài khoản hiện chưa được kích hoạt. Vui lòng liên hệ Quản lý",
                error: true,
                success: false
            });
        }

        if (!user.verify_email) {
            return res.status(400).json({
                message: "Tài khoản chưa được xác thực email. Vui lòng kiểm tra hộp thư và bấm liên kết kích hoạt trước khi đăng nhập",
                error: true,
                success: false
            });
        }

        const accessToken = await generatedAccessToken(user._id, user.tokenVersion || 0);
        const refreshToken = await generatedRefreshToken(user._id);

        await UserModel.findByIdAndUpdate(user._id, {
            last_login_date: new Date()
        });

        res.cookie('accessToken', accessToken, getCookieOptions(ACCESS_COOKIE_MAX_AGE));
        res.cookie('refreshToken', refreshToken, getCookieOptions(REFRESH_COOKIE_MAX_AGE));

        return res.json({
            message: "Đăng nhập thành công",
            error: false,
            success: true,
            data: {
                accessToken,
                refreshToken,
                role: user.role
            }
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi đăng nhập");
    }
}

// Logout Controller (rejects reset_password / verify_email tokens; revokes active accessTokens via tokenVersion bump)
export async function logoutController(req, res) {
    try {
        let userId = req.userId;

        if (!userId) {
            const candidates = [
                extractBearerToken(req.headers?.authorization),
                req.cookies?.accessToken,
                req.cookies?.refreshToken,
            ].filter((t) => typeof t === 'string' && t.length > 0);

            for (const rawToken of candidates) {
                let decoded = null;
                let matchedSecret = null;

                try {
                    decoded = jwt.verify(rawToken, process.env.SECRET_KEY_ACCESS_TOKEN);
                    matchedSecret = 'access';
                } catch {
                    try {
                        decoded = jwt.verify(rawToken, process.env.SECRET_KEY_REFRESH_TOKEN);
                        matchedSecret = 'refresh';
                    } catch {
                        decoded = null;
                    }
                }

                if (!decoded) continue;

                if (
                    isDisallowedSessionToken(decoded) ||
                    (matchedSecret === 'access' && decoded.purpose && decoded.purpose !== 'access') ||
                    (matchedSecret === 'refresh' && decoded.purpose && decoded.purpose !== 'refresh')
                ) {
                    return res.status(401).json({
                        message: "Token không hợp lệ cho thao tác đăng xuất",
                        error: true,
                        success: false
                    });
                }

                const candidateId = decoded.id || decoded._id;
                if (candidateId) {
                    userId = candidateId;
                    break;
                }
            }
        }

        const clearOptions = getCookieOptions();
        res.clearCookie("accessToken", clearOptions);
        res.clearCookie("refreshToken", clearOptions);

        if (userId && isValidObjectIdStr(String(userId))) {
            await UserModel.findByIdAndUpdate(userId, {
                $set: { refresh_token: "" },
                $inc: { tokenVersion: 1 }
            });
        }

        return res.json({
            message: "Đăng xuất thành công",
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi đăng xuất");
    }
}

// Upload User Avatar
export async function uploadAvatar(req, res) {
    try {
        const userId = req.userId;
        const image = req.file;

        if (!image) {
            return res.status(400).json({
                message: "Không có file ảnh được tải lên",
                success: false,
                error: true
            });
        }

        const upload = await uploadImageCloudinary(image);
        if (!upload?.success) {
            return res.status(upload?.statusCode || 502).json({
                message: upload?.error || "Lỗi khi tải ảnh lên",
                success: false,
                error: true
            });
        }

        const updateUser = await UserModel.findByIdAndUpdate(
            userId,
            { avatar: upload.data.url },
            { new: true }
        ).select(SAFE_USER_SELECT);

        if (!updateUser) {
            return res.status(404).json({
                message: "Người dùng không tồn tại",
                success: false,
                error: true
            });
        }

        return res.json({
            message: "Cập nhật ảnh đại diện thành công",
            success: true,
            error: false,
            data: {
                _id: userId,
                avatar: upload.data.url
            }
        });
    } catch (error) {
        return handleControllerError(res, error, "Đã xảy ra lỗi khi cập nhật ảnh đại diện");
    }
}

// Update User Details (email changes stored in pendingEmail until verified)
export async function updateUserDetails(req, res) {
    try {
        const userId = req.userId;
        const { name, email, mobile } = req.body || {};

        const user = await UserModel.findById(userId);
        if (!user) {
            return res.status(404).json({
                message: "Người dùng không tồn tại",
                error: true,
                success: false
            });
        }

        const updateFields = {};

        if (name !== undefined) {
            if (typeof name !== 'string') {
                return res.status(400).json({
                    message: "Họ tên phải là chuỗi ký tự",
                    error: true,
                    success: false
                });
            }
            const trimmedName = name.trim();
            if (trimmedName.length < 2 || trimmedName.length > 100) {
                return res.status(400).json({
                    message: "Họ tên phải từ 2 đến 100 ký tự",
                    error: true,
                    success: false
                });
            }
            updateFields.name = trimmedName;
        }

        if (mobile !== undefined && mobile !== null) {
            if (typeof mobile !== 'string') {
                return res.status(400).json({
                    message: "Số điện thoại phải là chuỗi ký tự",
                    error: true,
                    success: false
                });
            }
            if (mobile.trim() !== '') {
                if (!isValidVNPhone(mobile)) {
                    return res.status(400).json({
                        message: "Số điện thoại Việt Nam không hợp lệ (10 chữ số, đầu 03/05/07/08/09)",
                        error: true,
                        success: false
                    });
                }
                const normalizedMobile = normalizeVNPhone(mobile);
                if (normalizedMobile !== user.mobile) {
                    const existingPhone = await UserModel.findOne({
                        mobile: normalizedMobile,
                        _id: { $ne: userId }
                    });
                    if (existingPhone) {
                        return res.status(409).json({
                            message: "Số điện thoại này đã được sử dụng bởi tài khoản khác",
                            error: true,
                            success: false
                        });
                    }
                    updateFields.mobile = normalizedMobile;
                }
            }
        }

        let pendingEmailTarget = null;
        let pendingVerifyToken = null;

        if (email !== undefined) {
            if (typeof email !== 'string') {
                return res.status(400).json({
                    message: "Email phải là chuỗi ký tự",
                    error: true,
                    success: false
                });
            }
            const normalizedEmail = email.toLowerCase().trim();
            if (!normalizedEmail) {
                return res.status(400).json({
                    message: "Email không được để trống",
                    error: true,
                    success: false
                });
            }
            if (!isValidEmail(normalizedEmail)) {
                return res.status(400).json({
                    message: "Định dạng email không hợp lệ",
                    error: true,
                    success: false
                });
            }
            if (normalizedEmail !== String(user.email || '').toLowerCase().trim()) {
                const existingEmail = await UserModel.findOne({
                    email: new RegExp(`^${escapeRegex(normalizedEmail)}$`, 'i'),
                    _id: { $ne: userId }
                });
                if (existingEmail) {
                    return res.status(409).json({
                        message: "Email này đã được sử dụng bởi tài khoản khác",
                        error: true,
                        success: false
                    });
                }
                pendingEmailTarget = normalizedEmail;
                pendingVerifyToken = mintVerifyEmailToken(user._id, normalizedEmail);
                updateFields.pendingEmail = normalizedEmail;
                updateFields.verify_email_token_hash = hashToken(pendingVerifyToken);
            }
        }

        const updateUser = await UserModel.findByIdAndUpdate(
            userId,
            { $set: updateFields },
            { new: true, runValidators: true }
        ).select(SAFE_USER_SELECT);

        if (pendingEmailTarget && pendingVerifyToken) {
            const verifyUrl = `${process.env.FRONTEND_URL}/verify-email?code=${encodeURIComponent(pendingVerifyToken)}`;
            const mailInfo = await sendEmail({
                sendTo: pendingEmailTarget,
                subject: "Xác nhận địa chỉ email mới - RestoHub Restaurant",
                html: verifyEmailTemplate({
                    name: updateFields.name || user.name,
                    url: verifyUrl
                })
            });
            const emailSent = Boolean(mailInfo);

            return res.json({
                message: emailSent
                    ? "Cập nhật thông tin thành công. Vui lòng kiểm tra email mới để xác nhận thay đổi địa chỉ email."
                    : "Cập nhật thông tin thành công, nhưng hiện chưa thể gửi email xác nhận địa chỉ email mới.",
                error: false,
                success: true,
                emailSent,
                pendingEmail: pendingEmailTarget,
                data: updateUser
            });
        }

        return res.json({
            message: "Cập nhật thông tin thành công",
            error: false,
            success: true,
            data: updateUser
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi cập nhật thông tin");
    }
}

// Forgot Password API (not login)
export async function forgotPasswordController(req, res) {
    try {
        const { email } = req.body || {};

        if (typeof email !== 'string' || !isValidEmail(email)) {
            return res.status(400).json({
                message: "Vui lòng nhập địa chỉ email hợp lệ",
                error: true,
                success: false
            });
        }

        const genericMsg = "Nếu email tồn tại và đang hoạt động, mã OTP đã được gửi.";
        const user = await findUserByEmailInsensitive(email);

        if (!user) {
            return res.status(200).json({
                message: genericMsg,
                error: false,
                success: true,
                emailSent: false
            });
        }

        if (isAccountRestricted(user)) {
            return res.status(403).json({
                message: "Tài khoản đã bị khóa hoặc ngừng hoạt động",
                error: true,
                success: false
            });
        }

        const otp = String(generatedOtp());
        const expireTime = new Date(Date.now() + OTP_TTL_MS);

        await UserModel.findByIdAndUpdate(user._id, {
            $set: {
                forgot_password_otp: hashToken(otp),
                forgot_password_expiry: expireTime,
                forgot_password_otp_attempts: 0,
                forgot_password_verified_at: null,
                reset_password_token_hash: null
            }
        });

        const mailInfo = await sendEmail({
            sendTo: user.email,
            subject: "Quên mật khẩu từ RestoHub Restaurant",
            html: forgotPasswordTemplate({
                name: user.name,
                otp
            })
        });
        const emailSent = Boolean(mailInfo);

        return res.status(200).json({
            message: emailSent
                ? genericMsg
                : "Hệ thống hiện chưa thể gửi email OTP. Vui lòng thử lại sau hoặc liên hệ hỗ trợ.",
            error: false,
            success: true,
            emailSent
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi yêu cầu đặt lại mật khẩu");
    }
}

// Verify Forgot Password Otp
export async function verifyForgotPasswordOtp(req, res) {
    try {
        const { email, otp } = req.body || {};

        if (typeof email !== 'string' || typeof otp !== 'string' || !email.trim() || !otp.trim()) {
            return res.status(400).json({
                message: "Vui lòng nhập email và mã OTP hợp lệ",
                error: true,
                success: false
            });
        }

        const user = await findUserByEmailInsensitive(email)
            .select('+forgot_password_otp +forgot_password_expiry +forgot_password_otp_attempts');

        if (!user) {
            return res.status(400).json({
                message: "Email hoặc mã OTP không chính xác",
                error: true,
                success: false
            });
        }

        if (isAccountRestricted(user)) {
            return res.status(403).json({
                message: "Tài khoản đã bị khóa hoặc ngừng hoạt động",
                error: true,
                success: false
            });
        }

        if (!user.forgot_password_otp || !user.forgot_password_expiry) {
            return res.status(400).json({
                message: "Mã OTP không tồn tại hoặc đã hết hạn. Vui lòng yêu cầu mã mới.",
                error: true,
                success: false
            });
        }

        if (new Date(user.forgot_password_expiry).getTime() < Date.now()) {
            await UserModel.updateOne(
                { _id: user._id },
                {
                    $set: {
                        forgot_password_otp: null,
                        forgot_password_expiry: null,
                        forgot_password_otp_attempts: 0
                    }
                }
            );
            return res.status(400).json({
                message: "Mã OTP đã hết hạn",
                error: true,
                success: false
            });
        }

        if ((user.forgot_password_otp_attempts || 0) >= MAX_OTP_ATTEMPTS) {
            await UserModel.updateOne(
                { _id: user._id },
                { $set: { forgot_password_otp: null, forgot_password_expiry: null } }
            );
            return res.status(429).json({
                message: "Bạn đã nhập sai OTP quá 5 lần. Vui lòng yêu cầu mã mới.",
                error: true,
                success: false
            });
        }

        const incomingHash = hashToken(otp.trim());
        if (!safeEqual(user.forgot_password_otp, incomingHash)) {
            const updated = await UserModel.findByIdAndUpdate(
                user._id,
                { $inc: { forgot_password_otp_attempts: 1 } },
                { new: true }
            ).select('+forgot_password_otp_attempts');

            if ((updated?.forgot_password_otp_attempts || 0) >= MAX_OTP_ATTEMPTS) {
                await UserModel.updateOne(
                    { _id: user._id },
                    { $set: { forgot_password_otp: null, forgot_password_expiry: null } }
                );
                return res.status(429).json({
                    message: "Bạn đã nhập sai OTP quá 5 lần. Vui lòng yêu cầu mã mới.",
                    error: true,
                    success: false
                });
            }

            return res.status(400).json({
                message: "Mã OTP không chính xác",
                error: true,
                success: false
            });
        }

        const resetToken = jwt.sign(
            { id: user._id.toString(), jti: crypto.randomUUID(), type: 'reset_password' },
            process.env.SECRET_KEY_ACCESS_TOKEN,
            { expiresIn: '15m' }
        );

        const consumed = await UserModel.findOneAndUpdate(
            {
                _id: user._id,
                forgot_password_otp: user.forgot_password_otp,
                forgot_password_expiry: { $gte: new Date() }
            },
            {
                $set: {
                    forgot_password_otp: null,
                    forgot_password_expiry: null,
                    forgot_password_otp_attempts: 0,
                    forgot_password_verified_at: new Date(),
                    reset_password_token_hash: hashToken(resetToken)
                }
            },
            { new: true }
        );

        if (!consumed) {
            return res.status(400).json({
                message: "Mã OTP đã được sử dụng hoặc đã hết hạn",
                error: true,
                success: false
            });
        }

        return res.json({
            message: "Xác nhận mã OTP thành công",
            error: false,
            success: true,
            data: {
                email: user.email,
                resetToken
            }
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi xác thực mã OTP");
    }
}

// Verify Password
export async function verifyPassword(req, res) {
    try {
        const { password } = req.body || {};
        const userId = req.userId;

        if (typeof password !== 'string' || !password) {
            return res.status(400).json({
                message: "Vui lòng nhập mật khẩu hiện tại hợp lệ",
                error: true,
                success: false
            });
        }

        const user = await UserModel.findById(userId).select('+password');
        if (!user) {
            return res.status(404).json({
                message: "Người dùng không tồn tại",
                error: true,
                success: false
            });
        }

        if (!user.password) {
            return res.status(400).json({
                message: "Tài khoản đăng nhập qua Google chưa thiết lập mật khẩu. Vui lòng dùng tính năng Quên mật khẩu để tạo mật khẩu mới.",
                error: true,
                success: false
            });
        }

        const isPasswordValid = await bcryptjs.compare(password, user.password);
        if (!isPasswordValid) {
            return res.status(400).json({
                message: "Mật khẩu không chính xác",
                error: true,
                success: false
            });
        }

        user.password_verified_at = new Date();
        await user.save();

        return res.json({
            message: "Xác thực mật khẩu thành công",
            error: false,
            success: true,
            email: user.email,
            userId: user._id,
            data: {
                email: user.email,
                userId: user._id
            }
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi xác thực mật khẩu");
    }
}

// Change Password
export async function changePassword(req, res) {
    try {
        const userId = req.userId;
        const { newPassword, confirmNewPassword, oldPassword } = req.body || {};

        if (!userId) {
            return res.status(401).json({
                message: "Yêu cầu xác thực tài khoản",
                error: true,
                success: false
            });
        }

        if (typeof newPassword !== 'string' || typeof confirmNewPassword !== 'string') {
            return res.status(400).json({
                message: "Vui lòng nhập mật khẩu mới và xác nhận mật khẩu hợp lệ",
                error: true,
                success: false
            });
        }

        if (oldPassword !== undefined && typeof oldPassword !== 'string') {
            return res.status(400).json({
                message: "Mật khẩu hiện tại phải là chuỗi ký tự",
                error: true,
                success: false
            });
        }

        if (newPassword !== confirmNewPassword) {
            return res.status(400).json({
                message: "Mật khẩu mới và mật khẩu xác nhận không khớp",
                error: true,
                success: false
            });
        }

        const pwErr = validatePasswordStrength(newPassword);
        if (pwErr) {
            return res.status(400).json({
                message: pwErr,
                error: true,
                success: false
            });
        }

        const user = await UserModel.findById(userId).select('+password +password_verified_at');
        if (!user) {
            return res.status(404).json({ message: "Người dùng không tồn tại", error: true, success: false });
        }

        if (!user.password) {
            return res.status(400).json({
                message: "Tài khoản đăng nhập qua Google chưa thiết lập mật khẩu. Vui lòng dùng tính năng Quên mật khẩu để tạo mật khẩu mới.",
                error: true,
                success: false
            });
        }

        // Verify authorization BEFORE checking if newPassword matches old password (prevents password oracle)
        let isAuthorized = false;
        if (oldPassword !== undefined && oldPassword !== '') {
            isAuthorized = await bcryptjs.compare(oldPassword, user.password);
        } else if (
            user.password_verified_at &&
            Date.now() - new Date(user.password_verified_at).getTime() < 15 * 60 * 1000
        ) {
            isAuthorized = true;
        }

        if (!isAuthorized) {
            return res.status(403).json({
                message: "Vui lòng xác thực mật khẩu hiện tại trước khi đổi mật khẩu",
                error: true,
                success: false
            });
        }

        const isSameAsOld = await bcryptjs.compare(newPassword, user.password);
        if (isSameAsOld) {
            return res.status(400).json({
                message: "Mật khẩu mới không được trùng với mật khẩu cũ",
                error: true,
                success: false
            });
        }

        const salt = await bcryptjs.genSalt(10);
        const nextTokenVersion = (user.tokenVersion || 0) + 1;
        user.password = await bcryptjs.hash(newPassword, salt);
        user.password_verified_at = null;
        user.refresh_token = "";
        user.mustChangePassword = false;
        user.tokenVersion = nextTokenVersion;
        await user.save();

        const accessToken = await generatedAccessToken(user._id, nextTokenVersion);
        const refreshToken = await generatedRefreshToken(user._id);

        res.cookie('accessToken', accessToken, getCookieOptions(ACCESS_COOKIE_MAX_AGE));
        res.cookie('refreshToken', refreshToken, getCookieOptions(REFRESH_COOKIE_MAX_AGE));

        return res.json({
            message: "Mật khẩu đã được cập nhật thành công",
            error: false,
            success: true,
            data: {
                accessToken,
                refreshToken
            }
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi đổi mật khẩu");
    }
}

// Reset the Password
export async function resetPassword(req, res) {
    try {
        const { email, newPassword, confirmNewPassword, resetToken } = req.body || {};

        if (
            typeof email !== 'string' ||
            typeof newPassword !== 'string' ||
            typeof confirmNewPassword !== 'string' ||
            !email.trim()
        ) {
            return res.status(400).json({
                message: "Vui lòng nhập đầy đủ các trường bắt buộc hợp lệ",
                error: true,
                success: false
            });
        }

        if (resetToken !== undefined && typeof resetToken !== 'string') {
            return res.status(400).json({
                message: "Token đặt lại mật khẩu không hợp lệ",
                error: true,
                success: false
            });
        }

        if (newPassword !== confirmNewPassword) {
            return res.status(400).json({
                message: "Mật khẩu mới và mật khẩu xác nhận phải giống nhau.",
                error: true,
                success: false
            });
        }

        const pwErr = validatePasswordStrength(newPassword);
        if (pwErr) {
            return res.status(400).json({
                message: pwErr,
                error: true,
                success: false
            });
        }

        const user = await findUserByEmailInsensitive(email)
            .select('+reset_password_token_hash +forgot_password_verified_at +password');

        if (!user) {
            return res.status(403).json({
                message: INVALID_RESET_MSG,
                error: true,
                success: false
            });
        }

        if (isAccountRestricted(user)) {
            return res.status(403).json({
                message: "Tài khoản đã bị khóa hoặc ngừng hoạt động",
                error: true,
                success: false
            });
        }

        let isAuthorized = false;
        if (resetToken && user.reset_password_token_hash && user.forgot_password_verified_at) {
            try {
                const decoded = jwt.verify(resetToken, process.env.SECRET_KEY_ACCESS_TOKEN);
                if (
                    decoded?.type === 'reset_password' &&
                    decoded?.id === user._id.toString() &&
                    safeEqual(user.reset_password_token_hash, hashToken(resetToken))
                ) {
                    isAuthorized = true;
                }
            } catch {
                isAuthorized = false;
            }
        }

        if (!isAuthorized) {
            return res.status(403).json({
                message: INVALID_RESET_MSG,
                error: true,
                success: false
            });
        }

        const salt = await bcryptjs.genSalt(10);
        const hashedPassword = await bcryptjs.hash(newPassword, salt);

        const updated = await UserModel.findOneAndUpdate(
            { _id: user._id, reset_password_token_hash: user.reset_password_token_hash },
            {
                $set: {
                    password: hashedPassword,
                    verify_email: true,
                    refresh_token: "",
                    mustChangePassword: false,
                    forgot_password_verified_at: null,
                    forgot_password_otp: null,
                    forgot_password_expiry: null,
                    forgot_password_otp_attempts: 0,
                    reset_password_token_hash: null
                },
                $inc: { tokenVersion: 1 }
            },
            { new: true }
        );

        if (!updated) {
            return res.status(403).json({
                message: INVALID_RESET_MSG,
                error: true,
                success: false
            });
        }

        emitAccountRevoked(
            user._id,
            "Mật khẩu tài khoản đã được đặt lại. Vui lòng đăng nhập lại bằng mật khẩu mới."
        );

        return res.json({
            message: "Mật khẩu đã được cập nhật",
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi đặt lại mật khẩu");
    }
}

// Refresh Token API Controller (header with cookie fallback, SHA-256 compare, reuse detection & rotation)
export async function refreshTokenController(req, res) {
    try {
        const headerToken = extractBearerToken(req?.headers?.authorization);
        const cookieToken = typeof req?.cookies?.refreshToken === 'string' && req.cookies.refreshToken
            ? req.cookies.refreshToken
            : null;

        if (!headerToken && !cookieToken) {
            return res.status(401).json({
                message: "Token không hợp lệ",
                error: true,
                success: false
            });
        }

        let validToken = null;
        let verifyToken = null;
        const candidates = [headerToken, cookieToken].filter(
            (t, idx, arr) => Boolean(t) && arr.indexOf(t) === idx
        );

        for (const candidate of candidates) {
            try {
                const decoded = jwt.verify(candidate, process.env.SECRET_KEY_REFRESH_TOKEN);
                if (
                    isDisallowedSessionToken(decoded) ||
                    (decoded?.purpose && decoded.purpose !== 'refresh')
                ) {
                    continue;
                }
                validToken = candidate;
                verifyToken = decoded;
                break;
            } catch {
                // Try fallback cookie token if header token failed
            }
        }

        if (!validToken || !verifyToken) {
            return res.status(401).json({
                message: "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại",
                error: true,
                success: false
            });
        }

        const userId = verifyToken.id || verifyToken._id;
        if (!userId || !isValidObjectIdStr(String(userId))) {
            return res.status(401).json({
                message: "Token không hợp lệ",
                error: true,
                success: false
            });
        }

        const user = await UserModel.findById(userId)
            .select('status employeeStatus tokenVersion +refresh_token');

        if (!user || isAccountRestricted(user)) {
            return res.status(401).json({
                message: "Phiên đăng nhập đã bị thu hồi hoặc tài khoản bị khóa",
                code: "TOKEN_REVOKED",
                error: true,
                success: false
            });
        }

        if (!user.refresh_token || !safeEqual(user.refresh_token, hashToken(validToken))) {
            // Possible rotated token reuse — revoke entire session
            await UserModel.updateOne(
                { _id: user._id },
                { $set: { refresh_token: "" }, $inc: { tokenVersion: 1 } }
            );
            return res.status(401).json({
                message: "Phiên đăng nhập đã bị thu hồi hoặc tài khoản bị khóa",
                code: "TOKEN_REVOKED",
                error: true,
                success: false
            });
        }

        const newAccessToken = await generatedAccessToken(user._id, user.tokenVersion || 0);
        const newRefreshToken = await generatedRefreshToken(user._id);

        res.cookie('accessToken', newAccessToken, getCookieOptions(ACCESS_COOKIE_MAX_AGE));
        res.cookie('refreshToken', newRefreshToken, getCookieOptions(REFRESH_COOKIE_MAX_AGE));

        return res.json({
            message: "Token mới đã được tạo",
            error: false,
            success: true,
            data: {
                accessToken: newAccessToken,
                refreshToken: newRefreshToken
            }
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi làm mới phiên đăng nhập");
    }
}

// Get Login User Details
export async function userDetails(req, res) {
    try {
        const userId = req.userId;

        const user = await UserModel.findById(userId).select(SAFE_USER_SELECT);
        if (!user) {
            return res.status(404).json({
                message: 'Người dùng không tồn tại',
                error: true,
                success: false
            });
        }

        return res.json({
            message: 'Chi tiết người dùng',
            data: user,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, 'Có lỗi xảy ra');
    }
}

// Google OAuth Login/Register Controller
export async function googleLoginController(req, res) {
    try {
        if (!process.env.GOOGLE_CLIENT_ID) {
            return res.status(503).json({
                message: "Đăng nhập Google chưa được cấu hình trên máy chủ",
                error: true,
                success: false
            });
        }

        const { accessToken } = req.body || {};
        if (typeof accessToken !== 'string' || !accessToken.trim()) {
            return res.status(400).json({
                message: "Thiếu Google Access Token hợp lệ",
                error: true,
                success: false
            });
        }

        const googleToken = accessToken.trim();
        const googleFetchOpts = {
            headers: { Authorization: `Bearer ${googleToken}` },
            signal: AbortSignal.timeout(8000),
        };

        const tokenInfoRes = await fetch('https://oauth2.googleapis.com/tokeninfo', googleFetchOpts);
        if (!tokenInfoRes.ok) {
            return res.status(401).json({
                message: "Access Token Google không hợp lệ hoặc đã hết hạn",
                error: true,
                success: false
            });
        }

        const tokenInfo = await tokenInfoRes.json();
        if (tokenInfo.aud !== process.env.GOOGLE_CLIENT_ID && tokenInfo.azp !== process.env.GOOGLE_CLIENT_ID) {
            return res.status(401).json({
                message: "Google Access Token không thuộc ứng dụng này",
                error: true,
                success: false
            });
        }

        const userInfoResponse = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: { Authorization: `Bearer ${googleToken}` },
            signal: AbortSignal.timeout(8000),
        });

        if (!userInfoResponse.ok) {
            return res.status(401).json({
                message: "Access Token Google không hợp lệ hoặc đã hết hạn",
                error: true,
                success: false
            });
        }

        const { sub, email: rawEmail, email_verified, name: rawName, picture } = await userInfoResponse.json();
        const googleId = typeof sub === 'string' ? sub.trim() : '';
        const email = typeof rawEmail === 'string' ? rawEmail.toLowerCase().trim() : '';

        if (!googleId || !email || !isValidEmail(email) || email_verified !== true) {
            return res.status(400).json({
                message: "Không lấy được thông tin email đã xác thực từ tài khoản Google",
                error: true,
                success: false
            });
        }

        const resolvedName =
            typeof rawName === 'string' && rawName.trim()
                ? rawName.trim().slice(0, 100)
                : email.split('@')[0];
        const safePicture = isValidHttpUrl(picture) ? picture.trim() : "";

        let user = await UserModel.findOne({ googleId });

        if (!user) {
            user = await findUserByEmailInsensitive(email);

            if (user) {
                if (INTERNAL_STAFF_ROLES.includes(user.role)) {
                    return res.status(403).json({
                        message: "Tài khoản nhân sự nội bộ không hỗ trợ tự động liên kết Google. Vui lòng đăng nhập bằng email và mật khẩu.",
                        error: true,
                        success: false
                    });
                }
                if (isAccountRestricted(user)) {
                    return res.status(403).json({
                        message: "Tài khoản đã bị khóa hoặc tạm ngưng hoạt động. Vui lòng liên hệ Quản lý",
                        error: true,
                        success: false
                    });
                }
                user.googleId = googleId;
                user.verify_email = true;
                if (!user.avatar && safePicture) user.avatar = safePicture;
                await user.save();
            } else {
                user = new UserModel({
                    name: resolvedName,
                    email,
                    googleId,
                    avatar: safePicture,
                    verify_email: true,
                    role: "USER",
                    status: "Active"
                });
                await user.save();

                sendEmailInBackground(
                    {
                        sendTo: email,
                        subject: "Chào mừng bạn đến với RestoHub Restaurant! 🎉",
                        html: welcomeEmailTemplate({
                            name: resolvedName,
                            loginUrl: process.env.FRONTEND_URL || "/"
                        })
                    },
                    { dedupeKey: `welcome:${user._id}`, label: "google_welcome" }
                );
            }
        }

        if (isAccountRestricted(user)) {
            return res.status(403).json({
                message: "Tài khoản đã bị khóa hoặc tạm ngưng hoạt động. Vui lòng liên hệ Quản lý",
                error: true,
                success: false
            });
        }

        const accessTokenJWT = await generatedAccessToken(user._id, user.tokenVersion || 0);
        const refreshToken = await generatedRefreshToken(user._id);

        await UserModel.findByIdAndUpdate(user._id, {
            last_login_date: new Date()
        });

        res.cookie('accessToken', accessTokenJWT, getCookieOptions(ACCESS_COOKIE_MAX_AGE));
        res.cookie('refreshToken', refreshToken, getCookieOptions(REFRESH_COOKIE_MAX_AGE));

        return res.json({
            message: "Đăng nhập Google thành công",
            error: false,
            success: true,
            data: {
                accessToken: accessTokenJWT,
                refreshToken,
                role: user.role
            }
        });
    } catch (error) {
        if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
            return res.status(504).json({
                message: "Hết thời gian kết nối tới dịch vụ xác thực Google",
                error: true,
                success: false
            });
        }
        return handleControllerError(res, error, "Lỗi xác thực Google");
    }
}

// Get customer analytics for reports
export async function getCustomerAnalytics(req, res) {
    try {
        const { startDate, endDate } = req.query || {};

        let parsedStart = null;
        let parsedEnd = null;

        if (startDate !== undefined && startDate !== '') {
            const parsed = parseVNDate(startDate);
            if (!parsed) {
                return res.status(400).json({
                    message: "Ngày bắt đầu (startDate) không hợp lệ (YYYY-MM-DD)",
                    error: true,
                    success: false
                });
            }
            parsedStart = parsed.startOfDay;
        }

        if (endDate !== undefined && endDate !== '') {
            const parsed = parseVNDate(endDate);
            if (!parsed) {
                return res.status(400).json({
                    message: "Ngày kết thúc (endDate) không hợp lệ (YYYY-MM-DD)",
                    error: true,
                    success: false
                });
            }
            parsedEnd = parsed.endOfDay;
        }

        if (parsedStart && parsedEnd && parsedStart > parsedEnd) {
            return res.status(400).json({
                message: "Ngày bắt đầu không được lớn hơn ngày kết thúc",
                error: true,
                success: false
            });
        }

        const orderQuery = {
            status: { $ne: 'cancelled' },
            isTemporary: { $ne: true },
            is_deleted: { $ne: true },
            $or: [
                { isPaid: true },
                { payment_status: { $in: ['Đã thanh toán', 'PAID', 'Thanh toán thành công'] } }
            ]
        };

        if (parsedStart || parsedEnd) {
            orderQuery.createdAt = {
                ...(parsedStart ? { $gte: parsedStart } : {}),
                ...(parsedEnd ? { $lte: parsedEnd } : {}),
            };
        }

        const orders = await OrderModel.find(orderQuery)
            .populate('userId', 'name email role createdAt')
            .sort({ createdAt: -1 });

        const customerStats = {};
        let totalGroupedCustomerOrders = 0;

        orders.forEach((order) => {
            if (!order.userId || order.userId.role !== 'USER') return;

            const userId = order.userId._id.toString();
            const groupKey = order.paymentId || order.orderId || order._id.toString();

            if (!customerStats[userId]) {
                customerStats[userId] = {
                    userId: order.userId._id,
                    name: order.userId.name,
                    email: order.userId.email,
                    orderGroups: new Set(),
                    orderCount: 0,
                    totalRevenue: 0,
                    joinedDate: order.userId.createdAt
                };
            }

            if (!customerStats[userId].orderGroups.has(groupKey)) {
                customerStats[userId].orderGroups.add(groupKey);
                customerStats[userId].orderCount += 1;
                totalGroupedCustomerOrders += 1;
            }
            customerStats[userId].totalRevenue += getOrderGrossRevenue(order);
        });

        // Include retained booking deposits not yet absorbed into paid orders (zero double-counting)
        const unappliedDeposits = await computeUnappliedDepositSummary({
            startDate: parsedStart,
            endDate: parsedEnd,
            userOnly: true,
        });
        for (const [uid, entry] of unappliedDeposits.unappliedByUser.entries()) {
            if (entry.role && entry.role !== 'USER') continue;
            if (!customerStats[uid]) {
                customerStats[uid] = {
                    userId: entry.userId,
                    name: entry.name,
                    email: entry.email,
                    orderGroups: new Set(),
                    orderCount: 0,
                    totalRevenue: 0,
                    joinedDate: entry.joinedDate,
                };
            }
            customerStats[uid].totalRevenue += entry.amount;
        }

        const customersArray = Object.values(customerStats).map(({ orderGroups, ...rest }) => rest);
        const orderingCustomers = customersArray.filter((c) => c.orderCount > 0);

        const topByOrders = [...orderingCustomers]
            .sort((a, b) => b.orderCount - a.orderCount)
            .slice(0, 10);

        const topByRevenue = [...customersArray]
            .filter((c) => c.totalRevenue > 0)
            .sort((a, b) => b.totalRevenue - a.totalRevenue)
            .slice(0, 10);

        const newCustomerCutoff = parsedStart || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
        const newCustomerQuery = {
            role: 'USER',
            createdAt: { $gte: newCustomerCutoff, ...(parsedEnd ? { $lte: parsedEnd } : {}) }
        };
        const newCustomers = await UserModel.countDocuments(newCustomerQuery);

        const returningCustomers = orderingCustomers.filter((c) => c.orderCount > 1).length;

        const allCustomerUsers = await UserModel.find({ role: 'USER' }).select('createdAt').lean();
        const customerGrowth = {};
        allCustomerUsers.forEach((customer) => {
            if (!customer.createdAt) return;
            const month = getVietnamNowParts(new Date(customer.createdAt)).todayStr.slice(0, 7);
            customerGrowth[month] = (customerGrowth[month] || 0) + 1;
        });

        return res.status(200).json({
            message: "Lấy phân tích khách hàng thành công",
            data: {
                summary: {
                    totalCustomers: allCustomerUsers.length,
                    activeOrderingCustomers: orderingCustomers.length,
                    newCustomers,
                    returningCustomers,
                    avgOrdersPerCustomer: orderingCustomers.length > 0
                        ? Number((totalGroupedCustomerOrders / orderingCustomers.length).toFixed(2))
                        : 0
                },
                topByOrders,
                topByRevenue,
                customerGrowth: Object.entries(customerGrowth)
                    .map(([month, count]) => ({ month, count }))
                    .sort((a, b) => a.month.localeCompare(b.month))
            },
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi lấy phân tích khách hàng");
    }
}

// PB05 - Quản lý tài khoản người dùng (Chỉ hiển thị tài khoản khách hàng USER)
export async function getAllUsersController(req, res) {
    try {
        const { search, status, page, limit } = req.query || {};

        if (search !== undefined && typeof search !== 'string') {
            return res.status(400).json({
                message: "Tham số search không hợp lệ",
                error: true,
                success: false
            });
        }

        if (status !== undefined && typeof status !== 'string') {
            return res.status(400).json({
                message: "Tham số status không hợp lệ",
                error: true,
                success: false
            });
        }

        if (status !== undefined && status !== '' && !ALLOWED_USER_STATUS_FILTERS.includes(status)) {
            return res.status(400).json({
                message: "Trạng thái lọc không hợp lệ (ALL, Active, Suspended, Locked, Inactive)",
                error: true,
                success: false
            });
        }

        const pg = parsePagination(page, limit, { defaultLimit: 20, maxLimit: 100 });
        if (pg.error) {
            return res.status(400).json({
                message: pg.error,
                error: true,
                success: false
            });
        }

        const query = { role: 'USER' };

        if (status && status !== 'ALL') {
            if (status === 'Active') {
                query.status = 'Active';
            } else if (status === 'Suspended' || status === 'Locked') {
                query.status = { $in: ['Suspended', 'Inactive'] };
            } else if (status === 'Inactive') {
                query.status = 'Inactive';
            }
        }

        if (search && search.trim()) {
            const searchRegex = new RegExp(escapeRegex(search.trim().slice(0, 120)), 'i');
            query.$or = [
                { name: searchRegex },
                { email: searchRegex },
                { mobile: searchRegex }
            ];
        }

        const [users, total] = await Promise.all([
            UserModel.find(query)
                .select(SAFE_USER_SELECT)
                .sort({ createdAt: -1 })
                .skip(pg.skip)
                .limit(pg.limit)
                .lean(),
            UserModel.countDocuments(query)
        ]);

        const [totalAll, totalVerified, totalActive, totalSuspended] = await Promise.all([
            UserModel.countDocuments({ role: 'USER' }),
            UserModel.countDocuments({ role: 'USER', verify_email: true }),
            UserModel.countDocuments({ role: 'USER', status: 'Active' }),
            UserModel.countDocuments({ role: 'USER', status: { $ne: 'Active' } })
        ]);

        return res.status(200).json({
            message: "Lấy danh sách tài khoản khách hàng thành công",
            data: {
                users,
                pagination: {
                    total,
                    page: pg.page,
                    limit: pg.limit,
                    totalPages: Math.max(1, Math.ceil(total / pg.limit))
                },
                stats: {
                    totalAll,
                    totalCustomers: totalAll,
                    totalVerified,
                    totalActive,
                    totalSuspended
                }
            },
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi lấy danh sách tài khoản khách hàng");
    }
}

// PB05 - Khóa / Mở khóa tài khoản người dùng & Hủy phiên đăng nhập ngay lập tức (Token revoked)
export async function updateUserStatusController(req, res) {
    try {
        const { userId, status } = req.body || {};

        if (!isValidObjectIdStr(userId)) {
            return res.status(400).json({
                message: "ID khách hàng không hợp lệ",
                error: true,
                success: false
            });
        }

        if (typeof status !== 'string' || !ALLOWED_USER_STATUSES.includes(status)) {
            return res.status(400).json({
                message: "Trạng thái không hợp lệ. Chỉ chấp nhận Active, Suspended hoặc Inactive",
                error: true,
                success: false
            });
        }

        if (req.userId && req.userId.toString() === userId.toString()) {
            return res.status(400).json({
                message: "Không thể tự khóa hoặc thay đổi trạng thái của chính tài khoản đang đăng nhập",
                error: true,
                success: false
            });
        }

        const targetUser = await UserModel.findById(userId);
        if (!targetUser) {
            return res.status(404).json({
                message: "Không tìm thấy tài khoản khách hàng",
                error: true,
                success: false
            });
        }

        if (targetUser.role !== 'USER') {
            return res.status(403).json({
                message: "Mục Quản lý tài khoản khách hàng chỉ áp dụng cho tài khoản khách hàng (USER). Nhân sự nội bộ được quản lý tại Quản lý hồ sơ nhân viên.",
                error: true,
                success: false
            });
        }

        targetUser.status = status;
        if (status !== 'Active') {
            targetUser.refresh_token = "";
            targetUser.tokenVersion = (targetUser.tokenVersion || 0) + 1;
        }
        await targetUser.save();

        if (status !== 'Active') {
            emitAccountRevoked(
                targetUser._id,
                "Tài khoản của bạn đã bị khóa bởi Quản lý. Phiên đăng nhập hiện tại đã bị hủy."
            );
        }

        return res.status(200).json({
            message: status === 'Active'
                ? `Đã mở khóa tài khoản của ${targetUser.name}`
                : `Đã khóa tài khoản ${targetUser.name} và thu hồi phiên đăng nhập`,
            data: {
                _id: targetUser._id,
                name: targetUser.name,
                email: targetUser.email,
                status: targetUser.status
            },
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi cập nhật trạng thái tài khoản");
    }
}
