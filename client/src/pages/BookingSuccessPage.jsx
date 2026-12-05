import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
    Card,
    CardContent,
    CardHeader,
    CardTitle,
    CardDescription,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import Divider from '@/components/Divider';
import { CheckCircle2, CalendarCheck, History, Home } from 'lucide-react';

const BookingSuccessPage = () => {
    const [searchParams] = useSearchParams();
    const sessionId = searchParams.get('session_id');
    const rawBookingId = searchParams.get('booking_id')?.trim() || '';
    const rawBookingCode = searchParams.get('booking_code')?.trim() || '';
    const isValidParam = (v) => Boolean(v) && v !== 'undefined' && v !== 'null';
    const displayBookingCode = isValidParam(rawBookingCode)
        ? rawBookingCode.toUpperCase()
        : isValidParam(rawBookingId)
          ? rawBookingId.slice(-6).toUpperCase()
          : '';

    return (
        <section className="container mx-auto py-10 sm:py-14 px-4">
            <Card className="max-w-2xl mx-auto gap-0 p-0 border-2 border-emerald-500/40 bg-card rounded-3xl shadow-xl overflow-hidden">
                <div className="h-1.5 w-full bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600" />
                <CardHeader className="text-center px-6 pt-8 pb-4">
                    <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto mb-3 text-emerald-500">
                        <CheckCircle2 className="w-9 h-9" />
                    </div>
                    <CardTitle className="text-2xl sm:text-3xl text-emerald-600 dark:text-emerald-400 font-bold">
                        Đặt bàn thành công!
                    </CardTitle>
                    <CardDescription className="text-sm sm:text-base mt-2 max-w-lg mx-auto leading-relaxed">
                        {sessionId
                            ? 'Cảm ơn Quý khách đã hoàn tất thanh toán tiền cọc. Bàn của Quý khách đã được xác nhận giữ chỗ.'
                            : 'Cảm ơn Quý khách đã gửi yêu cầu đặt bàn tại nhà hàng RestoHub.'}
                    </CardDescription>
                </CardHeader>

                <CardContent className="px-6 pb-8 pt-2 space-y-5">
                    {displayBookingCode && (
                        <div className="rounded-2xl border border-border/70 bg-background/60 p-4 text-center">
                            <span className="text-xs uppercase font-bold tracking-wider text-muted-foreground">
                                Mã đặt bàn
                            </span>
                            <p className="text-xl font-mono font-black text-orange-600 dark:text-orange-400 mt-1">
                                #{displayBookingCode}
                            </p>
                        </div>
                    )}

                    <div className="bg-emerald-500/10 border border-emerald-500/25 p-4 sm:p-5 rounded-2xl space-y-2 text-center">
                        <p className="text-foreground text-xs sm:text-sm leading-relaxed">
                            Nhà hàng đã gửi email xác nhận chi tiết đến hộp thư
                            của Quý khách. Vui lòng kiểm tra thêm mục Hộp thư
                            quảng cáo / Spam nếu chưa thấy email.
                        </p>
                    </div>

                    <div className="space-y-2.5 text-xs sm:text-sm text-foreground/90">
                        <p className="flex items-start gap-2.5">
                            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                            <span>
                                {sessionId
                                    ? 'Tiền cọc 500.000đ đã được ghi nhận và sẽ khấu trừ 100% vào hóa đơn khi dùng bữa.'
                                    : 'Yêu cầu đặt bàn của Quý khách đang được xử lý xác nhận.'}
                            </span>
                        </p>
                        <p className="flex items-start gap-2.5">
                            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                            <span>
                                Bàn được giữ tối đa 15 phút so với khung giờ hẹn.
                                Quý khách vui lòng đến đúng giờ để được phục vụ
                                chu đáo nhất.
                            </span>
                        </p>
                    </div>

                    <Divider />

                    <div className="flex flex-col sm:flex-row gap-3 justify-center pt-1">
                        <Link to="/dashboard/profile?tab=bookings">
                            <Button
                                variant="outline"
                                className="w-full sm:w-auto h-11 px-5 rounded-xl font-semibold cursor-pointer"
                            >
                                <History className="w-4 h-4" />
                                <span>Xem lịch sử đặt bàn</span>
                            </Button>
                        </Link>
                        <Link to="/booking">
                            <Button
                                variant="outline"
                                className="w-full sm:w-auto h-11 px-5 rounded-xl font-semibold cursor-pointer"
                            >
                                <CalendarCheck className="w-4 h-4" />
                                <span>Đặt bàn khác</span>
                            </Button>
                        </Link>
                        <Link to="/">
                            <Button className="w-full sm:w-auto h-11 px-5 bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 text-white font-bold rounded-xl cursor-pointer">
                                <Home className="w-4 h-4" />
                                <span>Về trang chủ</span>
                            </Button>
                        </Link>
                    </div>
                </CardContent>
            </Card>
        </section>
    );
};

export default BookingSuccessPage;
