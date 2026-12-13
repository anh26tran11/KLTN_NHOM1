import mongoose from "mongoose";

const cartProductSchema = new mongoose.Schema({
    productId: {
        type: mongoose.Schema.ObjectId,
        ref: "product",
        required: true,
    },
    quantity: {
        type: Number,
        default: 1,
        min: [1, "Số lượng phải ít nhất là 1"],
        validate: { validator: Number.isInteger, message: "Số lượng phải là số nguyên" },
    },
    userId: {
        type: mongoose.Schema.ObjectId,
        ref: "user",
        required: true,
    },
    notes: {
        type: String,
        default: "",
        maxlength: [500, "Ghi chú tối đa 500 ký tự"],
    },
    selectedOptions: [
        {
            _id: false,
            optionName: String,
            choiceName: String,
            priceModifier: { type: Number, default: 0, min: 0 },
        },
    ],
    priceAtAdd: {
        type: Number,
        default: null,
        min: 0,
    },
}, {
    timestamps: true,
});

cartProductSchema.index({ userId: 1, productId: 1 });

const CartProductModel = mongoose.model("cartProduct", cartProductSchema);

export default CartProductModel;
