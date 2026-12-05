import React, { useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { FaTimesCircle, FaShoppingBag, FaHome } from 'react-icons/fa';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';

const Cancel = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const [isBooking, setIsBooking] = React.useState(false);

    useEffect(() => {
        const params = new URLSearchParams(location.search);
        const bookingId = params.get('booking_id');

        setIsBooking(!!bookingId);

        toast.error('Thanh toán đã bị hủy', {
            duration: 4000,
            style: {
                background: '#F44336',
                color: '#fff',
            },
        });
    }, [location]);

    const containerVariants = {
        hidden: { opacity: 0 },
        visible: {
            opacity: 1,
            transition: {
                staggerChildren: 0.1,
            },
        },
    };

    const itemVariants = {
        hidden: { y: 20, opacity: 0 },
        visible: {
            y: 0,
            opacity: 1,
            transition: {
                duration: 0.5,
            },
        },
    };

    return (
        <div className="min-h-screen sm:py-12 py-8 px-4 sm:px-6 lg:px-8">
            <motion.div
                className="max-w-3xl mx-auto rounded-xl shadow-lg overflow-hidden"
                variants={containerVariants}
                initial="hidden"
                animate="visible"
            >
                {/* Header */}
                <div className="bg-gradient-to-r from-rose-600 to-red-600 py-7 px-6 text-center">
                    <motion.div
                        className="inline-flex items-center justify-center sm:w-20 sm:h-20 w-16 h-16 bg-white rounded-full mb-4 shadow-md"
                        variants={itemVariants}
                    >
                        <FaTimesCircle className="text-rose-600 sm:text-5xl text-4xl" />
                    </motion.div>
                    <motion.h1
                        className="text-xl sm:text-3xl font-bold text-white mb-2"
                        variants={itemVariants}
                    >
                        {isBooking ? 'Đặt Bàn Đã Bị Hủy' : 'Đơn Hàng Đã Bị Hủy'}
                    </motion.h1>
                    <motion.p
                        className="text-rose-50 sm:text-lg text-base"
                        variants={itemVariants}
                    >
                        {isBooking
                            ? 'Rất tiếc, đặt bàn của bạn đã bị hủy'
                            : 'Rất tiếc, đơn hàng của bạn đã bị hủy'}
                    </motion.p>
                </div>

                {/* Content */}
                <motion.div
                    className="p-6 md:p-8 space-y-6 bg-card border-x border-b border-border/80 rounded-b-xl text-foreground"
                    variants={itemVariants}
                >
                    <div className="bg-rose-500/10 rounded-e-xl border-l-4 border-rose-500 p-4">
                        <p className="text-foreground sm:text-base text-xs">
                            {isBooking
                                ? 'Đặt bàn của bạn đã bị hủy. Nếu đây là sự nhầm lẫn, vui lòng thử lại hoặc liên hệ với bộ phận hỗ trợ của chúng tôi.'
                                : 'Đơn hàng của bạn đã bị hủy. Nếu đây là sự nhầm lẫn, vui lòng thử lại hoặc liên hệ với bộ phận hỗ trợ của chúng tôi.'}
                        </p>
                    </div>

                    <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-4">
                        <motion.button
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            className="flex flex-col items-center justify-center p-4 bg-muted/70 rounded-xl border border-border/80 hover:bg-muted transition-colors cursor-pointer"
                            onClick={() =>
                                navigate(
                                    isBooking
                                        ? '/booking'
                                        : '/cart'
                                )
                            }
                        >
                            <FaShoppingBag className="text-foreground/80 text-2xl mb-2" />
                            <span className="text-sm font-semibold text-foreground">
                                {isBooking
                                    ? 'Thử đặt lại'
                                    : 'Quay lại giỏ hàng'}
                            </span>
                        </motion.button>

                        <motion.button
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            className="flex flex-col items-center justify-center p-4 bg-orange-500/10 rounded-xl border border-orange-500/25 hover:bg-orange-500/15 transition-colors cursor-pointer"
                            onClick={() => navigate('/')}
                        >
                            <FaHome className="text-orange-600 dark:text-orange-400 text-2xl mb-2" />
                            <span className="text-sm font-semibold text-foreground">
                                Về trang chủ
                            </span>
                        </motion.button>
                    </div>

                    <div className="pt-6 border-t border-border/70 mt-8">
                        <h3 className="sm:text-lg text-sm font-bold mb-2">
                            Cần hỗ trợ?
                        </h3>
                        <div className="space-y-1.5 sm:text-sm text-xs text-muted-foreground">
                            <p>
                                Nếu bạn cần hỗ trợ hoặc có bất kỳ câu hỏi nào,
                                vui lòng liên hệ với bộ phận chăm sóc khách hàng
                                của chúng tôi.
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

export default Cancel;
