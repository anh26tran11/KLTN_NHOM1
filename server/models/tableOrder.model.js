import mongoose from 'mongoose';

const tableOrderSchema = new mongoose.Schema({
    tableId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'table',
        required: true
    },
    tableNumber: {
        type: String,
        required: true,
        trim: true,
        uppercase: true
    },
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'user',
        default: null
    },
    customerName: {
        type: String,
        default: ''
    },
    customerPhone: {
        type: String,
        default: ''
    },
    paymentRequest: {
        requested: {
            type: Boolean,
            default: false
        },
        requestedAt: {
            type: Date,
            default: null
        },
        preference: {
            type: String,
            enum: ['any', 'cash', 'qr'],
            default: 'any'
        }
    },
    items: [{
        productId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'product',
            required: true
        },
        name: {
            type: String,
            required: true
        },
        price: {
            type: Number,
            required: true,
            min: 0
        },
        quantity: {
            type: Number,
            required: true,
            min: 1,
            validate: { validator: Number.isInteger, message: 'Số lượng món phải là số nguyên' }
        },
        status: {
            type: String,
            enum: ['pending', 'cooking', 'done', 'served'],
            default: 'pending'
        },
        notes: {
            type: String,
            default: ''
        },
        selectedOptions: [{
            optionName: { type: String, default: '' },
            choiceName: { type: String, default: '' },
            priceModifier: { type: Number, default: 0 }
        }],
        addedAt: {
            type: Date,
            default: Date.now
        },
        cookedAt: {
            type: Date,
            default: null
        },
        servedAt: {
            type: Date,
            default: null
        }
    }],
    subTotal: {
        type: Number,
        required: true,
        default: 0,
        min: 0
    },
    total: {
        type: Number,
        required: true,
        default: 0,
        min: 0
    },
    status: {
        type: String,
        enum: ['active', 'ending', 'paid', 'cancelled'],
        default: 'active'
    },
    endedAt: {
        type: Date,
        default: null
    },
    endedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'user',
        default: null
    },
    paymentQrUrl: {
        type: String,
        default: ""
    },
    paidAt: {
        type: Date,
        default: null
    },
    paymentMethod: {
        type: String,
        enum: ['cash', 'online', 'qr', null],
        default: null
    },
    paymentId: {
        type: String,
        default: ""
    },
    voucherId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'voucher',
        default: null
    },
    voucherCode: {
        type: String,
        default: null
    },
    voucherDiscount: {
        type: Number,
        default: 0,
        min: 0
    },
    bookingId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'booking',
        default: null
    },
    depositAmount: {
        type: Number,
        default: 0,
        min: 0
    },
    cancelledBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'user',
        default: null
    },
    cancelledAt: {
        type: Date,
        default: null
    },
    cancelReason: {
        type: String,
        default: ''
    }
}, {
    timestamps: true
});

// Index for faster queries & concurrency invariants
tableOrderSchema.index({ tableId: 1, status: 1 });
tableOrderSchema.index({ tableNumber: 1, status: 1 });
tableOrderSchema.index({ userId: 1, status: 1 });
tableOrderSchema.index({ paymentId: 1 });
tableOrderSchema.index({ status: 1, 'items.status': 1 });
tableOrderSchema.index({ status: 1, createdAt: -1 });
tableOrderSchema.index({ customerPhone: 1, status: 1 });
tableOrderSchema.index(
    { tableId: 1 },
    { unique: true, partialFilterExpression: { status: { $in: ['active', 'ending'] } } }
);
tableOrderSchema.index(
    { bookingId: 1 },
    { unique: true, partialFilterExpression: { bookingId: { $type: 'objectId' }, status: { $in: ['active', 'ending', 'paid'] } } }
);

const TableOrderModel = mongoose.model('tableOrder', tableOrderSchema);

export default TableOrderModel;
