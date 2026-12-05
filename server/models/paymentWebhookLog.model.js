import mongoose from "mongoose";

const paymentWebhookLogSchema = new mongoose.Schema(
    {
        transactionId: {
            type: String,
            required: true,
            unique: true,
            trim: true,
        },
        paymentCode: {
            type: String,
            default: "",
            index: true,
        },
        amount: {
            type: Number,
            default: 0,
            min: 0,
        },
        status: {
            type: String,
            enum: ["processed", "manual_review", "ignored"],
            default: "processed",
        },
        note: {
            type: String,
            default: "",
        },
    },
    { timestamps: true }
);

const PaymentWebhookLogModel = mongoose.model("paymentWebhookLog", paymentWebhookLogSchema);

export default PaymentWebhookLogModel;
