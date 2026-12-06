import mongoose from "mongoose";

const voucherSchema = new mongoose.Schema({
    code: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        uppercase: true
    },
    name: {
        type: String,
        required: true,
        trim: true
    },
    description: {
        type: String,
        default: ""
    },
    discountType: {
        type: String,
        enum: ['percentage', 'fixed'],
        required: true
    },

    discountValue: {
        type: Number,
        required: true,
        min: 0
    },
    minOrderValue: {
        type: Number,
        default: 0,
        min: [0, "Giá trị đơn tối thiểu không được âm"]
    },
    maxDiscount: {
        type: Number,
        default: null,
        min: [0, "Giảm tối đa không được âm"]
    },
    startDate: {
        type: Date,
        required: true
    },
    endDate: {
        type: Date,
        required: true
    },
    usageLimit: {
        type: Number,
        default: null
    },
    usageCount: {
        type: Number,
        default: 0,
        min: 0
    },
    isActive: {
        type: Boolean,
        default: true
    },
    isFirstTimeCustomer: {
        type: Boolean,
        default: false
    },
    applyForAllProducts: {
        type: Boolean,
        default: true
    },
    products: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'product'
    }],
    categories: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'category'
    }],
    usersUsed: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'user'
    }],
    i18n: {
        en: {
            name: { type: String, default: "", trim: true, maxlength: 200 },
            description: { type: String, default: "", trim: true, maxlength: 500 },
        },
    },
    // createdBy: {
    //     type: mongoose.Schema.Types.ObjectId,
    //     ref: 'user',
    //     required: true
    // }
}, {
    timestamps: true
});

// Compound index for listing active vouchers within date window (code already has unique index)
voucherSchema.index({ isActive: 1, startDate: 1, endDate: 1 });
voucherSchema.index({ createdAt: -1 });
voucherSchema.index({ products: 1 });
voucherSchema.index({ categories: 1 });

const VoucherModel = mongoose.model('voucher', voucherSchema);

export default VoucherModel;