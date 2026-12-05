import mongoose from "mongoose";

const notificationSchema = new mongoose.Schema({
    title: {
        type: String,
        required: true,
        trim: true,
        maxlength: [200, "Tiêu đề tối đa 200 ký tự"]
    },
    message: {
        type: String,
        required: true,
        trim: true,
        maxlength: [2000, "Nội dung thông báo tối đa 2000 ký tự"]
    },
    type: {
        type: String,
        enum: ['ANNOUNCEMENT', 'DISH_DONE', 'NEW_ORDER', 'PAYMENT', 'PAYMENT_REQUEST', 'BOOKING', 'GENERAL'],
        default: 'GENERAL'
    },
    sender: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'user',
        default: null
    },
    recipient: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'user',
        default: null // null means broadcast / targetRole
    },
    targetRole: {
        type: String,
        enum: ['ALL', 'ALL_STAFF', 'STAFF', 'WAITER', 'CASHIER', 'CHEF', 'MANAGER', 'USER'],
        default: 'ALL'
    },
    metadata: {
        type: mongoose.Schema.Types.Mixed,
        default: {}
    },
    readBy: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'user'
    }]
}, {
    timestamps: true
});

notificationSchema.index({ recipient: 1, createdAt: -1 });
notificationSchema.index({ targetRole: 1, createdAt: -1 });
notificationSchema.index({ sender: 1, createdAt: -1 });

const NotificationModel = mongoose.model('notification', notificationSchema);

export default NotificationModel;
