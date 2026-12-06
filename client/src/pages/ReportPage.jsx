import React from 'react';
import { BarChart3, Receipt, CalendarCheck, Users } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card } from '@/components/ui/card';
import OrdersTab from '../components/OrdersTab';
import BookingsTab from '../components/BookingsTab';
import CustomersTab from '../components/CustomersTab';

const ReportPage = () => {
    return (
        <section className="w-full flex flex-col gap-3 sm:gap-4 z-10 pb-4 min-w-0">
            {/* Header Card */}
            <Card className="p-3.5 sm:p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-4 border-border/80 rounded-2xl sm:rounded-xl bg-card shadow-xs w-full min-w-0">
                <div className="flex items-start sm:items-center gap-3 sm:gap-3.5 min-w-0">
                    <div className="p-2.5 sm:p-3 bg-primary/10 rounded-xl text-primary flex items-center justify-center shrink-0">
                        <BarChart3 className="w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-[17px] sm:text-2xl font-extrabold sm:font-bold tracking-tight text-foreground leading-tight">
                            Báo cáo & Thống kê
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 leading-snug">
                            <span className="sm:hidden">
                                Theo dõi doanh thu đơn hàng, hiệu suất đặt bàn
                                và tăng trưởng khách hàng.
                            </span>
                            <span className="hidden sm:inline">
                                Theo dõi toàn diện doanh thu đơn hàng, hiệu suất
                                đặt bàn và tăng trưởng khách hàng của nhà hàng
                            </span>
                        </p>
                    </div>
                </div>
            </Card>

            <Tabs defaultValue="orders" className="space-y-3 sm:space-y-4 min-w-0">
                <div className="sm:p-4 sm:bg-card sm:rounded-xl sm:border sm:border-border/80 sm:shadow-xs flex items-center overflow-hidden">
                    <TabsList className="w-full sm:w-fit grid grid-cols-3 sm:inline-flex h-auto min-h-0 gap-1 p-1 rounded-xl bg-primary/10 border border-primary/15 sm:bg-muted sm:border-border/60">
                        <TabsTrigger
                            value="orders"
                            className="gap-1.5 sm:gap-2 px-1.5 sm:px-3.5 py-2 sm:py-1.5 font-semibold cursor-pointer text-xs sm:text-sm whitespace-nowrap justify-center rounded-lg"
                        >
                            <Receipt className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                            <span className="sm:hidden">Đơn hàng</span>
                            <span className="hidden sm:inline">Đơn hàng & Doanh thu</span>
                        </TabsTrigger>
                        <TabsTrigger
                            value="bookings"
                            className="gap-1.5 sm:gap-2 px-1.5 sm:px-3.5 py-2 sm:py-1.5 font-semibold cursor-pointer text-xs sm:text-sm whitespace-nowrap justify-center rounded-lg"
                        >
                            <CalendarCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                            <span className="sm:hidden">Đặt bàn</span>
                            <span className="hidden sm:inline">Lịch đặt bàn</span>
                        </TabsTrigger>
                        <TabsTrigger
                            value="customers"
                            className="gap-1.5 sm:gap-2 px-1.5 sm:px-3.5 py-2 sm:py-1.5 font-semibold cursor-pointer text-xs sm:text-sm whitespace-nowrap justify-center rounded-lg"
                        >
                            <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                            <span>Khách hàng</span>
                        </TabsTrigger>
                    </TabsList>
                </div>

                <TabsContent value="orders" className="mt-0">
                    <OrdersTab />
                </TabsContent>

                <TabsContent value="bookings" className="mt-0">
                    <BookingsTab />
                </TabsContent>

                <TabsContent value="customers" className="mt-0">
                    <CustomersTab />
                </TabsContent>
            </Tabs>
        </section>
    );
};

export default ReportPage;
