import React from 'react';
import { BarChart3, Receipt, CalendarCheck, Users } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card } from '@/components/ui/card';
import OrdersTab from '../components/OrdersTab';
import BookingsTab from '../components/BookingsTab';
import CustomersTab from '../components/CustomersTab';

const ReportPage = () => {
    return (
        <section className="w-full flex flex-col gap-3.5 sm:gap-4 z-10 pb-4 min-w-0">
            {/* Header Card */}
            <Card className="p-4 sm:p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-border/80 rounded-xl bg-card shadow-xs w-full min-w-0">
                <div className="flex items-center gap-3.5 min-w-0">
                    <div className="p-3 bg-primary/10 rounded-xl text-primary flex items-center justify-center shrink-0">
                        <BarChart3 className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                            Báo cáo & Thống kê
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                            Theo dõi toàn diện doanh thu đơn hàng, hiệu suất đặt
                            bàn và tăng trưởng khách hàng của nhà hàng
                        </p>
                    </div>
                </div>
            </Card>

            <Tabs defaultValue="orders" className="space-y-4 min-w-0">
                <div className="p-3.5 sm:p-4 bg-card rounded-xl border border-border/80 shadow-xs flex items-center">
                    <TabsList className="w-full sm:w-fit grid grid-cols-3 sm:inline-flex">
                        <TabsTrigger
                            value="orders"
                            className="gap-2 font-semibold cursor-pointer text-xs sm:text-sm"
                        >
                            <Receipt className="w-4 h-4 shrink-0" />
                            <span>Đơn hàng & Doanh thu</span>
                        </TabsTrigger>
                        <TabsTrigger
                            value="bookings"
                            className="gap-2 font-semibold cursor-pointer text-xs sm:text-sm"
                        >
                            <CalendarCheck className="w-4 h-4 shrink-0" />
                            <span>Lịch đặt bàn</span>
                        </TabsTrigger>
                        <TabsTrigger
                            value="customers"
                            className="gap-2 font-semibold cursor-pointer text-xs sm:text-sm"
                        >
                            <Users className="w-4 h-4 shrink-0" />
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
