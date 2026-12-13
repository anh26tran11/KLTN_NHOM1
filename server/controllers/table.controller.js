import TableModel from "../models/table.model.js";
import TableOrderModel from "../models/tableOrder.model.js";
import BookingModel from "../models/booking.model.js";
import {
    isValidObjectIdStr,
    parseStrictInt,
    parseStrictNumber,
    parseVNDate,
    isValidTimeHHmm,
    getVietnamNowParts,
    extractBearerToken,
    verifyAccessTokenUser,
    handleControllerError
} from "../utils/validation.js";
import { buildCustomerBookingOwnerOr } from "../utils/publicTracking.js";
import { emitTableUpdated } from "../socket/appSocket.js";

const VALID_TABLE_STATUSES = ['available', 'occupied', 'reserved', 'maintenance'];
const AVAILABILITY_START_MINUTES = 10 * 60; // 10:00
const AVAILABILITY_END_MINUTES = 21 * 60 + 30; // 21:30

const parseTableNumber = (raw) => {
    if (typeof raw !== "string") return null;
    const cleaned = raw.trim().toUpperCase();
    if (cleaned.length < 1 || cleaned.length > 30) return null;
    return cleaned;
};

const timeToMinutes = (timeStr) => {
    if (typeof timeStr !== "string") return 0;
    const [h, m] = timeStr.split(":").map(Number);
    return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
};

// Create new table
export async function createTableController(request, response) {
    try {
        const { tableNumber, capacity, status, location, description } = request.body || {};

        const cleanTableNumber = parseTableNumber(tableNumber);
        if (!cleanTableNumber) {
            return response.status(400).json({
                message: "Số bàn phải là chuỗi từ 1 đến 30 ký tự",
                error: true,
                success: false
            });
        }

        const parsedCapacity = parseStrictInt(capacity, { min: 1, max: 50 });
        if (parsedCapacity === null) {
            return response.status(400).json({
                message: "Sức chứa phải là số nguyên từ 1 đến 50 người",
                error: true,
                success: false
            });
        }

        const nextStatus = status === undefined ? 'available' : status;
        if (typeof nextStatus !== "string" || !VALID_TABLE_STATUSES.includes(nextStatus)) {
            return response.status(400).json({
                message: "Trạng thái bàn không hợp lệ",
                error: true,
                success: false
            });
        }

        let cleanLocation = "";
        if (location !== undefined && location !== null) {
            if (typeof location !== "string" || location.trim().length > 200) {
                return response.status(400).json({
                    message: "Vị trí bàn không hợp lệ (tối đa 200 ký tự)",
                    error: true,
                    success: false
                });
            }
            cleanLocation = location.trim();
        }

        let cleanDescription = "";
        if (description !== undefined && description !== null) {
            if (typeof description !== "string" || description.trim().length > 500) {
                return response.status(400).json({
                    message: "Mô tả bàn không hợp lệ (tối đa 500 ký tự)",
                    error: true,
                    success: false
                });
            }
            cleanDescription = description.trim();
        }

        const existingTable = await TableModel.findOne({ tableNumber: cleanTableNumber }).lean();
        if (existingTable) {
            return response.status(400).json({
                message: "Số bàn đã tồn tại",
                error: true,
                success: false
            });
        }

        const newTable = new TableModel({
            tableNumber: cleanTableNumber,
            capacity: parsedCapacity,
            status: nextStatus,
            location: cleanLocation,
            description: cleanDescription
        });

        const savedTable = await newTable.save();
        const safeTable = savedTable.toObject();
        delete safeTable.qrCode;
        delete safeTable.qrCodeToken;

        emitTableUpdated(safeTable);

        return response.status(201).json({
            message: "Tạo bàn thành công",
            data: safeTable,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi tạo bàn");
    }
}

// Get all tables
export async function getAllTablesController(request, response) {
    try {
        const tables = await TableModel.find()
            .select('-qrCode -qrCodeToken')
            .sort({ createdAt: -1 });

        return response.status(200).json({
            message: "Lấy danh sách bàn thành công",
            data: tables,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi lấy danh sách bàn");
    }
}

// Get table by ID
export async function getTableByIdController(request, response) {
    try {
        const { id } = request.params;

        if (!isValidObjectIdStr(id)) {
            return response.status(400).json({
                message: "ID bàn không hợp lệ",
                error: true,
                success: false
            });
        }

        const table = await TableModel.findById(id).select('-qrCode -qrCodeToken');
        if (!table) {
            return response.status(404).json({
                message: "Không tìm thấy bàn",
                error: true,
                success: false
            });
        }

        return response.status(200).json({
            message: "Lấy thông tin bàn thành công",
            data: table,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi lấy thông tin bàn");
    }
}

// Update table
export async function updateTableController(request, response) {
    try {
        const { _id, tableNumber, capacity, status, location, description } = request.body || {};

        if (!isValidObjectIdStr(_id)) {
            return response.status(400).json({
                message: "ID bàn không hợp lệ",
                error: true,
                success: false
            });
        }

        const table = await TableModel.findById(_id);
        if (!table) {
            return response.status(404).json({
                message: "Không tìm thấy bàn",
                error: true,
                success: false
            });
        }

        const updateData = {};

        if (tableNumber !== undefined) {
            const cleanTableNumber = parseTableNumber(tableNumber);
            if (!cleanTableNumber) {
                return response.status(400).json({
                    message: "Số bàn phải là chuỗi từ 1 đến 30 ký tự",
                    error: true,
                    success: false
                });
            }
            if (cleanTableNumber !== table.tableNumber) {
                const existingTable = await TableModel.findOne({
                    tableNumber: cleanTableNumber,
                    _id: { $ne: _id }
                }).lean();
                if (existingTable) {
                    return response.status(400).json({
                        message: "Số bàn đã tồn tại",
                        error: true,
                        success: false
                    });
                }
            }
            updateData.tableNumber = cleanTableNumber;
        }

        if (capacity !== undefined) {
            const parsedCapacity = parseStrictInt(capacity, { min: 1, max: 50 });
            if (parsedCapacity === null) {
                return response.status(400).json({
                    message: "Sức chứa phải là số nguyên từ 1 đến 50 người",
                    error: true,
                    success: false
                });
            }
            updateData.capacity = parsedCapacity;
        }

        if (status !== undefined) {
            if (typeof status !== "string" || !VALID_TABLE_STATUSES.includes(status)) {
                return response.status(400).json({
                    message: "Trạng thái bàn không hợp lệ",
                    error: true,
                    success: false
                });
            }
            if (status === 'available' || status === 'maintenance') {
                const hasActiveOrder = await TableOrderModel.exists({
                    tableId: _id,
                    status: { $in: ['active', 'ending'] }
                });
                if (hasActiveOrder) {
                    return response.status(400).json({
                        message: "Không thể đổi trạng thái bàn sang trống hoặc bảo trì khi đang có đơn hàng chưa thanh toán",
                        error: true,
                        success: false
                    });
                }
            }
            updateData.status = status;
        }

        if (location !== undefined) {
            if (location === null) {
                updateData.location = "";
            } else if (typeof location !== "string" || location.trim().length > 200) {
                return response.status(400).json({
                    message: "Vị trí bàn không hợp lệ (tối đa 200 ký tự)",
                    error: true,
                    success: false
                });
            } else {
                updateData.location = location.trim();
            }
        }

        if (description !== undefined) {
            if (description === null) {
                updateData.description = "";
            } else if (typeof description !== "string" || description.trim().length > 500) {
                return response.status(400).json({
                    message: "Mô tả bàn không hợp lệ (tối đa 500 ký tự)",
                    error: true,
                    success: false
                });
            } else {
                updateData.description = description.trim();
            }
        }

        const updatedTable = await TableModel.findByIdAndUpdate(
            _id,
            updateData,
            { new: true, runValidators: true }
        ).select('-qrCode -qrCodeToken');

        if (updateData.tableNumber && updateData.tableNumber !== table.tableNumber) {
            await TableOrderModel.updateMany(
                { tableId: _id, status: { $in: ['active', 'ending'] } },
                { $set: { tableNumber: updateData.tableNumber } }
            );
        }

        emitTableUpdated(updatedTable);

        return response.status(200).json({
            message: "Cập nhật bàn thành công",
            data: updatedTable,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi cập nhật bàn");
    }
}

// Delete table (hard delete)
export async function deleteTableController(request, response) {
    try {
        const { _id } = request.body || {};

        if (!isValidObjectIdStr(_id)) {
            return response.status(400).json({
                message: "ID bàn không hợp lệ",
                error: true,
                success: false
            });
        }

        const table = await TableModel.findById(_id);
        if (!table) {
            return response.status(404).json({
                message: "Không tìm thấy bàn",
                error: true,
                success: false
            });
        }

        const [activeTableOrder, paidUnservedOrder, upcomingBooking] = await Promise.all([
            TableOrderModel.exists({ tableId: _id, status: { $in: ['active', 'ending'] } }),
            TableOrderModel.exists({
                tableId: _id,
                status: 'paid',
                'items.status': { $in: ['pending', 'cooking', 'done'] }
            }),
            BookingModel.exists({
                tableId: _id,
                status: { $in: ['pending', 'confirmed'] },
                bookingDate: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) }
            })
        ]);

        if (activeTableOrder || paidUnservedOrder || table.status === 'occupied') {
            return response.status(400).json({
                message: "Không thể xóa bàn đang có khách phục vụ, hóa đơn chưa thanh toán hoặc còn món chưa phục vụ",
                error: true,
                success: false
            });
        }

        if (upcomingBooking) {
            return response.status(400).json({
                message: "Không thể xóa bàn đang có lịch đặt trước chờ phục vụ",
                error: true,
                success: false
            });
        }

        await TableModel.findByIdAndDelete(_id);

        emitTableUpdated({ _id, deleted: true });

        return response.status(200).json({
            message: "Xóa bàn thành công",
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi xóa bàn");
    }
}

// Update table status
export async function updateTableStatusController(request, response) {
    try {
        const { _id, status } = request.body || {};

        if (!_id || !status) {
            return response.status(400).json({
                message: "Vui lòng cung cấp ID bàn và trạng thái",
                error: true,
                success: false
            });
        }

        if (!isValidObjectIdStr(_id)) {
            return response.status(400).json({
                message: "ID bàn không hợp lệ",
                error: true,
                success: false
            });
        }

        if (typeof status !== "string" || !VALID_TABLE_STATUSES.includes(status)) {
            return response.status(400).json({
                message: "Trạng thái không hợp lệ",
                error: true,
                success: false
            });
        }

        if (status === 'available' || status === 'maintenance') {
            const hasActiveOrder = await TableOrderModel.exists({
                tableId: _id,
                status: { $in: ['active', 'ending'] }
            });
            if (hasActiveOrder) {
                return response.status(400).json({
                    message: "Không thể đổi trạng thái bàn sang trống hoặc bảo trì khi đang có đơn hàng chưa thanh toán",
                    error: true,
                    success: false
                });
            }
        }

        const updatedTable = await TableModel.findByIdAndUpdate(
            _id,
            { status },
            { new: true, runValidators: true }
        ).select('-qrCode -qrCodeToken');

        if (!updatedTable) {
            return response.status(404).json({
                message: "Không tìm thấy bàn",
                error: true,
                success: false
            });
        }

        emitTableUpdated(updatedTable);

        return response.status(200).json({
            message: "Cập nhật trạng thái bàn thành công",
            data: updatedTable,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi cập nhật trạng thái bàn");
    }
}

// Get available tables (+ caller's own reserved tables for today's confirmed bookings when authenticated)
export async function getAvailableTablesController(request, response) {
    try {
        const rawToken =
            extractBearerToken(request.headers?.authorization) ||
            request.cookies?.accessToken;
        const authUser = rawToken ? await verifyAccessTokenUser(rawToken) : null;

        let reservedTableIds = [];
        if (authUser) {
            const ownerOr = buildCustomerBookingOwnerOr(authUser._id, authUser);
            if (ownerOr.length > 0) {
                const { todayStr } = getVietnamNowParts();
                const startOfDay = new Date(`${todayStr}T00:00:00.000+07:00`);
                const endOfDay = new Date(`${todayStr}T23:59:59.999+07:00`);
                const myBookings = await BookingModel.find({
                    bookingDate: { $gte: startOfDay, $lte: endOfDay },
                    status: 'confirmed',
                    $or: ownerOr
                })
                    .select('tableId')
                    .lean();
                reservedTableIds = myBookings.map((b) => b.tableId).filter(Boolean);
            }
        }

        const tableFilter = reservedTableIds.length > 0
            ? {
                isActive: { $ne: false },
                $or: [
                    { status: 'available' },
                    { _id: { $in: reservedTableIds }, status: 'reserved' }
                ]
            }
            : {
                status: 'available',
                isActive: { $ne: false }
            };

        const tables = await TableModel.find(tableFilter)
            .select('-qrCode -qrCodeToken')
            .sort({ tableNumber: 1 });

        return response.status(200).json({
            message: "Lấy danh sách bàn trống thành công",
            data: tables,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi lấy danh sách bàn trống");
    }
}

// PB08 - Lọc và kiểm tra nhanh số lượng bàn trống theo khung giờ trong tương lai
export async function getTablesAvailabilityByTimeController(request, response) {
    try {
        const rawDate = request.query?.date;
        const rawTime = request.query?.time === undefined ? "18:00" : request.query.time;
        const rawDuration = request.query?.duration === undefined ? 2 : request.query.duration;

        if (!rawDate) {
            return response.status(400).json({
                message: "Vui lòng chọn ngày cần kiểm tra bàn trống",
                error: true,
                success: false
            });
        }

        const parsedDate = parseVNDate(rawDate);
        if (!parsedDate) {
            return response.status(400).json({
                message: "Ngày kiểm tra không hợp lệ (định dạng YYYY-MM-DD)",
                error: true,
                success: false
            });
        }

        if (!isValidTimeHHmm(rawTime)) {
            return response.status(400).json({
                message: "Giờ kiểm tra không hợp lệ (định dạng HH:mm)",
                error: true,
                success: false
            });
        }
        const cleanTime = rawTime.trim();
        const checkMinutes = timeToMinutes(cleanTime);
        if (checkMinutes < AVAILABILITY_START_MINUTES || checkMinutes > AVAILABILITY_END_MINUTES) {
            return response.status(400).json({
                message: "Khung giờ kiểm tra phải nằm trong khoảng 10:00 – 21:30",
                error: true,
                success: false
            });
        }

        const parsedDuration = parseStrictNumber(rawDuration, { min: 0.25, max: 12 });
        if (parsedDuration === null) {
            return response.status(400).json({
                message: "Thời lượng phục vụ phải là số từ 0.25 đến 12 giờ",
                error: true,
                success: false
            });
        }

        // Tự động giải phóng các yêu cầu giữ bàn chưa thanh toán cọc quá 15 phút
        const staleCutoff = new Date(Date.now() - 15 * 60 * 1000);
        await BookingModel.updateMany(
            {
                status: 'pending',
                depositPaid: false,
                createdAt: { $lt: staleCutoff }
            },
            {
                $set: {
                    status: 'cancelled',
                    cancelledBy: 'system',
                    cancelledAt: new Date(),
                    cancellationReason: 'Tự động hủy do quá thời hạn 15 phút thanh toán tiền cọc'
                }
            }
        );

        const { dateStr, startOfDay, endOfDay } = parsedDate;

        const [allTables, bookingsInDay, activeTableOrders] = await Promise.all([
            TableModel.find().select('-qrCode -qrCodeToken').sort({ tableNumber: 1 }),
            BookingModel.find({
                bookingDate: { $gte: startOfDay, $lte: endOfDay },
                status: { $in: ['pending', 'confirmed'] }
            }).select('tableId bookingTime customerName phone numberOfGuests status specialRequests depositPaid').lean(),
            TableOrderModel.find({
                status: { $in: ['active', 'ending'] }
            }).select('tableId tableNumber').lean()
        ]);

        const activeOrderTableIds = new Set(
            activeTableOrders.map(o => o.tableId?.toString()).filter(Boolean)
        );
        const activeOrderTableNumbers = new Set(
            activeTableOrders.map(o => String(o.tableNumber || '').toUpperCase().trim()).filter(Boolean)
        );

        const targetMinutes = timeToMinutes(cleanTime);
        const slotDurationMinutes = parsedDuration * 60;

        const { todayStr, nowMinutesVN } = getVietnamNowParts();
        const isToday = dateStr === todayStr;

        const tableListWithAvailability = allTables.map((table) => {
            const tableObj = table.toObject();

            if (table.status === 'maintenance' || table.isActive === false) {
                return {
                    ...tableObj,
                    isAvailable: false,
                    statusForTime: 'maintenance',
                    bookingInfo: null
                };
            }

            const conflictingBooking = bookingsInDay.find((b) => {
                if (b.tableId?.toString() !== table._id.toString()) return false;
                const bMinutes = timeToMinutes(b.bookingTime);
                return Math.abs(bMinutes - targetMinutes) < slotDurationMinutes;
            });

            let isAvailable = true;
            let statusForTime = 'available';
            let bookingInfo = null;

            const isCurrentlyOccupied =
                table.status === 'occupied' ||
                activeOrderTableIds.has(table._id.toString()) ||
                activeOrderTableNumbers.has(String(table.tableNumber || '').toUpperCase().trim());

            if (conflictingBooking) {
                isAvailable = false;
                statusForTime = 'reserved';
                bookingInfo = {
                    bookingId: conflictingBooking._id,
                    customerName: conflictingBooking.customerName,
                    phone: conflictingBooking.phone,
                    bookingTime: conflictingBooking.bookingTime,
                    numberOfGuests: conflictingBooking.numberOfGuests,
                    status: conflictingBooking.status,
                    depositPaid: Boolean(conflictingBooking.depositPaid)
                };
            } else if (isToday && isCurrentlyOccupied && Math.abs(targetMinutes - nowMinutesVN) < slotDurationMinutes) {
                isAvailable = false;
                statusForTime = 'occupied';
            }

            return {
                ...tableObj,
                isAvailable,
                statusForTime,
                bookingInfo
            };
        });

        const availableCount = tableListWithAvailability.filter(t => t.isAvailable).length;
        const reservedCount = tableListWithAvailability.filter(t => t.statusForTime === 'reserved').length;
        const occupiedCount = tableListWithAvailability.filter(t => t.statusForTime === 'occupied').length;

        return response.status(200).json({
            message: `Kiểm tra bàn trống khung giờ ${cleanTime} ngày ${dateStr} thành công`,
            data: {
                tables: tableListWithAvailability,
                stats: {
                    total: tableListWithAvailability.length,
                    availableCount,
                    reservedCount,
                    occupiedCount
                },
                query: {
                    date: dateStr,
                    time: cleanTime,
                    duration: parsedDuration
                }
            },
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi kiểm tra bàn trống theo khung giờ");
    }
}
