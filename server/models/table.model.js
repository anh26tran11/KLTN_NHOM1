import mongoose from "mongoose";

const tableSchema = new mongoose.Schema({
    tableNumber: {
        type: String,
        required: [true, "Vui lòng nhập số bàn"],
        unique: true,
        trim: true,
        uppercase: true
    },
    capacity: {
        type: Number,
        required: [true, "Vui lòng nhập sức chứa"],
        min: [1, "Sức chứa phải lớn hơn 0"],
        max: [50, "Sức chứa tối đa là 50 người"],
        validate: { validator: Number.isInteger, message: "Sức chứa phải là số nguyên" }
    },
    status: {
        type: String,
        enum: ['available', 'occupied', 'reserved', 'maintenance'],
        default: 'available'
    },
    location: {
        type: String,
        default: "",
        trim: true
    },
    qrCode: {
        type: String,
        default: ""
    },
    qrCodeToken: {
        type: String,
        unique: true,
        sparse: true
    },
    description: {
        type: String,
        default: "",
        trim: true
    },
    isActive: {
        type: Boolean,
        default: true
    }
}, {
    timestamps: true
});

// Indexes for better query performance (tableNumber already indexed via unique: true)
tableSchema.index({ status: 1 });
tableSchema.index({ isActive: 1 });
tableSchema.index({ location: 1 });
tableSchema.index({ isActive: 1, status: 1, capacity: 1 });

const TableModel = mongoose.model("table", tableSchema);

export default TableModel;
