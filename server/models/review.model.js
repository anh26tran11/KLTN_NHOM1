import mongoose from "mongoose";

const reviewSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'user',
        required: true
    },
    productId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'product',
        required: true
    },
    orderId: {
        type: String,
        default: null
    },
    rating: {
        type: Number,
        required: true,
        min: 1,
        max: 5,
        validate: { validator: Number.isInteger, message: 'Số sao đánh giá phải là số nguyên từ 1 đến 5' }
    },
    comment: {
        type: String,
        required: true,
        trim: true,
        maxlength: [2000, 'Nội dung đánh giá tối đa 2000 ký tự']
    },
    images: {
        type: [String],
        default: []
    },
    isHidden: {
        type: Boolean,
        default: false,
        index: true
    },
    reply: {
        comment: {
            type: String,
            default: null,
            maxlength: [2000, 'Nội dung phản hồi tối đa 2000 ký tự']
        },
        repliedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'user',
            default: null
        },
        repliedAt: {
            type: Date,
            default: null
        }
    }
}, {
    timestamps: true
});

reviewSchema.index({ productId: 1, createdAt: -1 });
reviewSchema.index({ productId: 1, isHidden: 1, createdAt: -1 });
reviewSchema.index({ userId: 1, createdAt: -1 });
reviewSchema.index({ createdAt: -1 });
reviewSchema.index({ userId: 1, productId: 1 }, { unique: true });

const ReviewModel = mongoose.model('review', reviewSchema);

export default ReviewModel;
