import mongoose from "mongoose";

export const KNOWLEDGE_CATEGORIES = [
    "policy",
    "faq",
    "menu_guide",
    "booking_guide",
    "promotion",
    "other",
];

const knowledgeDocSchema = new mongoose.Schema(
    {
        title: {
            type: String,
            required: [true, "Vui lòng nhập tiêu đề tài liệu tri thức"],
            trim: true,
            minlength: [3, "Tiêu đề phải có ít nhất 3 ký tự"],
            maxlength: [200, "Tiêu đề không vượt quá 200 ký tự"],
        },
        slug: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true,
            maxlength: 220,
        },
        category: {
            type: String,
            enum: KNOWLEDGE_CATEGORIES,
            default: "faq",
            index: true,
        },
        content: {
            type: String,
            required: [true, "Vui lòng nhập nội dung tài liệu tri thức"],
            trim: true,
            minlength: [10, "Nội dung phải có ít nhất 10 ký tự"],
            maxlength: [4000, "Nội dung không vượt quá 4000 ký tự"],
        },
        keywords: {
            type: [String],
            default: [],
        },
        i18n: {
            en: {
                title: { type: String, default: "", trim: true, maxlength: 200 },
                content: { type: String, default: "", trim: true, maxlength: 4000 },
            },
        },
        priority: {
            type: Number,
            default: 5,
            min: [1, "Độ ưu tiên tối thiểu là 1"],
            max: [10, "Độ ưu tiên tối đa là 10"],
            index: true,
        },
        isActive: {
            type: Boolean,
            default: true,
            index: true,
        },
        isDeleted: {
            type: Boolean,
            default: false,
            index: true,
        },
        deletedAt: {
            type: Date,
            default: null,
        },
        createdBy: {
            type: mongoose.Schema.ObjectId,
            ref: "user",
            required: true,
        },
        updatedBy: {
            type: mongoose.Schema.ObjectId,
            ref: "user",
            default: null,
        },
    },
    { timestamps: true }
);

knowledgeDocSchema.index({ isDeleted: 1, isActive: 1, category: 1, priority: -1 });
knowledgeDocSchema.index(
    { title: "text", content: "text", keywords: "text" },
    { weights: { title: 10, keywords: 6, content: 4 } }
);

const KnowledgeDocModel = mongoose.model("knowledgeDoc", knowledgeDocSchema);
export default KnowledgeDocModel;
