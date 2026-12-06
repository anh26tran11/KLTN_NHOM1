import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { IoClose } from 'react-icons/io5';
import { format } from 'date-fns';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Label } from '@radix-ui/react-label';
import Divider from './Divider';
import GlareHover from './GlareHover';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import toast from 'react-hot-toast';
import { Mail, QrCode, CheckCircle2, Clock, Copy } from 'lucide-react';
import PaymentQrImage from './PaymentQrImage';
import BookingShareCard from './BookingShareCard';
import {
    usePaymentConfig,
    formatBankDisplayName,
    buildVietQRUrl,
} from '../utils/paymentConfig';

const ViewBookingDetails = ({ close, data }) => {
    const [sendingMail, setSendingMail] = useState(false);

    const depositAmount = Number(data.depositAmount || 500000);
    const paymentCode = data.paymentIntentId || `RSH${data._id.toString().slice(-6).toUpperCase()}`;

    const {
        config: paymentConfig,
        loading: paymentConfigLoading,
        error: paymentConfigError,
        reload: reloadPaymentConfig,
    } = usePaymentConfig({
        enabled: !data.depositPaid,
        initialConfig: data,
    });

    const displayBankName = paymentConfig
        ? formatBankDisplayName(paymentConfig.bankCode, paymentConfig.bankName)
        : '';
    const qrUrl = buildVietQRUrl(paymentConfig, depositAmount, paymentCode);

    const handleResendMail = async () => {
        try {
            setSendingMail(true);
            const res = await Axios({
                ...SummaryApi.resend_booking_deposit_email,
                data: { bookingId: data._id }
            });
            if (res.data.success) {
                toast.success(res.data.message || 'Đã gửi lại email mã QR đặt cọc 500.000đ cho khách!');
            }
        } catch (err) {
            toast.error(err.response?.data?.message || 'Không thể gửi lại email đặt cọc');
        } finally {
            setSendingMail(false);
        }
    };

    const handleCopy = (text, msg) => {
        navigator.clipboard.writeText(text);
        toast.success(msg || 'Đã sao chép!');
    };
    const getStatusText = (status) => {
        const statusMap = {
            pending: 'Chờ xác nhận',
            confirmed: 'Đã xác nhận',
            cancelled: 'Đã hủy',
            completed: 'Hoàn thành',
        };
        return statusMap[status] || status;
    };

    const getStatusColor = (status) => {
        const colorMap = {
            pending: 'text-yellow-600',
            confirmed: 'text-green-600',
            cancelled: 'text-red-600',
            completed: 'text-gray-600',
        };
        return colorMap[status] || 'text-gray-600';
    };

    const getPaymentStatusText = (status) => {
        const statusMap = {
            pending: 'Chưa thanh toán',
            paid: 'Đã thanh toán',
            failed: 'Thất bại',
        };
        return statusMap[status] || status || 'Chưa thanh toán';
    };

    // Lắng nghe phím ESC để đóng modal
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') close();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [close]);

    return createPortal(
        <section
            data-modal="true"
            onClick={(e) => {
                if (e.target === e.currentTarget) close();
            }}
            className="bg-black/70 backdrop-blur-xs z-50 fixed inset-0 overflow-y-auto
                flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150"
        >
            <div className="relative w-full max-w-2xl my-auto animate-in zoom-in-95 duration-150">
                {/* Nút X nổi bên ngoài khung modal - tiện lợi thao tác và không bị che khuất */}
                <button
                    type="button"
                    onClick={close}
                    title="Đóng (Esc)"
                    aria-label="Đóng"
                    className="absolute -top-3.5 -right-3.5 sm:-top-4 sm:-right-4 z-50 w-9 h-9 sm:w-10 sm:h-10 
                        rounded-full bg-card border-2 border-border text-foreground hover:text-rose-500 hover:border-rose-500/60 
                        flex items-center justify-center shadow-2xl transition-all duration-150 hover:scale-110 active:scale-95 cursor-pointer backdrop-blur-sm"
                >
                    <IoClose size={22} />
                </button>

                <Card
                    className="w-full gap-0 p-0 border-border/80 overflow-hidden overflow-y-auto
                        max-h-[calc(100vh-100px)] scrollbarCustom scrollbar-hide shadow-2xl rounded-2xl bg-card"
                >
                    {/* Header */}
                    <CardHeader className="px-6 pt-5 pb-3 border-b border-border/60">
                        <div className="flex items-center justify-between">
                            <CardTitle className="text-lg text-highlight font-black uppercase tracking-wide">
                                Chi tiết đặt bàn
                            </CardTitle>
                        </div>
                    </CardHeader>

                <CardContent className="py-4 space-y-4 text-sm">
                    {/* Booking Info */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                        <div className="space-y-1 sm:space-y-2 min-w-0">
                            <Label className="text-muted-foreground">
                                Mã đặt bàn
                            </Label>
                            <p className="font-mono text-xs sm:text-sm font-medium break-all">{data._id}</p>
                        </div>
                        <div className="space-y-1 sm:space-y-2 min-w-0">
                            <Label className="text-muted-foreground">
                                Trạng thái
                            </Label>
                            <p
                                className={`font-bold ${getStatusColor(
                                    data.status
                                )}`}
                            >
                                {getStatusText(data.status)}
                            </p>
                        </div>
                    </div>

                    <Divider />

                    {/* Customer Info */}
                    <div>
                        <h3 className="font-semibold text-base mb-3">
                            Thông tin khách hàng
                        </h3>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label className="text-muted-foreground">
                                    Tên khách hàng
                                </Label>
                                <p className="font-medium">
                                    {data.customerName}
                                </p>
                            </div>
                            <div className="space-y-2">
                                <Label className="text-muted-foreground">
                                    Số điện thoại
                                </Label>
                                <p className="font-medium">{data.phone}</p>
                            </div>
                            {data.email && (
                                <div className="space-y-2 col-span-2 min-w-0">
                                    <Label className="text-muted-foreground">
                                        Email
                                    </Label>
                                    <p className="font-medium break-all">{data.email}</p>
                                </div>
                            )}
                        </div>
                    </div>

                    <Divider />

                    {/* Booking Details */}
                    <div>
                        <h3 className="font-semibold text-base mb-3">
                            Thông tin đặt bàn
                        </h3>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label className="text-muted-foreground">
                                    Số bàn
                                </Label>
                                <p className="font-medium">
                                    {data.tableId?.tableNumber || 'N/A'}
                                </p>
                            </div>
                            <div className="space-y-2">
                                <Label className="text-muted-foreground">
                                    Số người
                                </Label>
                                <p className="font-medium">
                                    {data.numberOfGuests} người
                                </p>
                            </div>
                            <div className="space-y-2">
                                <Label className="text-muted-foreground">
                                    Ngày đặt
                                </Label>
                                <p className="font-medium">
                                    {data.bookingDate
                                        ? new Date(data.bookingDate).toLocaleDateString(
                                              'vi-VN',
                                              { timeZone: 'Asia/Ho_Chi_Minh' }
                                          )
                                        : '—'}
                                </p>
                            </div>
                            <div className="space-y-2">
                                <Label className="text-muted-foreground">
                                    Giờ đặt
                                </Label>
                                <p className="font-medium">
                                    {data.bookingTime}
                                </p>
                            </div>
                            {data.tableId?.location && (
                                <div className="space-y-2 col-span-2">
                                    <Label className="text-muted-foreground">
                                        Vị trí bàn
                                    </Label>
                                    <p className="font-medium">
                                        {data.tableId.location}
                                    </p>
                                </div>
                            )}
                        </div>
                    </div>

                    {data.hasPreOrder && data.preOrderId && (
                        <>
                            <Divider />
                            <div>
                                <h3 className="font-semibold text-base mb-3">
                                    Thông tin đặt món trước
                                </h3>
                                <div className="space-y-3">
                                    <div className="flex justify-between items-center text-sm">
                                        <div className="flex items-center gap-2 flex-1 pr-4">
                                            <span className="font-medium">
                                                {data.preOrderId.product_details
                                                    ?.name || 'Combo món ăn'}
                                            </span>
                                        </div>
                                        <span className="font-medium whitespace-nowrap">
                                            {data.preOrderTotal?.toLocaleString(
                                                'vi-VN'
                                            )}
                                            đ
                                        </span>
                                    </div>
                                    <div className="flex justify-between items-center pt-2 border-t border-dashed mt-2">
                                        <span className="font-bold">
                                            Tổng tiền món:
                                        </span>
                                        <span className="font-bold text-purple-600">
                                            {data.preOrderTotal?.toLocaleString(
                                                'vi-VN'
                                            )}
                                            đ
                                        </span>
                                    </div>
                                    <div className="flex justify-between items-center">
                                        <span className="text-gray-500">
                                            Trạng thái thanh toán:
                                        </span>
                                        <span
                                            className={`font-medium ${
                                                [
                                                    'paid',
                                                    'Đã thanh toán',
                                                ].includes(
                                                    data.preOrderId
                                                        .payment_status
                                                )
                                                    ? 'text-green-600'
                                                    : 'text-yellow-600'
                                            }`}
                                        >
                                            {getPaymentStatusText(
                                                data.preOrderId.payment_status
                                            )}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </>
                    )}

                    {data.specialRequests && (
                        <>
                            <Divider />
                            <div className="space-y-2">
                                <Label className="text-muted-foreground">
                                    Yêu cầu đặc biệt
                                </Label>
                                <p className="font-medium whitespace-pre-wrap">
                                    {data.specialRequests}
                                </p>
                            </div>
                        </>
                    )}

                    <Divider />

                    {/* Tiền cọc đặt bàn (SePay VietQR) */}
                    <div className="rounded-xl border border-orange-200 dark:border-orange-900/50 bg-orange-50/50 dark:bg-orange-950/20 p-3.5 sm:p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                                <QrCode className="w-5 h-5 text-orange-600 dark:text-orange-400 shrink-0" />
                                <h3 className="font-bold text-sm sm:text-base text-zinc-900 dark:text-zinc-100">
                                    Tiền cọc giữ bàn (SePay)
                                </h3>
                            </div>
                            <span
                                className={`text-xs px-2.5 py-1 rounded-full font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                                    data.depositPaid
                                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                }`}
                            >
                                {data.depositPaid ? (
                                    <>
                                        <CheckCircle2 size={13} /> Đã nhận {depositAmount.toLocaleString('vi-VN')}đ
                                    </>
                                ) : (
                                    <>
                                        <Clock size={13} /> Chờ thanh toán cọc
                                    </>
                                )}
                            </span>
                        </div>

                        {data.depositPaid ? (
                            <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg p-3 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between">
                                <div>
                                    <p className="font-bold">Đã nhận đủ {depositAmount.toLocaleString('vi-VN')}đ tiền cọc</p>
                                    <p className="text-[11px] opacity-80 mt-0.5">Mã SePay: {paymentCode} · Đã gửi email xác nhận cho khách</p>
                                </div>
                                <span className="text-xl">✅</span>
                            </div>
                        ) : (
                            <div className="space-y-3 pt-1">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3">
                                    <div className="flex flex-col items-center justify-center p-2 bg-white rounded-lg border border-zinc-100 shadow-sm">
                                        <PaymentQrImage
                                            src={qrUrl}
                                            alt="VietQR Deposit"
                                            className="w-40 h-40 object-contain rounded-md"
                                            containerClassName="min-w-[160px] min-h-[160px]"
                                            configLoading={paymentConfigLoading}
                                            configError={paymentConfigError}
                                            onRetryConfig={reloadPaymentConfig}
                                        />
                                        <span className="text-[10px] text-zinc-500 mt-1 font-mono">Quét VietQR SePay</span>
                                    </div>

                                    <div className="space-y-1.5 text-xs">
                                        {paymentConfig ? (
                                            <>
                                                <div className="flex justify-between py-1 border-b border-zinc-100 dark:border-zinc-800">
                                                    <span className="text-muted-foreground">Ngân hàng:</span>
                                                    <strong className="text-zinc-900 dark:text-zinc-100">{displayBankName}</strong>
                                                </div>
                                                <div className="flex justify-between items-center py-1 border-b border-zinc-100 dark:border-zinc-800">
                                                    <span className="text-muted-foreground">Số TK:</span>
                                                    <div className="flex items-center gap-1">
                                                        <strong className="font-mono text-zinc-900 dark:text-zinc-100">{paymentConfig.accountNumber}</strong>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleCopy(paymentConfig.accountNumber, 'Đã chép số tài khoản!')}
                                                            className="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded text-muted-foreground hover:text-foreground"
                                                            title="Sao chép"
                                                        >
                                                            <Copy size={12} />
                                                        </button>
                                                    </div>
                                                </div>
                                                <div className="flex justify-between py-1 border-b border-zinc-100 dark:border-zinc-800">
                                                    <span className="text-muted-foreground">Chủ TK:</span>
                                                    <strong className="text-zinc-900 dark:text-zinc-100 uppercase">{paymentConfig.accountName}</strong>
                                                </div>
                                            </>
                                        ) : (
                                            <div className="py-2 px-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300">
                                                {paymentConfigLoading
                                                    ? 'Đang tải thông tin tài khoản ngân hàng...'
                                                    : paymentConfigError || 'Chưa cấu hình tài khoản ngân hàng.'}
                                            </div>
                                        )}
                                        <div className="flex justify-between py-1 border-b border-zinc-100 dark:border-zinc-800">
                                            <span className="text-muted-foreground">Tiền cọc:</span>
                                            <strong className="text-orange-600 dark:text-orange-400 font-bold">{depositAmount.toLocaleString('vi-VN')} đ</strong>
                                        </div>
                                        <div className="flex justify-between items-center py-1">
                                            <span className="text-muted-foreground">Nội dung CK:</span>
                                            <div className="flex items-center gap-1">
                                                <span className="font-mono font-bold text-orange-600 dark:text-orange-400 bg-orange-100 dark:bg-orange-950 px-1.5 py-0.5 rounded text-[11px]">
                                                    {paymentCode}
                                                </span>
                                                <button
                                                    onClick={() => handleCopy(paymentCode, 'Đã chép mã nội dung!')}
                                                    className="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded text-muted-foreground hover:text-foreground"
                                                    title="Sao chép"
                                                >
                                                    <Copy size={12} />
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {data.email && (
                                    <div className="flex justify-end pt-1">
                                        <Button
                                            type="button"
                                            size="sm"
                                            onClick={handleResendMail}
                                            disabled={sendingMail}
                                            className="bg-orange-600 hover:bg-orange-700 text-white text-xs h-8 px-3 rounded-lg flex items-center gap-1.5"
                                        >
                                            <Mail size={13} />
                                            {sendingMail ? 'Đang gửi email...' : 'Gửi lại email mã QR cho khách'}
                                        </Button>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    <Divider />

                    {/* Public Tracking Link (US25) */}
                    {data?._id && (
                        <>
                            <BookingShareCard booking={data} />
                            <Divider />
                        </>
                    )}

                    {/* Timestamps */}
                    <div className="grid grid-cols-2 gap-4 text-xs text-muted-foreground">
                        <div className="space-y-1">
                            <Label>Ngày tạo</Label>
                            <p>
                                {format(
                                    new Date(data.createdAt),
                                    'dd/MM/yyyy HH:mm'
                                )}
                            </p>
                        </div>
                        <div className="space-y-1">
                            <Label>Cập nhật lần cuối</Label>
                            <p>
                                {format(
                                    new Date(data.updatedAt),
                                    'dd/MM/yyyy HH:mm'
                                )}
                            </p>
                        </div>
                    </div>

                    <Divider />

                    {/* Actions */}
                    <div className="flex items-center justify-end gap-3 pt-2">
                        <GlareHover
                            background="transparent"
                            glareOpacity={0.25}
                            glareAngle={-30}
                            glareSize={250}
                            transitionDuration={600}
                            playOnce={false}
                        >
                            <Button
                                type="button"
                                onClick={close}
                                className="h-10 px-6 rounded-xl font-bold text-xs sm:text-sm bg-muted/80 hover:bg-muted text-foreground border border-border/80 hover:border-orange-500/60 hover:text-orange-500 shadow-sm hover:shadow-md transition-all flex items-center gap-2 cursor-pointer active:scale-95"
                            >
                                <IoClose size={18} className="text-muted-foreground group-hover:text-orange-500" />
                                <span>Đóng cửa sổ</span>
                            </Button>
                        </GlareHover>
                    </div>
                </CardContent>
            </Card>
        </div>
    </section>,
    document.body
    );
};

export default ViewBookingDetails;
