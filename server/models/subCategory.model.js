import mongoose from "mongoose";

const subCategorySchema = new mongoose.Schema({
    name: {
        type: String,
        required: [true, "Vui lòng nhập tên loại sản phẩm"],
        trim: true,
        minlength: [1, "Tên loại sản phẩm không được để trống"],
        maxlength: [100, "Tên loại sản phẩm không vượt quá 100 ký tự"],
    },
    image: {
        type: String,
        default: "",
        trim: true,
    },
    category: [
        {
            type: mongoose.Schema.ObjectId,
            ref: "category",
        }
    ],
    i18n: {
        en: {
            name: { type: String, default: "", trim: true, maxlength: 100 },
        },
    },
    isDeleted: {
        type: Boolean,
        default: false
    },
    deletedAt: {
        type: Date,
        default: null
    }
}, {
    timestamps: true
})

subCategorySchema.index({ category: 1 });
subCategorySchema.index({ isDeleted: 1, createdAt: -1 });

const SubCategoryModel = mongoose.model("subCategory", subCategorySchema)

export default SubCategoryModel