import mongoose from "mongoose";

// Define points history schema
const pointsHistorySchema = new mongoose.Schema({
    orderId: {
        type: String,
        required: true
    },
    points: {
        type: Number,
        required: true
    },
    type: {
        type: String,
        enum: ['earned', 'redemption', 'expired', 'admin_adjustment'],
        required: true
    },
    description: {
        type: String,
        required: true
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

const userSchema = new mongoose.Schema({
    name: {
        type: String,
        required: [true, "Provide name"],
    },
    email: {
        type: String,
        required: [true, "Provide email"],
        unique: true,
    },
    password: {
        type: String,
        default: null,
        select: false,
    },
    googleId: {
        type: String,
        unique: true,
        sparse: true,
    },
    avatar: {
        type: String,
        default: "",
    },
    mobile: {
        type: String,
        default: null,
    },
    refresh_token: {
        type: String,
        default: "",
        select: false,
    },
    tokenVersion: {
        type: Number,
        default: 0,
        min: 0,
    },
    verify_email: {
        type: Boolean,
        default: false,
    },
    pendingEmail: {
        type: String,
        default: null,
        select: false,
    },
    verify_email_token_hash: {
        type: String,
        default: null,
        select: false,
    },
    mustChangePassword: {
        type: Boolean,
        default: false,
    },
    last_login_date: {
        type: Date,
        default: null,
    },
    status: {
        type: String,
        enum: ["Active", "Inactive", "Suspended"],
        default: "Active",
    },
    shopping_cart: [
        {
            type: mongoose.Schema.ObjectId,
            ref: 'cartProduct'
        }
    ],
    orderHistory: [
        {
            type: mongoose.Schema.ObjectId,
            ref: 'order'
        }
    ],
    forgot_password_otp: {
        type: String,
        default: null,
        select: false,
    },
    forgot_password_expiry: {
        type: Date,
        default: null,
        select: false,
    },
    forgot_password_otp_attempts: {
        type: Number,
        default: 0,
        min: 0,
        select: false,
    },
    reset_password_token_hash: {
        type: String,
        default: null,
        select: false,
    },
    forgot_password_verified_at: {
        type: Date,
        default: null,
        select: false,
    },
    password_verified_at: {
        type: Date,
        default: null,
        select: false,
    },
    role: {
        type: String,
        enum: ["MANAGER", "WAITER", "CHEF", "CASHIER", "USER"],
        default: "USER",
    },
    // Employee-specific fields
    employeeId: {
        type: String,
        unique: true,
        sparse: true, // Allow null for non-employees
    },
    hireDate: {
        type: Date,
    },
    position: {
        type: String,
    },
    salary: {
        type: Number,
        default: 0,
        min: [0, "Mức lương không được âm"],
    },
    address: {
        type: String,
        default: "",
    },
    employeeStatus: {
        type: String,
        enum: ["active", "suspended", "inactive", "on_leave"],
        default: "active",
    },
    rewardsPoint: {
        type: Number,
        default: 0,
        min: 0,
    },
    pointsHistory: [pointsHistorySchema],
}, {
    timestamps: true
})

userSchema.index({ role: 1, employeeStatus: 1 });
userSchema.index({ status: 1 });
userSchema.index(
    { mobile: 1 },
    { unique: true, partialFilterExpression: { mobile: { $type: "string", $gt: "" } } }
);

const UserModel = mongoose.model("user", userSchema)

export default UserModel