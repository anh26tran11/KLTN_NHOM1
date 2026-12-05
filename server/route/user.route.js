import { Router } from 'express'
import {
    changePassword, forgotPasswordController, loginController,
    logoutController, refreshTokenController, registerUserController,
    resendVerificationController, resetPassword,
    updateUserDetails, uploadAvatar, userDetails, verifyEmailController,
    verifyForgotPasswordOtp, verifyPassword, getCustomerAnalytics, googleLoginController,
    getAllUsersController, updateUserStatusController
} from '../controllers/user.controller.js'
import auth from '../middleware/auth.js'
import requireRole from '../middleware/roleAuth.js'
import upload from './../middleware/multer.js'
import { createRateLimiter } from '../utils/validation.js'

const userRouter = Router()

const FIFTEEN_MIN = 15 * 60 * 1000
const getClientIp = (req) => req.ip || req.socket?.remoteAddress || 'unknown'
const emailIpKey = (req) => `${getClientIp(req)}:${String(req.body?.email || '').trim().toLowerCase()}`

const loginLimiter = createRateLimiter({
    windowMs: FIFTEEN_MIN,
    max: 15,
    keyGenerator: emailIpKey,
    message: 'Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau 15 phút.'
})

const otpVerifyLimiter = createRateLimiter({
    windowMs: FIFTEEN_MIN,
    max: 15,
    keyGenerator: emailIpKey,
    message: 'Bạn đã thử xác thực OTP quá nhiều lần. Vui lòng thử lại sau 15 phút.'
})

const forgotLimiter = createRateLimiter({
    windowMs: FIFTEEN_MIN,
    max: 8,
    keyGenerator: emailIpKey,
    message: 'Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau 15 phút.'
})

const verifyPwLimiter = createRateLimiter({
    windowMs: FIFTEEN_MIN,
    max: 15,
    keyGenerator: (req) => `${req.userId || getClientIp(req)}`,
    message: 'Bạn đã xác thực mật khẩu quá nhiều lần. Vui lòng thử lại sau 15 phút.'
})

const registerLimiter = createRateLimiter({
    windowMs: FIFTEEN_MIN,
    max: 20,
    keyGenerator: (req) => `${getClientIp(req)}`,
    message: 'Bạn đã đăng ký quá nhiều tài khoản từ địa chỉ này. Vui lòng thử lại sau.'
})

userRouter.post('/register', registerLimiter, registerUserController)
userRouter.post('/resend-verification', forgotLimiter, resendVerificationController)
userRouter.post('/verify-email', verifyEmailController)
userRouter.post('/login', loginLimiter, loginController)
userRouter.post('/google-login', googleLoginController)
userRouter.post('/logout', logoutController)
userRouter.put('/upload-avatar', auth, upload.single('avatar'), uploadAvatar)
userRouter.put('/update-user', auth, updateUserDetails)
userRouter.put('/forgot-password', forgotLimiter, forgotPasswordController)
userRouter.put('/verify-forgot-password-otp', otpVerifyLimiter, verifyForgotPasswordOtp)
userRouter.put('/reset-password', resetPassword)
userRouter.post('/refresh-token', refreshTokenController)
userRouter.post('/verify-password', auth, verifyPwLimiter, verifyPassword)
userRouter.put('/change-password', auth, changePassword)
userRouter.get('/user-details', auth, userDetails)

// Analytics route
userRouter.get('/analytics', auth, requireRole('MANAGER'), getCustomerAnalytics)

// PB05 - Quản lý tài khoản người dùng (khách hàng)
userRouter.get('/all-users', auth, requireRole('MANAGER'), getAllUsersController)
userRouter.put('/update-status', auth, requireRole('MANAGER'), updateUserStatusController)

export default userRouter
