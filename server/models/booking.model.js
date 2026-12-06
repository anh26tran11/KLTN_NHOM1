import mongoose from "mongoose";

const bookingSchema = new mongoose.Schema({
    customerName: {
        type: String,
        required: [true, "Vui lòng nhập tên khách hàng"],
        trim: true
    },
    phone: {
        type: String,
        required: [true, "Vui lòng nhập số điện thoại"],
        trim: true
    },
    email: {
        type: String,
        trim: true,
        lowercase: true
    },
    tableId: {
        type: mongoose.Schema.ObjectId,
        ref: 'table',
        required: [true, "Vui lòng chọn bàn"]
    },
    numberOfGuests: {
        type: Number,
        required: [true, "Vui lòng nhập số người"],
        min: [1, "Số người phải lớn hơn 0"],
        max: [10, "Số lượng khách tối đa cho mỗi lần đặt bàn là 10 người"],
        validate: { validator: Number.isInteger, message: "Số người phải là số nguyên" }
    },
    bookingDate: {
        type: Date,
        required: [true, "Vui lòng chọn ngày đặt bàn"]
    },
    bookingTime: {
        type: String,
        required: [true, "Vui lòng chọn giờ đặt bàn"]
    },
    status: {
        type: String,
        enum: ['pending', 'confirmed', 'cancelled', 'completed'],
        default: 'pending'
    },
    specialRequests: {
        type: String,
        default: "",
        trim: true
    },
    // Deposit fields
    depositAmount: {
        type: Number,
        default: 0,
        min: 0
    },
    depositPaid: {
        type: Boolean,
        default: false
    },
    paymentIntentId: {
        type: String,
        default: ""
    },
    refundId: {
        type: String,
        default: ""
    },
    refundStatus: {
        type: String,
        enum: ['none', 'pending_manual', 'refunded'],
        default: 'none'
    },
    depositRefunded: {
        type: Boolean,
        default: false
    },
    depositRefundAmount: {
        type: Number,
        default: 0,
        min: 0
    },
    cancelledBy: {
        type: String,
        enum: ['customer', 'admin', 'manager', 'staff', 'system'],
        default: null
    },
    cancelledByUserId: {
        type: mongoose.Schema.ObjectId,
        ref: 'user',
        default: null
    },
    cancellationReason: {
        type: String,
        default: "",
        maxlength: 500
    },
    cancelledAt: {
        type: Date,
        default: null
    },
    lastDepositEmailSentAt: {
        type: Date,
        default: null
    },
    cancelTokenHash: {
        type: String,
        default: null,
        select: false
    },
    // Public tracking fields (US25 /track/:code — sparse unique for backward compatibility)
    shareCode: {
        type: String,
        default: null,
        trim: true
    },
    shareEnabled: {
        type: Boolean,
        default: true
    },
    shareCodeUpdatedAt: {
        type: Date,
        default: null
    },
    userId: {
        type: mongoose.Schema.ObjectId,
        ref: 'user',
        default: null
    },
    createdBy: {
        type: String,
        enum: ['customer', 'admin', 'staff', 'manager'],
        default: 'customer'
    },
    // Pre-order integration fields
    preOrderId: {
        type: mongoose.Schema.ObjectId,
        ref: 'order',
        default: null
    },
    hasPreOrder: {
        type: Boolean,
        default: false
    },
    preOrderTotal: {
        type: Number,
        default: 0
    }
}, {
    timestamps: true
});

// Indexes for better query performance & double-booking prevention
bookingSchema.index({ bookingDate: 1, bookingTime: 1 });
bookingSchema.index({ tableId: 1 });
bookingSchema.index({ status: 1 });
bookingSchema.index({ phone: 1 });
bookingSchema.index({ email: 1 });
bookingSchema.index({ paymentIntentId: 1 });
bookingSchema.index({ userId: 1, createdAt: -1 });
bookingSchema.index({ status: 1, depositPaid: 1, createdAt: 1 });
bookingSchema.index({ tableId: 1, bookingDate: 1, status: 1 });
bookingSchema.index(
    { tableId: 1, bookingDate: 1, bookingTime: 1 },
    { unique: true, partialFilterExpression: { status: { $in: ['pending', 'confirmed'] } } }
);
bookingSchema.index({ shareCode: 1 }, { unique: true, sparse: true });
bookingSchema.index({ shareCode: 1, shareEnabled: 1 });

const BookingModel = mongoose.model("booking", bookingSchema);

export default BookingModel;
