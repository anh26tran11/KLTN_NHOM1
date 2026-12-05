import React, { useState, useEffect } from 'react';
import { format } from 'date-fns';
import SummaryApi from '../common/SummaryApi';
import Axios from '../utils/Axios';
import AxiosToastError from '../utils/AxiosToastError';
import { LuEye, LuCheck, LuX } from 'react-icons/lu';
import { CalendarCheck, RefreshCw } from 'lucide-react';
import Loading from '../components/Loading';
import ConfirmBox from '../components/ConfirmBox';
import successAlert from '../utils/successAlert';
import DynamicTable from '@/components/table/dynamic-table';
import {
    Card,
    CardFooter,
    CardHeader,
    CardTitle,
    CardDescription,
} from '@/components/ui/card';
import GlareHover from '@/components/GlareHover';
import { Button } from '@/components/ui/button';
import ViewBookingDetails from '@/components/ViewBookingDetails';
import { getSocket } from '../utils/socket';
import toast from 'react-hot-toast';

const BookingManagementPage = () => {
    const [loading, setLoading] = useState(false);
    const [data, setData] = useState([]);

    const [openViewDetails, setOpenViewDetails] = useState(false);
    const [selectedBooking, setSelectedBooking] = useState(null);

    const [openConfirmBox, setOpenConfirmBox] = useState(false);
    const [confirmAction, setConfirmAction] = useState(null);
    const [actionBooking, setActionBooking] = useState(null);

    const fetchBookings = async () => {
        try {
            setLoading(true);
            const response = await Axios({
                ...SummaryApi.get_all_bookings,
            });

            if (response.data.success) {
                const formattedData = response.data.data.map((item, index) => ({
                    id: index + 1,
                    _id: item._id,
                    customerName: item.customerName,
                    phone: item.phone,
                    email: item.email || 'N/A',
                    tableNumber: item.tableId?.tableNumber || 'N/A',
                    tableId: item.tableId?._id,
                    numberOfGuests: item.numberOfGuests,
                    bookingDate: format(
                        new Date(item.bookingDate),
                        'dd/MM/yyyy'
                    ),
                    bookingTime: item.bookingTime,
                    status: item.status,
                    depositAmount: item.depositAmount || 0,
                    depositPaid: item.depositPaid,
                    specialRequests: item.specialRequests || '',
                    hasPreOrder: item.hasPreOrder,
                    preOrderId: item.preOrderId,
                    preOrderTotal: item.preOrderTotal,
                    createdAt: format(
                        new Date(item.createdAt),
                        'dd/MM/yyyy HH:mm'
                    ),
                    rawData: item,
                }));
                setData(formattedData);
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchBookings();

        const socket = getSocket();
        if (!socket.connected) socket.connect();

        const handleBookingPaid = (booking) => {
            fetchBookings();
            toast.success(
                `🎉 Đặt bàn của ${booking?.customerName || 'khách'} đã thanh toán 500.000đ tiền cọc qua SePay!`,
                { duration: 6000 }
            );
        };

        const handleBookingUpdated = () => {
            fetchBookings();
        };

        socket.on('booking:deposit_paid', handleBookingPaid);
        socket.on('booking:updated', handleBookingUpdated);
        socket.on('order:paid', handleBookingUpdated);

        return () => {
            socket.off('booking:deposit_paid', handleBookingPaid);
            socket.off('booking:updated', handleBookingUpdated);
            socket.off('order:paid', handleBookingUpdated);
        };
    }, []);

    const handleConfirmBooking = async () => {
        try {
            const response = await Axios({
                ...SummaryApi.confirm_booking,
                data: { _id: actionBooking._id },
            });

            if (response.data.success) {
                successAlert(response.data.message);
                fetchBookings();
                setOpenConfirmBox(false);
            }
        } catch (error) {
            AxiosToastError(error);
        }
    };

    const handleCancelBooking = async () => {
        try {
            const response = await Axios({
                ...SummaryApi.cancel_booking,
                data: {
                    _id: actionBooking._id,
                    cancelledBy: 'manager',
                },
            });

            if (response.data.success) {
                successAlert(response.data.message);
                fetchBookings();
                setOpenConfirmBox(false);
            }
        } catch (error) {
            AxiosToastError(error);
        }
    };

    const getStatusBadge = (status) => {
        const statusConfig = {
            pending: {
                text: 'Chờ xác nhận',
                className: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20',
            },
            confirmed: {
                text: 'Đã xác nhận',
                className: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20',
            },
            cancelled: {
                text: 'Đã hủy',
                className: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20',
            },
            completed: {
                text: 'Hoàn thành',
                className: 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border border-slate-500/20',
            },
        };

        const config = statusConfig[status] || statusConfig.pending;

        return (
            <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${config.className}`}
            >
                {config.text}
            </span>
        );
    };

    const columns = [
        {
            key: 'customerName',
            label: 'Tên khách',
            type: 'string',
            sortable: true,
            format: (value, row) => (
                <div className="flex flex-col">
                    <span>{value}</span>
                    {row.hasPreOrder && (
                        <span className="text-[10px] bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded-full w-fit mt-1">
                            + Đặt món
                        </span>
                    )}
                </div>
            ),
        },
        { key: 'phone', label: 'Số ĐT', type: 'string', sortable: true },
        { key: 'tableNumber', label: 'Số bàn', type: 'string', sortable: true },
        {
            key: 'numberOfGuests',
            label: 'Số người',
            type: 'number',
            sortable: true,
        },
        {
            key: 'bookingDate',
            label: 'Ngày đặt',
            type: 'string',
            sortable: true,
        },
        { key: 'bookingTime', label: 'Giờ', type: 'string', sortable: true },
        {
            key: 'status',
            label: 'Trạng thái',
            type: 'string',
            sortable: true,
            format: (value) => getStatusBadge(value),
        },
        {
            key: 'depositAmount',
            label: 'Thanh toán',
            type: 'string',
            sortable: true,
            format: (value, row) => (
                <div className="flex flex-col">
                    <span className="text-xs text-gray-500">
                        Cọc:{' '}
                        {value > 0 ? value.toLocaleString('vi-VN') + 'đ' : '-'}
                    </span>
                    {row.hasPreOrder && (
                        <span className="text-xs text-purple-600 font-medium">
                            Món: {row.preOrderTotal?.toLocaleString('vi-VN')}đ
                        </span>
                    )}
                    {(value > 0 || row.hasPreOrder) && (
                        <span
                            className={`text-xs mt-1 ${
                                row.depositPaid
                                    ? 'text-green-600'
                                    : 'text-yellow-600'
                            }`}
                        >
                            {row.depositPaid
                                ? 'Đã thanh toán'
                                : 'Chưa thanh toán'}
                        </span>
                    )}
                </div>
            ),
        },
        {
            key: 'action',
            label: 'Thao tác',
            type: 'string',
            sortable: false,
            format: (value, row) =>
                row ? (
                    <div className="flex gap-2">
                        <button
                            className="p-2 bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-xl hover:bg-blue-200 transition-colors"
                            onClick={(e) => {
                                e.stopPropagation();
                                setSelectedBooking(row.rawData);
                                setOpenViewDetails(true);
                            }}
                            title="Xem chi tiết"
                        >
                            <LuEye size={18} />
                        </button>
                        {row.status === 'pending' && (
                            <button
                                className="p-2 bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400 rounded-xl hover:bg-green-200 transition-colors"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setActionBooking(row);
                                    setConfirmAction('confirm');
                                    setOpenConfirmBox(true);
                                }}
                                title="Xác nhận"
                            >
                                <LuCheck size={18} />
                            </button>
                        )}
                        {(row.status === 'pending' ||
                            row.status === 'confirmed') && (
                            <button
                                className="p-2 bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 rounded-xl hover:bg-red-200 transition-colors"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setActionBooking(row);
                                    setConfirmAction('cancel');
                                    setOpenConfirmBox(true);
                                }}
                                title="Hủy"
                            >
                                <LuX size={18} />
                            </button>
                        )}
                    </div>
                ) : null,
        },
    ];

    return (
        <div className="w-full space-y-3.5 sm:space-y-4 pb-4 min-w-0">
            {/* Header Card đồng bộ chuẩn CategoryPage */}
            <Card className="p-4 sm:p-6 flex flex-col sm:flex-row justify-between gap-4 border-border/80 rounded-xl shadow-xs items-start sm:items-center bg-card w-full min-w-0">
                <div className="flex items-center gap-3.5 min-w-0">
                    <div className="p-3 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <CalendarCheck className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight">
                            Quản lý đặt bàn
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                            Quản lý danh sách đặt bàn, trạng thái giữ chỗ và đặt cọc của khách hàng
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end shrink-0">
                    <Button
                        variant="outline"
                        onClick={fetchBookings}
                        disabled={loading}
                        className="h-10 px-3.5 text-xs sm:text-sm font-medium flex items-center justify-center gap-2 rounded-xl cursor-pointer w-full sm:w-auto"
                    >
                        <RefreshCw
                            className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-primary' : ''}`}
                        />
                        Làm mới
                    </Button>
                </div>
            </Card>

            <div className="w-full overflow-hidden rounded-xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs">
                <DynamicTable
                    data={data}
                    columns={columns}
                    pageSize={10}
                    sortable={true}
                    searchable={true}
                    searchPlaceholder="Tìm kiếm tên khách, SĐT, số bàn..."
                    filterable={false}
                    groupable={false}
                />
            </div>

            {loading && <Loading />}

            {openViewDetails && selectedBooking && (
                <ViewBookingDetails
                    close={() => setOpenViewDetails(false)}
                    data={selectedBooking}
                    fetchData={fetchBookings}
                />
            )}

            {openConfirmBox && (
                <ConfirmBox
                    close={() => setOpenConfirmBox(false)}
                    cancel={() => setOpenConfirmBox(false)}
                    confirm={
                        confirmAction === 'confirm'
                            ? handleConfirmBooking
                            : handleCancelBooking
                    }
                    title={
                        confirmAction === 'confirm'
                            ? 'Xác nhận đặt bàn'
                            : 'Hủy đặt bàn'
                    }
                    message={
                        confirmAction === 'confirm'
                            ? 'Bạn có chắc chắn muốn xác nhận đặt bàn này?'
                            : actionBooking?.depositPaid
                            ? 'Đặt bàn này đã thanh toán cọc. Hủy đặt bàn sẽ tự động hoàn tiền cho khách. Bạn có chắc chắn muốn hủy?'
                            : 'Bạn có chắc chắn muốn hủy đặt bàn này?'
                    }
                    confirmText={
                        confirmAction === 'confirm' ? 'Xác nhận' : 'Hủy đặt bàn'
                    }
                    cancelText="Đóng"
                />
            )}
        </div>
    );
};

export default BookingManagementPage;
