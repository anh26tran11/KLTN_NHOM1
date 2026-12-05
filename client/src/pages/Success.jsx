import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useGlobalContext } from '../provider/GlobalProvider';
import {
    FaCheckCircle,
    FaShoppingBag,
    FaHome,
    FaListAlt,
} from 'react-icons/fa';
import toast from 'react-hot-toast';
import { motion } from 'framer-motion';

const SuccessPage = () => {
    const { reloadAfterPayment } = useGlobalContext();
    const navigate = useNavigate();
    const location = useLocation();
    const [isLoaded, setIsLoaded] = useState(false);
    const [isBooking, setIsBooking] = useState(false);

    useEffect(() => {
        const params = new URLSearchParams(location.search);
        const sessionId = params.get('session_id');
        const bookingId = params.get('booking_id');

        if (sessionId && !isLoaded) {
            reloadAfterPayment();
            setIsLoaded(true);
            setIsBooking(!!bookingId);

            const message = bookingId
                ? 'Thanh toán thành công! Đặt bàn và món ăn của bạn đã được xác nhận.'
                : 'Thanh toán thành công! Đơn hàng của bạn đã được cập nhật.';

            toast.success(message, {
                duration: 4000,
                style: {
                    background: '#4CAF50',
                    color: '#fff',
                },
            });
        } else if (!sessionId) {
            navigate('/');
        }
    }, [reloadAfterPayment, navigate, location, isLoaded]);

    const containerVariants = {
        hidden: { opacity: 0 },
        visible: {
            opacity: 1,
            transition: {
                when: 'beforeChildren',
                staggerChildren: 0.1,
            },
        },
    };

    const itemVariants = {
        hidden: { y: 20, opacity: 0 },
        visible: {
            y: 0,
            opacity: 1,
            transition: { duration: 0.5 },
        },
    };

    return (
        <div className="min-h-svh sm:py-12 py-8 px-4 sm:px-6 lg:px-8">
            <motion.div
                className="max-w-3xl mx-auto rounded-xl shadow-lg overflow-hidden"
                variants={containerVariants}
                initial="hidden"
                animate="visible"
            >
                {/* Header */}
                <div className="bg-gradient-to-r from-emerald-600 to-green-600 py-7 px-6 text-center">
                    <motion.div
                        className="inline-flex items-center justify-center sm:w-20 sm:h-20 w-16 h-16 bg-white rounded-full mb-4 shadow-md"
                        variants={itemVariants}
                    >
                        <FaCheckCircle className="text-emerald-600 sm:text-5xl text-4xl" />
                    </motion.div>
                    <motion.h1
                        className="text-xl sm:text-3xl font-bold text-white mb-2"
                        variants={itemVariants}
                    >
                        {isBooking
                            ? 'Đặt Bàn Thành Công!'
                            : 'Đặt Hàng Thành Công!'}
                    </motion.h1>
                    <motion.p
                        className="text-emerald-50 sm:text-lg text-base"
                        variants={itemVariants}
                    >
                        {isBooking
                            ? 'Cảm ơn quý khách đã đặt bàn tại nhà hàng'
                            : 'Cảm ơn quý khách đã đặt món tại nhà hàng'}
                    </motion.p>
                </div>

                {/* Order Info */}
                <motion.div
                    className="p-6 md:p-8 space-y-6 bg-card border-x border-b border-border/80 rounded-b-xl text-foreground"
                    variants={itemVariants}
                >
                    <div className="bg-emerald-500/10 rounded-e-xl border-l-4 border-emerald-500 p-4">
                        <p className="text-foreground sm:text-base text-xs">
                            {isBooking
                                ? 'Đặt bàn và món ăn của bạn đã được xác nhận. Vui lòng đến đúng giờ đã đặt.'
                                : 'Đơn hàng của bạn đã được xác nhận và đang được xử lý.'}
                        </p>
                    </div>

                    <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-4">
                        <motion.button
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            className="flex flex-col items-center justify-center p-4 bg-blue-500/10 rounded-xl border border-blue-500/25 hover:bg-blue-500/15 transition-colors cursor-pointer"
                            onClick={() => navigate('/dashboard/my-orders')}
                        >
                            <FaListAlt className="text-blue-600 dark:text-blue-400 text-2xl mb-2" />
                            <span className="text-sm font-semibold text-foreground">
                                {isBooking ? 'Xem đặt bàn' : 'Xem đơn hàng'}
                            </span>
                        </motion.button>

                        <motion.button
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            className="flex flex-col items-center justify-center p-4 bg-orange-500/10 rounded-xl border border-orange-500/25 hover:bg-orange-500/15 transition-colors cursor-pointer"
                            onClick={() => navigate('/')}
                        >
                            <FaShoppingBag className="text-orange-600 dark:text-orange-400 text-2xl mb-2" />
                            <span className="text-sm font-semibold text-foreground">
                                {isBooking
                                    ? 'Đặt bàn khác'
                                    : 'Tiếp tục mua sắm'}
                            </span>
                        </motion.button>
                    </div>

                    <div className="pt-6 border-t border-border/70 mt-8">
                        <h3 className="sm:text-lg text-sm font-bold mb-2">
                            Cần hỗ trợ?
                        </h3>
                        <div className="space-y-1.5 sm:text-sm text-xs text-muted-foreground">
                            <p>
                                Nếu bạn có bất kỳ câu hỏi nào, vui lòng liên hệ
                                với bộ phận chăm sóc khách hàng của chúng tôi.
                            </p>
                            <p>Email: contact@restohub.vn</p>
                            <p>Hotline: +84 123 456 789</p>
                        </div>
                    </div>
                </motion.div>
            </motion.div>
        </div>
    );
};

export default SuccessPage;
