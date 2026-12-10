import React, { useState, useEffect, useMemo, useRef } from 'react';
import { format } from 'date-fns';
import SummaryApi from '../common/SummaryApi';
import Axios from '../utils/Axios';
import AxiosToastError from '../utils/AxiosToastError';
import { LuEye, LuCheck, LuX } from 'react-icons/lu';
import {
    CalendarCheck,
    RefreshCw,
    Search,
    Eye,
    Check,
    X,
    ChevronLeft,
    ChevronRight,
} from 'lucide-react';
import Loading from '../components/Loading';
import ConfirmBox from '../components/ConfirmBox';
import successAlert from '../utils/successAlert';
import DynamicTable from '@/components/table/dynamic-table';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DateInput } from '@/components/ui/date-input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import ViewBookingDetails from '@/components/ViewBookingDetails';
import { getSocket } from '../utils/socket';
import toast from 'react-hot-toast';
import { useLanguage } from '@/context/LanguageContext';

const MOBILE_PAGE_SIZE = 10;

const BookingManagementPage = () => {
    const { t, language } = useLanguage();
    const tRef = useRef(t);
    tRef.current = t;
    const [loading, setLoading] = useState(false);
    const [data, setData] = useState([]);

    const [searchTerm, setSearchTerm] = useState('');
    const [selectedDate, setSelectedDate] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [mobilePage, setMobilePage] = useState(1);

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
                const formattedData = response.data.data.map((item, index) => {
                    const parsedBookingDate = item.bookingDate
                        ? new Date(item.bookingDate)
                        : null;
                    const isValidBookingDate =
                        parsedBookingDate &&
                        !Number.isNaN(parsedBookingDate.getTime());

                    return {
                        id: index + 1,
                        _id: item._id,
                        customerName: item.customerName,
                        phone: item.phone,
                        email: item.email || 'N/A',
                        tableNumber: item.tableId?.tableNumber || 'N/A',
                        tableId: item.tableId?._id,
                        numberOfGuests: item.numberOfGuests,
                        bookingDate: isValidBookingDate
                            ? format(parsedBookingDate, 'dd/MM/yyyy')
                            : 'N/A',
                        bookingDateISO: isValidBookingDate
                            ? format(parsedBookingDate, 'yyyy-MM-dd')
                            : '',
                        bookingTime: item.bookingTime,
                        status: item.status,
                        depositAmount: item.depositAmount || 0,
                        depositPaid: item.depositPaid,
                        depositRefunded: Boolean(item.depositRefunded),
                        refundStatus: item.refundStatus || 'none',
                        specialRequests: item.specialRequests || '',
                        hasPreOrder: item.hasPreOrder,
                        preOrderId: item.preOrderId,
                        preOrderTotal: item.preOrderTotal,
                        paymentIntentId: item.paymentIntentId || '',
                        shareCode: item.shareCode || '',
                        createdAt: format(
                            new Date(item.createdAt),
                            'dd/MM/yyyy HH:mm'
                        ),
                        rawData: item,
                    };
                });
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
                `🎉 ${tRef.current('adminBookings.toasts.depositPaidRealtime', {
                    name: booking?.customerName || tRef.current('adminBookings.toasts.defaultGuestName'),
                })}`,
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

    const filteredData = useMemo(() => {
        const query = searchTerm.trim().toLowerCase();
        const compactQuery = query.replace(/\s+/g, '');

        return data.filter((booking) => {
            if (statusFilter !== 'all' && booking.status !== statusFilter) {
                return false;
            }
            if (selectedDate && booking.bookingDateISO !== selectedDate) {
                return false;
            }
            if (query) {
                const derivedCode = booking._id
                    ? `RSH${String(booking._id).slice(-6).toUpperCase()}`
                    : '';
                const fields = [
                    booking.customerName,
                    booking.phone,
                    booking.tableNumber,
                    `bàn ${booking.tableNumber}`,
                    `table ${booking.tableNumber}`,
                    booking._id,
                    booking.paymentIntentId,
                    booking.shareCode,
                    derivedCode,
                ];
                const matchesText = fields.some((field) =>
                    String(field || '').toLowerCase().includes(query)
                );
                const matchesPhoneCompact =
                    compactQuery &&
                    String(booking.phone || '')
                        .replace(/\s+/g, '')
                        .toLowerCase()
                        .includes(compactQuery);

                if (!matchesText && !matchesPhoneCompact) {
                    return false;
                }
            }
            return true;
        });
    }, [data, searchTerm, selectedDate, statusFilter]);

    const hasActiveFilters = Boolean(
        searchTerm.trim() || selectedDate || statusFilter !== 'all'
    );

    const resetFilters = () => {
        setSearchTerm('');
        setSelectedDate('');
        setStatusFilter('all');
        setMobilePage(1);
    };

    const totalMobilePages = Math.max(
        1,
        Math.ceil(filteredData.length / MOBILE_PAGE_SIZE)
    );
    const safeMobilePage = Math.min(mobilePage, totalMobilePages);
    const paginatedMobileData = useMemo(() => {
        const startIdx = (safeMobilePage - 1) * MOBILE_PAGE_SIZE;
        return filteredData.slice(startIdx, startIdx + MOBILE_PAGE_SIZE);
    }, [filteredData, safeMobilePage]);

    const openDetailsModal = (booking) => {
        setSelectedBooking(booking.rawData);
        setOpenViewDetails(true);
    };

    const openConfirmActionModal = (booking, action) => {
        setActionBooking(booking);
        setConfirmAction(action);
        setOpenConfirmBox(true);
    };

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
                text: t('adminBookings.status.pending'),
                className:
                    'bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30',
            },
            confirmed: {
                text: t('adminBookings.status.confirmed'),
                className:
                    'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30',
            },
            cancelled: {
                text: t('adminBookings.status.cancelled'),
                className:
                    'bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30',
            },
            completed: {
                text: t('adminBookings.status.completed'),
                className:
                    'bg-muted text-muted-foreground border border-border',
            },
        };

        const config = statusConfig[status] || statusConfig.pending;

        return (
            <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${config.className}`}
            >
                {config.text}
            </span>
        );
    };

    const renderDepositStatus = (booking) => {
        const amount = Number(booking.depositAmount) || 0;
        const isCancelled = booking.status === 'cancelled';
        const isRefunded = Boolean(booking.depositRefunded) || booking.refundStatus === 'refunded';
        const isRefundPending =
            isCancelled && Boolean(booking.depositPaid) && !isRefunded && booking.refundStatus === 'pending_manual';

        if (isCancelled) {
            if (booking.depositPaid) {
                if (isRefunded) {
                    return (
                        <span className="font-bold text-sky-700 dark:text-sky-400 text-right tabular-nums">
                            {amount > 0
                                ? t('adminBookings.deposit.refundedWithAmount', {
                                      amount: amount.toLocaleString('vi-VN'),
                                  })
                                : t('adminBookings.deposit.refunded')}
                        </span>
                    );
                }
                if (isRefundPending) {
                    return (
                        <span className="font-bold text-amber-700 dark:text-amber-400 text-right tabular-nums">
                            {amount > 0
                                ? t('adminBookings.deposit.refundPendingWithAmount', {
                                      amount: amount.toLocaleString('vi-VN'),
                                  })
                                : t('adminBookings.deposit.refundPending')}
                        </span>
                    );
                }
                return (
                    <span className="font-semibold text-rose-600 dark:text-rose-400 text-right">
                        {t('adminBookings.deposit.cancelledNonRefundable')}
                    </span>
                );
            }
            if (amount > 0 || booking.hasPreOrder) {
                return (
                    <span className="font-medium text-muted-foreground text-right">
                        {t('adminBookings.deposit.cancelledUnpaid')}
                    </span>
                );
            }
        }

        if (booking.depositPaid) {
            return (
                <span className="font-bold text-emerald-700 dark:text-emerald-400 text-right tabular-nums">
                    {amount > 0
                        ? t('adminBookings.deposit.paidWithAmount', {
                              amount: amount.toLocaleString('vi-VN'),
                          })
                        : t('adminBookings.deposit.paid')}
                </span>
            );
        }
        if (amount > 0 || booking.hasPreOrder) {
            return (
                <span className="font-semibold text-amber-700 dark:text-amber-400 text-right tabular-nums">
                    {amount > 0
                        ? t('adminBookings.deposit.unpaidWithAmount', {
                              amount: amount.toLocaleString('vi-VN'),
                          })
                        : t('adminBookings.deposit.unpaid')}
                </span>
            );
        }
        return (
            <span className="font-medium text-muted-foreground text-right">
                {t('adminBookings.deposit.notRequired')}
            </span>
        );
    };

    const formatTableLabel = (tableNumber) => {
        if (!tableNumber || tableNumber === 'N/A') return t('adminBookings.unassignedTable');
        const str = String(tableNumber);
        if (str.toLowerCase().startsWith('bàn ')) {
            return language === 'en' ? str.replace(/^bàn\s+/i, 'Table ') : str;
        }
        return t('adminBookings.tablePrefix', { table: str });
    };

    const columns = [
        {
            key: 'customerName',
            label: t('adminBookings.columns.customerName'),
            type: 'string',
            sortable: true,
            format: (value, row) => (
                <div className="flex flex-col">
                    <span>{value}</span>
                    {row.hasPreOrder && (
                        <span className="text-[10px] bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded-full w-fit mt-1">
                            {t('adminBookings.preOrderBadge')}
                        </span>
                    )}
                </div>
            ),
        },
        { key: 'phone', label: t('adminBookings.columns.phone'), type: 'string', sortable: true },
        { key: 'tableNumber', label: t('adminBookings.columns.tableNumber'), type: 'string', sortable: true },
        {
            key: 'numberOfGuests',
            label: t('adminBookings.columns.guests'),
            type: 'number',
            sortable: true,
        },
        {
            key: 'bookingDate',
            label: `${t('adminBookings.columns.bookingDate')} / ${t('adminBookings.columns.bookingTime')}`,
            type: 'string',
            sortable: true,
            format: (value, row) => (
                <div className="flex flex-col leading-tight whitespace-nowrap">
                    <span className="font-medium text-foreground">{value}</span>
                    {row?.bookingTime && (
                        <span className="text-xs font-semibold text-primary mt-0.5">
                            {row.bookingTime}
                        </span>
                    )}
                </div>
            ),
        },
        {
            key: 'status',
            label: t('adminBookings.columns.status'),
            type: 'string',
            sortable: true,
            format: (value) => getStatusBadge(value),
        },
        {
            key: 'depositAmount',
            label: t('adminBookings.columns.payment'),
            type: 'string',
            sortable: true,
            format: (value, row) => (
                <div className="flex flex-col">
                    <span className="text-xs text-gray-500">
                        {t('adminBookings.deposit.colDeposit')}{' '}
                        {value > 0 ? value.toLocaleString('vi-VN') + 'đ' : '-'}
                    </span>
                    {row.hasPreOrder && (
                        <span className="text-xs text-purple-600 font-medium">
                            {t('adminBookings.deposit.colPreOrder')} {row.preOrderTotal?.toLocaleString('vi-VN')}đ
                        </span>
                    )}
                    {(value > 0 || row.hasPreOrder) && (() => {
                        const isRowCancelled = row.status === 'cancelled';
                        const isRowRefunded =
                            Boolean(row.depositRefunded) || row.refundStatus === 'refunded';
                        const isRowRefundPending =
                            isRowCancelled &&
                            Boolean(row.depositPaid) &&
                            !isRowRefunded &&
                            row.refundStatus === 'pending_manual';

                        let statusText = row.depositPaid
                            ? t('adminBookings.deposit.paid')
                            : t('adminBookings.deposit.unpaidLabel');
                        let statusClass = row.depositPaid
                            ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                            : 'text-amber-600 dark:text-amber-400 font-medium';

                        if (isRowCancelled) {
                            if (row.depositPaid) {
                                if (isRowRefunded) {
                                    statusText = t('adminBookings.deposit.refunded');
                                    statusClass = 'text-sky-600 dark:text-sky-400 font-semibold';
                                } else if (isRowRefundPending) {
                                    statusText = t('adminBookings.deposit.refundPending');
                                    statusClass = 'text-amber-600 dark:text-amber-400 font-semibold';
                                } else {
                                    statusText = t('adminBookings.deposit.cancelledNonRefundable');
                                    statusClass = 'text-rose-600 dark:text-rose-400 font-medium';
                                }
                            } else {
                                statusText = t('adminBookings.deposit.cancelledUnpaid');
                                statusClass = 'text-muted-foreground';
                            }
                        }

                        return <span className={`text-xs mt-1 ${statusClass}`}>{statusText}</span>;
                    })()}
                </div>
            ),
        },
        {
            key: 'action',
            label: t('adminBookings.columns.action'),
            type: 'string',
            sortable: false,
            format: (value, row) =>
                row ? (
                    <div className="flex items-center gap-1.5 whitespace-nowrap">
                        <button
                            className="p-1.5 bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-lg hover:bg-blue-200 transition-colors cursor-pointer"
                            onClick={(e) => {
                                e.stopPropagation();
                                openDetailsModal(row);
                            }}
                            title={t('adminBookings.actions.viewDetails')}
                        >
                            <LuEye size={16} />
                        </button>
                        {row.status === 'pending' && (
                            <button
                                className="p-1.5 bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400 rounded-lg hover:bg-green-200 transition-colors cursor-pointer"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    openConfirmActionModal(row, 'confirm');
                                }}
                                title={t('adminBookings.actions.confirm')}
                            >
                                <LuCheck size={16} />
                            </button>
                        )}
                        {(row.status === 'pending' ||
                            row.status === 'confirmed') && (
                            <button
                                className="p-1.5 bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 rounded-lg hover:bg-red-200 transition-colors cursor-pointer"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    openConfirmActionModal(row, 'cancel');
                                }}
                                title={t('adminBookings.actions.cancel')}
                            >
                                <LuX size={16} />
                            </button>
                        )}
                    </div>
                ) : null,
        },
    ];

    return (
        <div className="w-full space-y-3.5 sm:space-y-4 pb-4 min-w-0">
            {/* Header Card */}
            <Card className="p-4 sm:p-6 flex flex-row items-center justify-between gap-3 sm:gap-4 border-border/80 rounded-2xl sm:rounded-xl shadow-xs bg-card w-full min-w-0">
                <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
                    <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <CalendarCheck className="w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-lg sm:text-2xl font-bold text-foreground tracking-tight leading-tight">
                            {t('adminBookings.title')}
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 leading-snug">
                            {t('adminBookings.subtitle')}
                        </p>
                    </div>
                </div>

                <Button
                    type="button"
                    variant="outline"
                    onClick={fetchBookings}
                    disabled={loading}
                    aria-label={t('adminBookings.refreshAria')}
                    className="w-10 h-10 p-0 has-[>svg]:px-0 sm:w-auto sm:h-10 sm:px-3.5 sm:has-[>svg]:px-3.5 flex items-center justify-center gap-2 rounded-xl text-xs sm:text-sm font-medium shrink-0 cursor-pointer"
                >
                    <RefreshCw
                        className={`w-4 h-4 sm:w-3.5 sm:h-3.5 ${
                            loading ? 'animate-spin text-primary' : ''
                        }`}
                    />
                    <span className="hidden sm:inline">{t('adminBookings.refresh')}</span>
                </Button>
            </Card>

            {/* Filter Card */}
            <div className="rounded-2xl sm:rounded-xl border border-border/80 bg-card p-3 sm:p-4 shadow-xs w-full min-w-0">
                <div className="flex flex-col md:flex-row md:items-center gap-2 md:gap-3">
                    <div className="relative flex-1 min-w-0">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                        <Input
                            type="text"
                            aria-label={t('adminBookings.searchAria')}
                            placeholder={t('adminBookings.searchPlaceholder')}
                            value={searchTerm}
                            onChange={(e) => {
                                setSearchTerm(e.target.value);
                                setMobilePage(1);
                            }}
                            className="w-full pl-10 pr-9 h-10 text-xs sm:text-sm rounded-xl bg-background border-border/80"
                        />
                        {searchTerm && (
                            <button
                                type="button"
                                aria-label={t('adminBookings.clearSearchAria')}
                                onClick={() => {
                                    setSearchTerm('');
                                    setMobilePage(1);
                                }}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 md:flex md:items-center md:gap-2.5 shrink-0">
                        <DateInput
                            placeholder={t('adminBookings.datePlaceholder')}
                            aria-label={t('adminBookings.dateAria')}
                            value={selectedDate}
                            onChange={(e) => {
                                setSelectedDate(e.target.value);
                                setMobilePage(1);
                            }}
                            className="md:w-44"
                        />

                        <Select
                            value={statusFilter}
                            onValueChange={(value) => {
                                setStatusFilter(value);
                                setMobilePage(1);
                            }}
                        >
                            <SelectTrigger
                                aria-label={t('adminBookings.statusAria')}
                                className="h-10 w-full min-w-0 md:w-48 px-2.5 sm:px-3 text-xs sm:text-sm rounded-xl bg-background border-border/80"
                            >
                                <SelectValue placeholder={t('adminBookings.statusAll')} />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">
                                    {t('adminBookings.statusAll')}
                                </SelectItem>
                                <SelectItem value="pending">
                                    {t('adminBookings.status.pending')}
                                </SelectItem>
                                <SelectItem value="confirmed">
                                    {t('adminBookings.status.confirmed')}
                                </SelectItem>
                                <SelectItem value="cancelled">
                                    {t('adminBookings.status.cancelled')}
                                </SelectItem>
                                <SelectItem value="completed">
                                    {t('adminBookings.status.completed')}
                                </SelectItem>
                            </SelectContent>
                        </Select>

                        {hasActiveFilters && (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={resetFilters}
                                className="col-span-2 md:col-span-1 h-9 md:h-10 px-3.5 has-[>svg]:px-3.5 rounded-xl text-xs sm:text-sm font-medium cursor-pointer shrink-0"
                            >
                                {t('adminBookings.resetBtn')}
                            </Button>
                        )}
                    </div>
                </div>
            </div>

            {/* Mobile Booking Card List */}
            <div className="md:hidden space-y-3">
                {loading && data.length === 0 ? (
                    <div className="bg-card rounded-2xl border border-border/80 shadow-xs px-4 py-12 text-center text-xs text-muted-foreground">
                        <RefreshCw className="w-6 h-6 animate-spin mx-auto text-primary mb-2.5" />
                        <span>{t('adminBookings.loadingList')}</span>
                    </div>
                ) : paginatedMobileData.length === 0 ? (
                    <div className="bg-card rounded-2xl border border-border/80 shadow-xs px-4 py-12 text-center">
                        <div className="max-w-xs mx-auto flex flex-col items-center gap-2.5">
                            <div className="w-12 h-12 rounded-2xl bg-muted flex items-center justify-center text-muted-foreground">
                                <CalendarCheck className="w-6 h-6" />
                            </div>
                            <p className="font-semibold text-sm text-foreground">
                                {hasActiveFilters
                                    ? t('adminBookings.emptyFilteredTitle')
                                    : t('adminBookings.emptyAllTitle')}
                            </p>
                            <p className="text-xs text-muted-foreground leading-relaxed">
                                {hasActiveFilters
                                    ? t('adminBookings.emptyFilteredDesc')
                                    : t('adminBookings.emptyAllDesc')}
                            </p>
                            {hasActiveFilters && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={resetFilters}
                                    className="mt-1 rounded-xl text-xs cursor-pointer"
                                >
                                    {t('adminBookings.resetFiltersBtn')}
                                </Button>
                            )}
                        </div>
                    </div>
                ) : (
                    <>
                        {paginatedMobileData.map((booking) => (
                            <div
                                key={booking._id}
                                className="rounded-2xl border border-border/80 bg-card p-3.5 shadow-xs"
                            >
                                {/* Top row */}
                                <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-center flex-wrap gap-1.5 min-w-0 flex-1">
                                        <h3 className="text-[15px] font-bold text-foreground leading-snug break-words">
                                            {booking.customerName}
                                        </h3>
                                        {booking.hasPreOrder && (
                                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary/15 text-primary border border-primary/20 whitespace-nowrap shrink-0">
                                                {t('adminBookings.preOrderBadge')}
                                            </span>
                                        )}
                                    </div>
                                    <div className="shrink-0">
                                        {getStatusBadge(booking.status)}
                                    </div>
                                </div>

                                {/* Sub-line */}
                                <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                                    {booking.phone} ·{' '}
                                    {formatTableLabel(booking.tableNumber)} ·{' '}
                                    {t('adminBookings.guestsCount', { count: booking.numberOfGuests })}
                                </p>

                                {/* Warm tinted date/time & deposit strip */}
                                <div className="bg-primary/5 border border-primary/10 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs mt-2.5">
                                    <span className="font-semibold text-foreground tabular-nums whitespace-nowrap">
                                        {booking.bookingDate} ·{' '}
                                        {booking.bookingTime}
                                    </span>
                                    {renderDepositStatus(booking)}
                                </div>

                                {/* Action footer */}
                                <div className="border-t border-border/60 pt-2.5 mt-2.5">
                                    {booking.status === 'pending' ? (
                                        <div className="grid grid-cols-3 gap-2">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={() =>
                                                    openDetailsModal(booking)
                                                }
                                                className="h-9 w-full px-2 has-[>svg]:px-2 rounded-xl text-xs font-semibold gap-1.5 border-border/80 bg-background hover:bg-muted text-foreground cursor-pointer"
                                            >
                                                <Eye className="w-3.5 h-3.5" />
                                                <span>{t('adminBookings.actions.detailsShort')}</span>
                                            </Button>
                                            <Button
                                                type="button"
                                                size="sm"
                                                onClick={() =>
                                                    openConfirmActionModal(
                                                        booking,
                                                        'confirm'
                                                    )
                                                }
                                                className="h-9 w-full px-2 has-[>svg]:px-2 rounded-xl text-xs font-semibold gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white shadow-xs cursor-pointer"
                                            >
                                                <Check className="w-3.5 h-3.5" />
                                                <span>{t('adminBookings.actions.confirm')}</span>
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={() =>
                                                    openConfirmActionModal(
                                                        booking,
                                                        'cancel'
                                                    )
                                                }
                                                className="h-9 w-full px-2 has-[>svg]:px-2 rounded-xl text-xs font-semibold gap-1.5 border-rose-500/30 bg-background hover:bg-rose-500/10 text-rose-600 dark:text-rose-400 cursor-pointer"
                                            >
                                                <X className="w-3.5 h-3.5" />
                                                <span>{t('adminBookings.actions.cancel')}</span>
                                            </Button>
                                        </div>
                                    ) : (
                                        <div className="flex items-center justify-end gap-2">
                                            {booking.status === 'confirmed' && (
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() =>
                                                        openConfirmActionModal(
                                                            booking,
                                                            'cancel'
                                                        )
                                                    }
                                                    className="h-9 px-3 has-[>svg]:px-3 rounded-xl text-xs font-semibold gap-1.5 border-rose-500/30 bg-background hover:bg-rose-500/10 text-rose-600 dark:text-rose-400 cursor-pointer"
                                                >
                                                    <X className="w-3.5 h-3.5" />
                                                    <span>{t('adminBookings.actions.cancel')}</span>
                                                </Button>
                                            )}
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={() =>
                                                    openDetailsModal(booking)
                                                }
                                                className="h-9 px-3.5 has-[>svg]:px-3.5 rounded-xl text-xs font-semibold gap-1.5 border-border/80 bg-background hover:bg-muted text-foreground cursor-pointer"
                                            >
                                                <Eye className="w-3.5 h-3.5" />
                                                <span>{t('adminBookings.actions.viewDetails')}</span>
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))}

                        {totalMobilePages > 1 && (
                            <div className="flex items-center justify-between gap-2 pt-1">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={safeMobilePage <= 1}
                                    onClick={() =>
                                        setMobilePage((prev) =>
                                            Math.max(1, prev - 1)
                                        )
                                    }
                                    className="h-9 px-3 has-[>svg]:px-2.5 rounded-xl text-xs font-medium gap-1 cursor-pointer"
                                >
                                    <ChevronLeft className="w-4 h-4" />
                                    <span>{t('adminBookings.pagination.prev')}</span>
                                </Button>
                                <span className="text-xs font-medium text-muted-foreground tabular-nums">
                                    {t('adminBookings.pagination.pageOf', {
                                        current: safeMobilePage,
                                        total: totalMobilePages,
                                    })}
                                </span>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={
                                        safeMobilePage >= totalMobilePages
                                    }
                                    onClick={() =>
                                        setMobilePage((prev) =>
                                            Math.min(totalMobilePages, prev + 1)
                                        )
                                    }
                                    className="h-9 px-3 has-[>svg]:px-2.5 rounded-xl text-xs font-medium gap-1 cursor-pointer"
                                >
                                    <span>{t('adminBookings.pagination.next')}</span>
                                    <ChevronRight className="w-4 h-4" />
                                </Button>
                            </div>
                        )}
                    </>
                )}
            </div>

            {/* Desktop Booking Table */}
            <div className="hidden md:block w-full overflow-hidden rounded-xl border border-border/80 bg-card p-3 sm:p-4 shadow-xs">
                <DynamicTable
                    data={filteredData}
                    columns={columns}
                    pageSize={10}
                    sortable={true}
                    searchable={false}
                    searchPlaceholder={t('adminBookings.searchPlaceholder')}
                    filterable={false}
                    groupable={false}
                />
            </div>

            {loading && (
                <div className="hidden md:block">
                    <Loading />
                </div>
            )}

            {openViewDetails && selectedBooking && (
                <ViewBookingDetails
                    close={() => setOpenViewDetails(false)}
                    data={selectedBooking}
                    fetchData={fetchBookings}
                    onUpdated={(updated) => setSelectedBooking(updated)}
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
                            ? t('adminBookings.confirmModal.confirmTitle')
                            : t('adminBookings.confirmModal.cancelTitle')
                    }
                    message={
                        confirmAction === 'confirm'
                            ? t('adminBookings.confirmModal.confirmMessage')
                            : actionBooking?.depositPaid
                            ? t('adminBookings.confirmModal.cancelWithDepositMessage')
                            : t('adminBookings.confirmModal.cancelMessage')
                    }
                    confirmText={
                        confirmAction === 'confirm'
                            ? t('adminBookings.confirmModal.confirmBtn')
                            : t('adminBookings.confirmModal.cancelBookingBtn')
                    }
                    cancelText={t('adminBookings.confirmModal.closeBtn')}
                />
            )}
        </div>
    );
};

export default BookingManagementPage;
