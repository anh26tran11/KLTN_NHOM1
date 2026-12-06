import mongoose from "mongoose";

const checkoutIdempotencySchema = new mongoose.Schema(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "user",
            required: true,
        },
        key: {
            type: String,
            required: true,
            trim: true,
        },
        requestHash: {
            type: String,
            required: true,
        },
        status: {
            type: String,
            enum: ["processing", "completed", "failed"],
            default: "processing",
            required: true,
        },
        responseStatus: {
            type: Number,
            default: null,
        },
        responseBody: {
            type: mongoose.Schema.Types.Mixed,
            default: null,
        },
        lockExpiresAt: {
            type: Date,
            default: null,
        },
        expiresAt: {
            type: Date,
            required: true,
        },
    },
    { timestamps: true }
);

// Atomic per-user idempotency uniqueness (prevents concurrent duplicate orders for the same key)
checkoutIdempotencySchema.index({ userId: 1, key: 1 }, { unique: true });
// Automatic TTL cleanup so old keys expire and cannot be reused indefinitely
checkoutIdempotencySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const CheckoutIdempotencyModel = mongoose.model("checkoutIdempotency", checkoutIdempotencySchema);

export default CheckoutIdempotencyModel;
