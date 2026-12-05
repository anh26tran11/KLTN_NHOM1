import crypto from 'crypto';
import bcryptjs from 'bcryptjs';
import UserModel from "../models/user.model.js";
import sendEmail from '../config/sendEmail.js';
import { emitAccountRevoked } from '../socket/appSocket.js';
import {
    isValidEmail,
    isValidVNPhone,
    normalizeVNPhone,
    escapeHtml,
    validatePasswordStrength,
    parseStrictNumber,
    parsePagination,
    isValidObjectIdStr,
    handleControllerError,
} from '../utils/validation.js';

const STAFF_ROLES = ['WAITER', 'CHEF', 'CASHIER'];
const ALL_INTERNAL_ROLES = ['MANAGER', 'WAITER', 'CHEF', 'CASHIER'];
const ALLOWED_ACCOUNT_STATUSES = ['Active', 'Inactive', 'Suspended'];
const ALLOWED_EMPLOYEE_STATUSES = ['active', 'suspended', 'inactive', 'on_leave'];
const SAFE_EMP_SELECT =
    '-password -refresh_token -forgot_password_otp -forgot_password_expiry -forgot_password_otp_attempts -forgot_password_verified_at -password_verified_at -reset_password_token_hash -pendingEmail -verify_email_token_hash -tokenVersion';
const MAX_EMP_ID_RETRIES = 5;
const DEFAULT_LIST_CAP = 500;

const ROLE_LABELS_VI = {
    WAITER: 'Nhân viên phục vụ',
    CHEF: 'Đầu bếp',
    CASHIER: 'Thu ngân',
    MANAGER: 'Quản lý',
};

const DEFAULT_POSITION_BY_ROLE = {
    WAITER: 'Phục vụ bàn',
    CHEF: 'Đầu bếp',
    CASHIER: 'Thu ngân',
    MANAGER: 'Quản lý nhà hàng',
};

const escapeRegex = (str = '') => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const isEmployeeIdDupError = (err) =>
    err?.code === 11000 &&
    (Boolean(err?.keyPattern?.employeeId) || String(err?.message || '').includes('employeeId'));

const parseValidDate = (raw) => {
    if (typeof raw === 'boolean' || Array.isArray(raw)) return null;
    if (typeof raw !== 'string' && typeof raw !== 'number' && !(raw instanceof Date)) return null;
    if (typeof raw === 'number' && !Number.isFinite(raw)) return null;
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
};

async function generateNextEmployeeId() {
    const existingEmployees = await UserModel.find({
        employeeId: { $ne: null }
    }).select('employeeId').lean();

    let maxNumber = 0;
    for (const emp of existingEmployees) {
        const match = String(emp.employeeId || '').match(/(\d+)$/);
        if (match) {
            const num = parseInt(match[1], 10);
            if (!isNaN(num) && num > maxNumber) {
                maxNumber = num;
            }
        }
    }
    return `EMP${String(maxNumber + 1).padStart(3, '0')}`;
}

function generateInitialPassword(length = 12) {
    const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const lower = 'abcdefghijkmnopqrstuvwxyz';
    const digits = '23456789';
    const symbols = '@#$%&*!?';
    const all = upper + lower + digits + symbols;
    const chars = [
        upper[crypto.randomInt(upper.length)],
        lower[crypto.randomInt(lower.length)],
        digits[crypto.randomInt(digits.length)],
        symbols[crypto.randomInt(symbols.length)],
    ];
    while (chars.length < length) {
        chars.push(all[crypto.randomInt(all.length)]);
    }
    for (let i = chars.length - 1; i > 0; i--) {
        const j = crypto.randomInt(i + 1);
        [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    return chars.join('');
}

function buildEmployeeCredentialsEmail({ name, employeeId, email, initialPassword, roleLabel, position, loginUrl }) {
    const safeName = escapeHtml(name);
    const safeEmployeeId = escapeHtml(employeeId);
    const safeEmail = escapeHtml(email);
    const safePassword = escapeHtml(initialPassword);
    const safeRoleLabel = escapeHtml(roleLabel);
    const safePosition = escapeHtml(position);
    const safeLoginUrl = escapeHtml(loginUrl);

    return `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e7e5e4; border-radius: 12px; overflow: hidden;">
            <div style="background: linear-gradient(135deg, #ea580c, #d97706); color: #ffffff; padding: 24px;">
                <h2 style="margin: 0; font-size: 20px;">Chào mừng đến với đội ngũ RestoHub Restaurant!</h2>
                <p style="margin: 6px 0 0; font-size: 14px; opacity: 0.92;">Thông tin khởi tạo hồ sơ & tài khoản nhân viên</p>
            </div>
            <div style="padding: 24px; color: #1c1917; line-height: 1.6;">
                <p>Xin chào <strong>${safeName}</strong>,</p>
                <p>Quản lý nhà hàng đã khởi tạo hồ sơ nhân sự và tài khoản truy cập hệ thống cho bạn với thông tin như sau:</p>
                <div style="background: #fafaf9; border: 1px solid #e7e5e4; border-radius: 10px; padding: 16px; margin: 16px 0;">
                    <p style="margin: 4px 0;"><strong>Mã nhân viên:</strong> ${safeEmployeeId}</p>
                    <p style="margin: 4px 0;"><strong>Vai trò công việc:</strong> ${safeRoleLabel}</p>
                    ${safePosition ? `<p style="margin: 4px 0;"><strong>Vị trí / Chức danh:</strong> ${safePosition}</p>` : ''}
                    <hr style="border: none; border-top: 1px solid #e7e5e4; margin: 12px 0;" />
                    <p style="margin: 4px 0;"><strong>Email đăng nhập:</strong> ${safeEmail}</p>
                    <p style="margin: 4px 0;"><strong>Mật khẩu ban đầu:</strong> <code style="background: #ffedd5; color: #9a3412; padding: 2px 8px; border-radius: 4px; font-weight: bold;">${safePassword}</code></p>
                </div>
                <p style="font-size: 14px; color: #57534e;">Vui lòng đăng nhập và đổi mật khẩu ngay trong lần truy cập đầu tiên để đảm bảo an toàn bảo mật tài khoản.</p>
                <div style="margin-top: 22px;">
                    <a href="${safeLoginUrl}" style="display: inline-block; background: #ea580c; color: #ffffff; text-decoration: none; font-weight: bold; padding: 10px 20px; border-radius: 8px;">Đăng nhập hệ thống</a>
                </div>
            </div>
            <div style="background: #f5f5f4; padding: 14px 24px; font-size: 12px; color: #78716c; text-align: center;">
                © ${new Date().getFullYear()} RestoHub Restaurant — Hệ thống quản lý nhà hàng
            </div>
        </div>
    `;
}

const stripSensitiveFields = (doc) => {
    const obj = doc.toObject();
    delete obj.password;
    delete obj.refresh_token;
    delete obj.forgot_password_otp;
    delete obj.forgot_password_expiry;
    delete obj.forgot_password_otp_attempts;
    delete obj.forgot_password_verified_at;
    delete obj.password_verified_at;
    delete obj.reset_password_token_hash;
    delete obj.pendingEmail;
    delete obj.verify_email_token_hash;
    delete obj.tokenVersion;
    return obj;
};

/**
 * PB16 - Lấy danh sách hồ sơ nhân viên nhà hàng (Manager only)
 */
export const getAllEmployees = async (req, res) => {
    try {
        const includeManagers = req.query?.includeManagers === 'true';
        const targetRoles = includeManagers ? ALL_INTERNAL_ROLES : STAFF_ROLES;
        const filter = { role: { $in: targetRoles } };

        const hasPaging = req.query?.page !== undefined || req.query?.limit !== undefined;
        if (hasPaging) {
            const pg = parsePagination(req.query.page, req.query.limit, { defaultLimit: 50, maxLimit: 100 });
            if (pg.error) {
                return res.status(400).json({ message: pg.error, error: true, success: false });
            }
            const [employees, total] = await Promise.all([
                UserModel.find(filter)
                    .select(SAFE_EMP_SELECT)
                    .sort({ createdAt: -1 })
                    .skip(pg.skip)
                    .limit(pg.limit),
                UserModel.countDocuments(filter),
            ]);
            return res.status(200).json({
                message: "Lấy danh sách hồ sơ nhân viên thành công",
                data: employees,
                pagination: {
                    total,
                    page: pg.page,
                    limit: pg.limit,
                    totalPages: Math.max(1, Math.ceil(total / pg.limit)),
                },
                error: false,
                success: true
            });
        }

        const employees = await UserModel.find(filter)
            .select(SAFE_EMP_SELECT)
            .sort({ createdAt: -1 })
            .limit(DEFAULT_LIST_CAP);

        return res.status(200).json({
            message: "Lấy danh sách hồ sơ nhân viên thành công",
            data: employees,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi lấy danh sách hồ sơ nhân viên");
    }
};

/**
 * PB16 - Lấy chi tiết hồ sơ nhân viên theo ID
 */
export const getEmployeeById = async (req, res) => {
    try {
        const { id } = req.params;

        if (!isValidObjectIdStr(id)) {
            return res.status(400).json({
                message: "ID nhân viên không hợp lệ",
                error: true,
                success: false
            });
        }

        const employee = await UserModel.findById(id).select(SAFE_EMP_SELECT);

        if (!employee || !ALL_INTERNAL_ROLES.includes(employee.role)) {
            return res.status(404).json({
                message: "Không tìm thấy hồ sơ nhân viên",
                error: true,
                success: false
            });
        }

        return res.status(200).json({
            message: "Lấy thông tin hồ sơ nhân viên thành công",
            data: employee,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi lấy thông tin hồ sơ nhân viên");
    }
};

/**
 * PB16 Tiêu chí 2 & Ràng buộc - Thêm hồ sơ nhân viên mới, tự động khởi tạo tài khoản và gửi thông tin đăng nhập ban đầu
 */
export const createEmployee = async (req, res) => {
    try {
        const { name, email, password, mobile, role, position, hireDate, salary, address } = req.body || {};

        if (
            typeof name !== 'string' ||
            typeof email !== 'string' ||
            typeof mobile !== 'string' ||
            typeof role !== 'string'
        ) {
            return res.status(400).json({
                message: "Vui lòng nhập đầy đủ Họ tên, Email, Số điện thoại và Vai trò nhân viên hợp lệ",
                error: true,
                success: false
            });
        }

        const trimmedName = name.trim();
        if (trimmedName.length < 2 || trimmedName.length > 100) {
            return res.status(400).json({
                message: "Họ tên nhân viên phải từ 2 đến 100 ký tự",
                error: true,
                success: false
            });
        }

        if (!STAFF_ROLES.includes(role)) {
            return res.status(400).json({
                message: "Vai trò hồ sơ nhân viên không hợp lệ. Chỉ chấp nhận Phục vụ (WAITER), Đầu bếp (CHEF) hoặc Thu ngân (CASHIER)",
                error: true,
                success: false
            });
        }

        const normalizedEmail = email.toLowerCase().trim();
        if (!isValidEmail(normalizedEmail)) {
            return res.status(400).json({
                message: "Định dạng Email không hợp lệ",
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

        if (position !== undefined && position !== null && typeof position !== 'string') {
            return res.status(400).json({ message: "Chức danh phải là chuỗi ký tự", error: true, success: false });
        }
        if (address !== undefined && address !== null && typeof address !== 'string') {
            return res.status(400).json({ message: "Địa chỉ phải là chuỗi ký tự", error: true, success: false });
        }
        if (password !== undefined && password !== null && typeof password !== 'string') {
            return res.status(400).json({ message: "Mật khẩu phải là chuỗi ký tự", error: true, success: false });
        }

        let parsedSalary = 0;
        if (salary !== undefined && salary !== null && salary !== '') {
            parsedSalary = parseStrictNumber(salary, { min: 0 });
            if (parsedSalary === null) {
                return res.status(400).json({
                    message: "Mức lương phải là số hợp lệ và không âm",
                    error: true,
                    success: false
                });
            }
        }

        let parsedHireDate = new Date();
        if (hireDate !== undefined && hireDate !== null && hireDate !== '') {
            parsedHireDate = parseValidDate(hireDate);
            if (!parsedHireDate) {
                return res.status(400).json({
                    message: "Ngày vào làm không hợp lệ",
                    error: true,
                    success: false
                });
            }
        }

        let initialPassword;
        if (password !== undefined && password !== null && password.length > 0) {
            const pwErr = validatePasswordStrength(password);
            if (pwErr) {
                return res.status(400).json({ message: pwErr, error: true, success: false });
            }
            initialPassword = password;
        } else {
            initialPassword = generateInitialPassword(12);
        }

        const existingEmail = await UserModel.findOne({
            email: new RegExp(`^${escapeRegex(normalizedEmail)}$`, 'i')
        });
        if (existingEmail) {
            return res.status(409).json({
                message: "Email nhân viên đã tồn tại trong hệ thống. Vui lòng sử dụng email khác.",
                error: true,
                success: false
            });
        }

        const existingPhone = await UserModel.findOne({ mobile: normalizedMobile });
        if (existingPhone) {
            return res.status(409).json({
                message: "Số điện thoại nhân viên đã tồn tại trong hệ thống. Vui lòng sử dụng số điện thoại khác.",
                error: true,
                success: false
            });
        }

        const salt = await bcryptjs.genSalt(10);
        const hashedPassword = await bcryptjs.hash(initialPassword, salt);

        const resolvedPosition =
            position && position.trim() !== ''
                ? position.trim().slice(0, 100)
                : DEFAULT_POSITION_BY_ROLE[role] || '';

        let employee = null;
        let employeeId = null;
        for (let attempt = 0; attempt < MAX_EMP_ID_RETRIES; attempt++) {
            employeeId = await generateNextEmployeeId();
            const candidate = new UserModel({
                name: trimmedName,
                email: normalizedEmail,
                password: hashedPassword,
                mobile: normalizedMobile,
                role,
                employeeId,
                position: resolvedPosition,
                address: address ? address.trim().slice(0, 300) : '',
                hireDate: parsedHireDate,
                salary: parsedSalary,
                status: 'Active',
                employeeStatus: 'active',
                verify_email: true,
                mustChangePassword: true,
            });
            try {
                employee = await candidate.save();
                break;
            } catch (saveErr) {
                if (isEmployeeIdDupError(saveErr) && attempt < MAX_EMP_ID_RETRIES - 1) {
                    continue;
                }
                throw saveErr;
            }
        }

        const loginUrl = `${process.env.FRONTEND_URL || 'http://localhost:5173'}/login`;
        const roleLabel = ROLE_LABELS_VI[role] || role;

        let emailSent = false;
        try {
            const info = await sendEmail({
                sendTo: normalizedEmail,
                subject: `[RestoHub] Thông tin tài khoản nhân viên mới (${employeeId})`,
                html: buildEmployeeCredentialsEmail({
                    name: employee.name,
                    employeeId,
                    email: normalizedEmail,
                    initialPassword,
                    roleLabel,
                    position: resolvedPosition,
                    loginUrl
                })
            });
            emailSent = Boolean(info);
        } catch (mailError) {
            console.error('[createEmployee] Send email error:', mailError);
        }

        const employeeData = stripSensitiveFields(employee);

        return res.status(201).json({
            message: emailSent
                ? `Đã tạo hồ sơ nhân viên ${employeeId} và gửi thông tin đăng nhập ban đầu qua email`
                : `Đã tạo hồ sơ nhân viên ${employeeId} (lưu ý kiểm tra cấu hình gửi email)`,
            data: {
                ...employeeData,
                initialCredentials: {
                    email: normalizedEmail,
                    emailSent,
                    ...(!emailSent ? { initialPassword } : {}),
                }
            },
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi tạo hồ sơ nhân viên");
    }
};

/**
 * PB16 Tiêu chí 3 & 4 - Chỉnh sửa hồ sơ, thay đổi vai trò công việc, hoặc chuyển trạng thái Nghỉ việc / Tạm ngưng
 */
export const updateEmployee = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, email, mobile, role, position, salary, hireDate, employeeStatus, status, address } = req.body || {};

        if (!isValidObjectIdStr(id)) {
            return res.status(400).json({
                message: "ID nhân viên không hợp lệ",
                error: true,
                success: false
            });
        }

        const targetEmp = await UserModel.findById(id);
        if (!targetEmp || !ALL_INTERNAL_ROLES.includes(targetEmp.role)) {
            return res.status(404).json({
                message: "Không tìm thấy hồ sơ nhân viên",
                error: true,
                success: false
            });
        }

        // Peer MANAGER protection
        if (targetEmp.role === 'MANAGER' && req.userId && targetEmp._id.toString() !== req.userId.toString()) {
            return res.status(403).json({
                message: "Không thể chỉnh sửa hoặc khóa tài khoản quản lý khác",
                error: true,
                success: false
            });
        }

        // Không cho phép tự vô hiệu hóa hoặc hạ quyền của chính mình
        if (req.userId && req.userId.toString() === id.toString()) {
            if (
                (role !== undefined && role !== targetEmp.role) ||
                ['inactive', 'suspended'].includes(employeeStatus) ||
                (status !== undefined && status !== 'Active')
            ) {
                return res.status(400).json({
                    message: "Không thể tự hạ quyền hoặc chuyển trạng thái ngừng làm việc cho chính mình",
                    error: true,
                    success: false
                });
            }
        }

        if (role !== undefined) {
            if (typeof role !== 'string' || (!STAFF_ROLES.includes(role) && role !== targetEmp.role)) {
                return res.status(400).json({
                    message: "Vai trò công việc của nhân viên chỉ chấp nhận Phục vụ (WAITER), Đầu bếp (CHEF) hoặc Thu ngân (CASHIER)",
                    error: true,
                    success: false
                });
            }
        }

        if (employeeStatus !== undefined) {
            if (typeof employeeStatus !== 'string' || !ALLOWED_EMPLOYEE_STATUSES.includes(employeeStatus)) {
                return res.status(400).json({
                    message: "Trạng thái làm việc không hợp lệ (active, suspended, inactive, on_leave)",
                    error: true,
                    success: false
                });
            }
        }

        if (status !== undefined) {
            if (typeof status !== 'string' || !ALLOWED_ACCOUNT_STATUSES.includes(status)) {
                return res.status(400).json({
                    message: "Trạng thái tài khoản không hợp lệ (Active, Inactive, Suspended)",
                    error: true,
                    success: false
                });
            }
        }

        const updateData = {};

        if (name !== undefined) {
            if (typeof name !== 'string') {
                return res.status(400).json({ message: "Họ tên nhân viên phải là chuỗi ký tự", error: true, success: false });
            }
            const trimmedName = name.trim();
            if (trimmedName.length < 2 || trimmedName.length > 100) {
                return res.status(400).json({
                    message: "Họ tên nhân viên phải từ 2 đến 100 ký tự",
                    error: true,
                    success: false
                });
            }
            updateData.name = trimmedName;
        }

        if (email !== undefined) {
            if (typeof email !== 'string') {
                return res.status(400).json({ message: "Email phải là chuỗi ký tự", error: true, success: false });
            }
            const normEmail = email.toLowerCase().trim();
            if (!isValidEmail(normEmail)) {
                return res.status(400).json({
                    message: "Định dạng Email không hợp lệ",
                    error: true,
                    success: false
                });
            }
            if (normEmail !== String(targetEmp.email || '').toLowerCase().trim()) {
                const emailConflict = await UserModel.findOne({
                    email: new RegExp(`^${escapeRegex(normEmail)}$`, 'i'),
                    _id: { $ne: id }
                });
                if (emailConflict) {
                    return res.status(409).json({
                        message: "Email này đã được sử dụng bởi tài khoản khác",
                        error: true,
                        success: false
                    });
                }
            }
            updateData.email = normEmail;
        }

        if (mobile !== undefined) {
            if (typeof mobile !== 'string' || mobile.trim() === '') {
                return res.status(400).json({
                    message: "Vui lòng nhập số điện thoại nhân viên hợp lệ",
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
            const normMob = normalizeVNPhone(mobile);
            if (normMob !== targetEmp.mobile) {
                const phoneConflict = await UserModel.findOne({
                    mobile: normMob,
                    _id: { $ne: id }
                });
                if (phoneConflict) {
                    return res.status(409).json({
                        message: "Số điện thoại này đã thuộc về tài khoản khác",
                        error: true,
                        success: false
                    });
                }
            }
            updateData.mobile = normMob;
        }

        if (position !== undefined) {
            if (typeof position !== 'string') {
                return res.status(400).json({ message: "Chức danh phải là chuỗi ký tự", error: true, success: false });
            }
            updateData.position = position.trim().slice(0, 100);
        }

        if (salary !== undefined) {
            const parsedSalary = parseStrictNumber(salary, { min: 0 });
            if (parsedSalary === null) {
                return res.status(400).json({
                    message: "Mức lương phải là số hợp lệ và không âm",
                    error: true,
                    success: false
                });
            }
            updateData.salary = parsedSalary;
        }

        if (hireDate !== undefined && hireDate !== null && hireDate !== '') {
            const parsedHireDate = parseValidDate(hireDate);
            if (!parsedHireDate) {
                return res.status(400).json({
                    message: "Ngày vào làm không hợp lệ",
                    error: true,
                    success: false
                });
            }
            updateData.hireDate = parsedHireDate;
        }

        if (address !== undefined) {
            if (typeof address !== 'string') {
                return res.status(400).json({ message: "Địa chỉ phải là chuỗi ký tự", error: true, success: false });
            }
            updateData.address = address.trim().slice(0, 300);
        }

        let shouldRevokeSession = false;
        let revokeMessage = "Thông tin phân quyền hoặc trạng thái tài khoản đã thay đổi. Vui lòng đăng nhập lại.";

        if (role !== undefined) {
            updateData.role = role;
            if (role !== targetEmp.role) {
                updateData.refresh_token = '';
                shouldRevokeSession = true;
                revokeMessage = "Vai trò công việc của bạn đã thay đổi. Vui lòng đăng nhập lại.";
            }
        }

        if (employeeStatus !== undefined) {
            updateData.employeeStatus = employeeStatus;
            if (['inactive', 'suspended'].includes(employeeStatus)) {
                updateData.refresh_token = '';
                shouldRevokeSession = true;
                revokeMessage = employeeStatus === 'suspended'
                    ? "Hồ sơ nhân viên của bạn đã được chuyển sang trạng thái Tạm ngưng."
                    : "Hồ sơ nhân viên của bạn đã được chuyển sang trạng thái Nghỉ việc.";
            }
        }

        if (status !== undefined) {
            updateData.status = status;
            if (status !== 'Active') {
                updateData.refresh_token = '';
                shouldRevokeSession = true;
                revokeMessage = status === 'Suspended'
                    ? "Tài khoản nhân viên của bạn đã bị tạm khóa."
                    : "Tài khoản nhân viên của bạn đã ngừng hoạt động.";
            }
        }

        const needsEmployeeId = !targetEmp.employeeId && STAFF_ROLES.includes(role || targetEmp.role);
        let employee = null;

        for (let attempt = 0; attempt < MAX_EMP_ID_RETRIES; attempt++) {
            const payload = { ...updateData };
            if (needsEmployeeId) {
                payload.employeeId = await generateNextEmployeeId();
            }
            const mongoUpdate = shouldRevokeSession
                ? { $set: payload, $inc: { tokenVersion: 1 } }
                : { $set: payload };
            try {
                employee = await UserModel.findByIdAndUpdate(
                    id,
                    mongoUpdate,
                    { new: true, runValidators: true }
                ).select(SAFE_EMP_SELECT);
                break;
            } catch (updErr) {
                if (needsEmployeeId && isEmployeeIdDupError(updErr) && attempt < MAX_EMP_ID_RETRIES - 1) {
                    continue;
                }
                throw updErr;
            }
        }

        if (shouldRevokeSession) {
            emitAccountRevoked(id, revokeMessage);
        }

        return res.status(200).json({
            message: "Cập nhật hồ sơ nhân viên thành công",
            data: employee,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi cập nhật hồ sơ nhân viên");
    }
};

/**
 * PB16 Tiêu chí 4 - Chuyển trạng thái nhân viên sang Nghỉ việc / Tạm ngưng (KHÔNG xóa cứng để bảo toàn lịch sử hóa đơn và hoạt động)
 */
export const deleteEmployee = async (req, res) => {
    try {
        const { id } = req.params;

        if (!isValidObjectIdStr(id)) {
            return res.status(400).json({
                message: "ID nhân viên không hợp lệ",
                error: true,
                success: false
            });
        }

        if (req.userId && req.userId.toString() === id.toString()) {
            return res.status(400).json({
                message: "Không thể tự ngừng hoạt động hồ sơ của chính bạn",
                error: true,
                success: false
            });
        }

        const existing = await UserModel.findById(id);
        if (!existing || !ALL_INTERNAL_ROLES.includes(existing.role)) {
            return res.status(404).json({
                message: "Không tìm thấy hồ sơ nhân viên",
                error: true,
                success: false
            });
        }

        if (existing.role === 'MANAGER' && req.userId && existing._id.toString() !== req.userId.toString()) {
            return res.status(403).json({
                message: "Không thể chỉnh sửa hoặc khóa tài khoản quản lý khác",
                error: true,
                success: false
            });
        }

        const isSuspended = req.query?.mode === 'suspended';
        const nextEmployeeStatus = isSuspended ? 'suspended' : 'inactive';
        const nextAccountStatus = isSuspended ? 'Suspended' : 'Inactive';

        const employee = await UserModel.findByIdAndUpdate(
            id,
            {
                $set: {
                    employeeStatus: nextEmployeeStatus,
                    status: nextAccountStatus,
                    refresh_token: ''
                },
                $inc: { tokenVersion: 1 }
            },
            { new: true }
        ).select(SAFE_EMP_SELECT);

        emitAccountRevoked(
            id,
            isSuspended
                ? "Hồ sơ nhân sự của bạn đã bị tạm khóa. Phiên đăng nhập đã bị thu hồi."
                : "Hồ sơ nhân sự của bạn đã chuyển sang trạng thái Nghỉ việc. Phiên đăng nhập đã bị thu hồi."
        );

        return res.status(200).json({
            message: isSuspended
                ? "Đã tạm khóa hồ sơ nhân viên (bảo toàn lịch sử hóa đơn và hoạt động)"
                : "Đã chuyển trạng thái nhân viên sang Nghỉ việc (bảo toàn lịch sử hóa đơn và hoạt động)",
            data: employee,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi cập nhật trạng thái nhân viên");
    }
};

/**
 * Get employees by role
 */
export const getEmployeesByRole = async (req, res) => {
    try {
        const rawRole = req.params?.role;
        const normalizedRole = typeof rawRole === 'string' ? rawRole.toUpperCase().trim() : '';

        if (!ALL_INTERNAL_ROLES.includes(normalizedRole)) {
            return res.status(400).json({
                message: "Vai trò nhân viên không hợp lệ",
                error: true,
                success: false
            });
        }

        const filter = { role: normalizedRole };
        const hasPaging = req.query?.page !== undefined || req.query?.limit !== undefined;

        if (hasPaging) {
            const pg = parsePagination(req.query.page, req.query.limit, { defaultLimit: 50, maxLimit: 100 });
            if (pg.error) {
                return res.status(400).json({ message: pg.error, error: true, success: false });
            }
            const [employees, total] = await Promise.all([
                UserModel.find(filter)
                    .select(SAFE_EMP_SELECT)
                    .sort({ name: 1 })
                    .skip(pg.skip)
                    .limit(pg.limit),
                UserModel.countDocuments(filter),
            ]);
            return res.status(200).json({
                message: `Lấy danh sách ${normalizedRole} thành công`,
                data: employees,
                pagination: {
                    total,
                    page: pg.page,
                    limit: pg.limit,
                    totalPages: Math.max(1, Math.ceil(total / pg.limit)),
                },
                error: false,
                success: true
            });
        }

        const employees = await UserModel.find(filter)
            .select(SAFE_EMP_SELECT)
            .sort({ name: 1 })
            .limit(DEFAULT_LIST_CAP);

        return res.status(200).json({
            message: `Lấy danh sách ${normalizedRole} thành công`,
            data: employees,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi lấy danh sách nhân viên theo vai trò");
    }
};

export default {
    getAllEmployees,
    getEmployeeById,
    createEmployee,
    updateEmployee,
    deleteEmployee,
    getEmployeesByRole
};
