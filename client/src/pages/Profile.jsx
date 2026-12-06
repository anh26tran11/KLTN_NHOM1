import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
    CardFooter,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import { useDispatch, useSelector } from 'react-redux';
import defaultAvatar from '../assets/defaultAvatar.png';
import Axios from '@/utils/Axios';
import SummaryApi from '@/common/SummaryApi';
import fetchUserDetails from '@/utils/fetchUserDetails';
import { setUserDetails, updatedAvatar } from '@/store/userSlice';
import AxiosToastError from '@/utils/AxiosToastError';
import Loading from '@/components/Loading';
import { Eye, EyeOff, Calendar, Clock, Users, MapPin, CreditCard, ShieldCheck, AlertCircle, XCircle, CheckCircle2, RotateCcw, QrCode, Loader2 } from 'lucide-react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import GlareHover from '@/components/GlareHover';
import ViewImage from '@/components/ViewImage';
import ConfirmBox from '@/components/ConfirmBox';
import { getSocket } from '@/utils/socket';
import { isRestaurantStaff } from '@/utils/routePermissions';
import BookingShareCard from '@/components/BookingShareCard';

const Profile = () => {
    const user = useSelector((state) => state?.user);
    const isStaff = isRestaurantStaff(user?.role);
    const showBookingHistory = Boolean(user?._id) && !isStaff;
    const [searchParams, setSearchParams] = useSearchParams();
    const initialTabParam = searchParams.get('tab');
    const initialTab =
        initialTabParam === 'password' ||
        (initialTabParam === 'bookings' && showBookingHistory)
            ? initialTabParam
            : 'account';
    const [activeProfileTab, setActiveProfileTab] = useState(initialTab);
    const [userData, setUserData] = useState({
        name: user?.name || '',
        email: user?.email || '',
        mobile: user?.mobile || '',
    });

    const [passwordData, setPasswordData] = useState({
        currentPassword: '',
        newPassword: '',
        confirmPassword: '',
    });

    const [loading, setLoading] = useState(false);
    const [selectedAvatar, setSelectedAvatar] = useState(null);
    const [avatarPreview, setAvatarPreview] = useState(null);
    const [imageURL, setImageURL] = useState('');

    const navigate = useNavigate();
    const [showPassword, setShowPassword] = useState(false);
    const [failedAttempts, setFailedAttempts] = useState(0);
    const [showForgotPassword, setShowForgotPassword] = useState(false);

    const [isModified, setIsModified] = useState(false);
    const [mobileError, setMobileError] = useState('');
    const dispatch = useDispatch();

    // Personal Bookings State (PB03)
    const [myBookings, setMyBookings] = useState([]);
    const [loadingBookings, setLoadingBookings] = useState(false);
    const [payingBookingId, setPayingBookingId] = useState('');
    const [bookingToCancel, setBookingToCancel] = useState(null);

    useEffect(() => {
        const tabParam = searchParams.get('tab');
        if (tabParam === 'password') {
            setActiveProfileTab('password');
        } else if (tabParam === 'bookings' && showBookingHistory) {
            setActiveProfileTab('bookings');
        } else if (tabParam === 'bookings' && isStaff) {
            setActiveProfileTab('account');
            setSearchParams((prev) => {
                const updated = new URLSearchParams(prev);
                updated.delete('tab');
                return updated;
            }, { replace: true });
        } else if (tabParam === 'account' || !tabParam) {
            setActiveProfileTab('account');
        }
    }, [searchParams, showBookingHistory, isStaff, setSearchParams]);

    const handleProfileTabChange = (nextTab) => {
        if (nextTab === 'bookings' && !showBookingHistory) return;
        setActiveProfileTab(nextTab);
        setSearchParams((prev) => {
            const updated = new URLSearchParams(prev);
            if (nextTab === 'account') {
                updated.delete('tab');
            } else {
                updated.set('tab', nextTab);
            }
            return updated;
        }, { replace: true });
    };

    const fetchMyBookings = async () => {
        try {
            setLoadingBookings(true);
            const res = await Axios({
                ...SummaryApi.get_my_bookings
            });
            if (res.data.success) {
                setMyBookings(res.data.data || []);
            }
        } catch (error) {
            console.error('Error fetching my bookings:', error);
        } finally {
            setLoadingBookings(false);
        }
    };

    useEffect(() => {
        if (!showBookingHistory) return;

        fetchMyBookings();

        const socket = getSocket();
        if (!socket.connected) socket.connect();

        const handleBookingSync = () => {
            fetchMyBookings();
        };

        socket.on('booking:updated', handleBookingSync);
        socket.on('booking:deposit_paid', handleBookingSync);

        return () => {
            socket.off('booking:updated', handleBookingSync);
            socket.off('booking:deposit_paid', handleBookingSync);
        };
    }, [showBookingHistory]);

    const handlePayBookingDeposit = async (bookingId) => {
        try {
            setPayingBookingId(bookingId);
            const res = await Axios({
                ...SummaryApi.create_booking_payment_session,
                data: { bookingId }
            });
            const targetUrl = res.data?.url || res.data?.checkoutUrl || res.data?.data?.url;
            if (targetUrl) {
                navigate(targetUrl);
            } else {
                toast.error('Không thể khởi tạo phiên thanh toán cọc');
            }
        } catch (error) {
            AxiosToastError(error);
            fetchMyBookings();
        } finally {
            setPayingBookingId('');
        }
    };

    const handleConfirmCancelBooking = async () => {
        if (!bookingToCancel?._id) return;
        try {
            const res = await Axios({
                ...SummaryApi.cancel_booking,
                data: { _id: bookingToCancel._id }
            });
            if (res.data.success) {
                toast.success(res.data.message || 'Đã hủy đặt bàn');
                setBookingToCancel(null);
                fetchMyBookings();
            }
        } catch (error) {
            AxiosToastError(error);
        }
    };

    const getRoleInfo = (role) => {
        switch (role) {
            case 'MANAGER':
                return { label: 'Quản lý (Manager)', badgeClass: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30' };
            case 'CHEF':
                return { label: 'Đầu bếp (Chef)', badgeClass: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30' };
            case 'CASHIER':
                return { label: 'Thu ngân (Cashier)', badgeClass: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30' };
            case 'WAITER':
                return { label: 'Nhân viên phục vụ (Waiter)', badgeClass: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/30' };
            case 'USER':
            default:
                return { label: 'Khách hàng (Customer)', badgeClass: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30' };
        }
    };

    const getBookingStatusBadge = (status) => {
        switch (status) {
            case 'confirmed':
                return (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                        <CheckCircle2 size={12} /> Đã xác nhận
                    </span>
                );
            case 'cancelled':
                return (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                        <XCircle size={12} /> Đã hủy
                    </span>
                );
            case 'completed':
                return (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                        <CheckCircle2 size={12} /> Hoàn tất
                    </span>
                );
            case 'pending':
            default:
                return (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                        <Clock size={12} /> Chờ xác nhận
                    </span>
                );
        }
    };

    const validateMobile = (mobile) => {
        // Vietnamese phone number validation: 10 digits starting with 0
        const mobileRegex = /^0[1-9][0-9]{8}$/;
        if (!mobile) {
            setMobileError('Vui lòng nhập số điện thoại');
            return false;
        }
        if (!mobileRegex.test(mobile)) {
            setMobileError('Số điện thoại không hợp lệ');
            return false;
        }
        setMobileError('');
        return true;
    };

    useEffect(() => {
        setUserData({
            name: user.name || '',
            email: user.email || '',
            mobile: user.mobile || '',
        });
        setIsModified(false);
    }, [user]);

    // Check if name or mobile has been modified
    useEffect(() => {
        const isNameModified = (userData.name || '') !== (user.name || '');
        const isMobileModified = (userData.mobile || '') !== (user.mobile || '');
        setIsModified(isNameModified || isMobileModified);
    }, [userData, user.name, user.mobile]);

    const handleOnChange = (e) => {
        const { name, value } = e.target;

        setUserData((prev) => {
            return {
                ...prev,
                [name]: value,
            };
        });

        setPasswordData((prev) => {
            return {
                ...prev,
                [name]: value,
            };
        });
    };

    const handleAvatarSelect = (e) => {
        const file = e.target.files[0];

        if (!file) {
            return;
        }

        // Validate file type
        const validTypes = [
            'image/jpeg',
            'image/jpg',
            'image/png',
            'image/webp',
        ];
        if (!validTypes.includes(file.type)) {
            toast.error('Chỉ chấp nhận file ảnh (JPG, PNG, WEBP)');
            return;
        }

        // Validate file size (max 5MB)
        const maxSize = 5 * 1024 * 1024; // 5MB
        if (file.size > maxSize) {
            toast.error('Kích thước ảnh không được vượt quá 5MB');
            return;
        }

        // Create preview
        const reader = new FileReader();
        reader.onload = (e) => {
            setAvatarPreview(e.target.result);
        };
        reader.readAsDataURL(file);

        setSelectedAvatar(file);
    };

    const handleUploadAvatar = async () => {
        if (!selectedAvatar) {
            return;
        }

        const formData = new FormData();
        formData.append('avatar', selectedAvatar);

        try {
            setLoading(true);
            const response = await Axios({
                ...SummaryApi.upload_avatar,
                data: formData,
                headers: {
                    'Content-Type': undefined, // Remove to let browser set multipart/form-data with boundary
                },
            });

            const { data: responseData } = response;

            if (responseData.success) {
                toast.success(
                    responseData.message || 'Cập nhật avatar thành công'
                );
                dispatch(updatedAvatar(responseData.data.avatar));
                // Reset states
                setSelectedAvatar(null);
                setAvatarPreview(null);
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setLoading(false);
        }
    };

    const handleCancelAvatarChange = () => {
        setSelectedAvatar(null);
        setAvatarPreview(null);
        // Reset input
        const input = document.getElementById('uploadProfile');
        if (input) {
            input.value = '';
        }
    };

    const handleUpdateProfile = async (e) => {
        e.preventDefault();

        // Validate mobile number before submission
        if (!validateMobile(userData.mobile)) {
            return;
        }

        try {
            setLoading(true);

            const response = await Axios({
                ...SummaryApi.update_user,
                data: {
                    name: userData.name,
                    mobile: userData.mobile,
                },
            });

            const { data: responseData } = response;

            if (responseData.success) {
                toast.success(responseData.message);
                const userData = await fetchUserDetails();
                dispatch(setUserDetails(userData.data));
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setLoading(false);
        }
    };

    const handleSubmitChangePassword = async (e) => {
        e.preventDefault();

        if (!passwordData.currentPassword) {
            toast.error('Vui lòng nhập mật khẩu hiện tại');
            return;
        }

        try {
            setLoading(true);
            // First verify the current password
            const response = await Axios({
                ...SummaryApi.verify_password,
                data: {
                    password: passwordData.currentPassword,
                },
            });

            if (response.data.success) {
                // Show success toast
                toast.success(
                    response.data.message || 'Xác thực mật khẩu thành công'
                );

                // If password is correct, navigate to reset password page
                navigate('/reset-password', {
                    state: {
                        email: response.data.email,
                        userId: response.data.userId,
                        currentPassword: passwordData.currentPassword,
                        fromProfile: true,
                        fromForgotPassword: false,
                    },
                    replace: true,
                });
            }
        } catch (error) {
            const newFailedAttempts = failedAttempts + 1;
            setFailedAttempts(newFailedAttempts);

            if (newFailedAttempts >= 3) {
                setShowForgotPassword(true);
                toast.error(
                    'Bạn đã nhập sai mật khẩu quá 3 lần. Vui lòng thử lại sau hoặc sử dụng chức năng quên mật khẩu.'
                );
            } else {
                AxiosToastError(error);
            }
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="w-full flex flex-col gap-3.5 sm:gap-4 pb-4 min-w-0 z-10">
            {/* Header Card đồng bộ chuẩn CategoryPage */}
            <Card className="p-4 sm:p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-border/80 rounded-xl bg-card shadow-xs w-full min-w-0">
                <div className="flex items-center gap-3.5 min-w-0">
                    <div className="p-3 bg-primary/10 rounded-xl text-primary flex items-center justify-center shrink-0">
                        <ShieldCheck className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                            Tài khoản cá nhân
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                            {isStaff
                                ? 'Cập nhật hồ sơ và quản lý bảo mật mật khẩu'
                                : 'Cập nhật hồ sơ, xem lịch sử đặt bàn và quản lý bảo mật mật khẩu'}
                        </p>
                    </div>
                </div>

                <div className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 self-start sm:self-auto shrink-0 ${getRoleInfo(user.role).badgeClass}`}>
                    <ShieldCheck size={14} />
                    <span>Vai trò: {getRoleInfo(user.role).label}</span>
                </div>
            </Card>

            <Tabs value={activeProfileTab} onValueChange={handleProfileTabChange} className="space-y-4">
                <div className="p-2.5 sm:p-4 bg-card rounded-xl border border-border/80 shadow-xs flex items-center">
                    <TabsList
                        className={`w-full sm:w-fit grid ${
                            showBookingHistory ? 'grid-cols-3' : 'grid-cols-2'
                        } sm:inline-flex`}
                    >
                        <TabsTrigger value="account" className="px-1.5 sm:px-3 text-[11px] sm:text-sm">
                            Hồ sơ tài khoản
                        </TabsTrigger>
                        {showBookingHistory && (
                            <TabsTrigger value="bookings" className="px-1.5 sm:px-3 text-[11px] sm:text-sm">
                                Lịch sử đặt bàn
                            </TabsTrigger>
                        )}
                        <TabsTrigger value="password" className="px-1.5 sm:px-3 text-[11px] sm:text-sm">
                            Đổi mật khẩu
                        </TabsTrigger>
                    </TabsList>
                </div>
                <TabsContent value="account" className="mt-0">
                    <Card className="space-y-4 py-6 rounded-xl border-border/80 shadow-xs">
                        <form onSubmit={handleUpdateProfile}>
                            <CardHeader className="pb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div>
                                    <CardTitle className="text-base sm:text-lg text-foreground font-bold">
                                        Thông tin tài khoản
                                    </CardTitle>
                                    <CardDescription className="text-xs sm:text-sm">
                                        Quản lý thông tin liên hệ và ảnh đại diện của bạn
                                    </CardDescription>
                                </div>
                            </CardHeader>
                            <CardContent className="space-y-6">
                                <div className="space-y-4">
                                    <Label>Avatar Hiện Tại</Label>
                                    <div className="grid justify-items-center justify-start gap-2.5">
                                        <div className="flex items-center space-x-4 relative">
                                            <div
                                                className="cursor-pointer"
                                                onClick={() =>
                                                    setImageURL(
                                                        avatarPreview ||
                                                            user?.avatar ||
                                                            defaultAvatar
                                                    )
                                                }
                                            >
                                                <Avatar className="h-20 w-20 hover:opacity-80 transition-opacity">
                                                    <AvatarImage
                                                        src={
                                                            avatarPreview ||
                                                            user?.avatar ||
                                                            defaultAvatar
                                                        }
                                                        alt={
                                                            user?.name || 'User'
                                                        }
                                                        className="object-cover"
                                                    />
                                                    <AvatarFallback>
                                                        {(user?.name || 'U')
                                                            .split(' ')
                                                            .map((n) => n[0])
                                                            .join('')}
                                                    </AvatarFallback>
                                                </Avatar>
                                            </div>
                                            {avatarPreview && (
                                                <div className="absolute top-0 right-0 w-6 h-6 bg-green-500 rounded-full flex items-center justify-center">
                                                    <span className="text-white text-xs">
                                                        *
                                                    </span>
                                                </div>
                                            )}
                                        </div>
                                        <div>
                                            <Label
                                                htmlFor="uploadProfile"
                                                className="text-sm border border-primary rounded-lg px-2 py-1 cursor-pointer hover:opacity-80"
                                            >
                                                {loading
                                                    ? 'Đang tải lên...'
                                                    : selectedAvatar
                                                    ? 'Đổi ảnh'
                                                    : 'Chọn ảnh'}
                                            </Label>
                                            <Input
                                                onChange={handleAvatarSelect}
                                                type="file"
                                                accept="image/*"
                                                id="uploadProfile"
                                                className="hidden"
                                                disabled={loading}
                                            />
                                        </div>
                                        {selectedAvatar && (
                                            <div className="flex gap-2 mt-2">
                                                <Button
                                                    onClick={handleUploadAvatar}
                                                    disabled={loading}
                                                    size="sm"
                                                    className="bg-green-600 hover:bg-green-700"
                                                >
                                                    {loading ? (
                                                        <Loading />
                                                    ) : (
                                                        'Xác nhận thay đổi'
                                                    )}
                                                </Button>
                                                <Button
                                                    onClick={
                                                        handleCancelAvatarChange
                                                    }
                                                    disabled={loading}
                                                    variant="outline"
                                                    size="sm"
                                                >
                                                    Hủy
                                                </Button>
                                            </div>
                                        )}
                                    </div>
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="full-name">Họ và Tên</Label>
                                    <Input
                                        type="text"
                                        placeholder="Nhập họ và tên"
                                        value={userData.name}
                                        name="name"
                                        onChange={handleOnChange}
                                        required
                                        spellCheck={false}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="email">Email</Label>
                                    <Input
                                        type="email"
                                        value={userData.email}
                                        name="email"
                                        onChange={handleOnChange}
                                        required
                                        disabled
                                        spellCheck={false}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="phone">Số Điện Thoại</Label>
                                    <Input
                                        type="tel"
                                        placeholder="Nhập số điện thoại"
                                        value={userData.mobile}
                                        name="mobile"
                                        onChange={(e) => {
                                            handleOnChange(e);
                                            // Clear error when user starts typing
                                            if (mobileError) {
                                                validateMobile(e.target.value);
                                            }
                                        }}
                                        onBlur={(e) =>
                                            validateMobile(e.target.value)
                                        }
                                        required
                                        spellCheck={false}
                                        className={cn(
                                            mobileError
                                                ? 'border-red-500 focus-visible:ring-red-500'
                                                : ''
                                        )}
                                    />
                                    {mobileError && (
                                        <p className="text-sm text-red-500 mt-1">
                                            {mobileError}
                                        </p>
                                    )}
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="role">Vai Trò Hệ Thống (Role)</Label>
                                    <div className="flex items-center gap-2">
                                        <Input
                                            type="text"
                                            value={getRoleInfo(user.role).label}
                                            disabled
                                            className="font-medium bg-muted/40 cursor-not-allowed"
                                        />
                                        <span className={`px-3 py-2 rounded-lg border text-xs font-bold whitespace-nowrap shrink-0 ${getRoleInfo(user.role).badgeClass}`}>
                                            {user.role || 'USER'}
                                        </span>
                                    </div>
                                    <p className="text-xs text-muted-foreground">
                                        Vai trò này xác định quyền truy cập vào các tính năng trong hệ thống RestoHub
                                    </p>
                                </div>
                            </CardContent>
                            <CardFooter className="pt-6">
                                <Button
                                    disabled={loading || Boolean(mobileError) || !isModified}
                                    type="submit"
                                    className="bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl font-semibold px-6 cursor-pointer"
                                >
                                    {loading ? <Loading /> : 'Lưu Thay Đổi'}
                                </Button>
                            </CardFooter>
                        </form>
                    </Card>
                </TabsContent>

                {/* PB03 - Lịch sử đặt bàn cá nhân (chỉ hiển thị cho Khách hàng) */}
                {showBookingHistory && (
                <TabsContent value="bookings" className="mt-0">
                    <Card className="space-y-4 py-6 rounded-xl border-border/80 shadow-xs">
                        <CardHeader className="pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                                <CardTitle className="text-base sm:text-lg text-foreground font-bold">
                                    Lịch sử đặt bàn
                                </CardTitle>
                                <CardDescription className="text-xs sm:text-sm">
                                    Theo dõi các lượt đặt bàn, thời gian, số lượng khách và trạng thái phục vụ
                                </CardDescription>
                            </div>
                            <div className="flex items-center gap-2.5">
                                <Button
                                    variant="outline"
                                    onClick={fetchMyBookings}
                                    disabled={loadingBookings}
                                    className="h-10 px-3.5 text-xs sm:text-sm rounded-xl font-medium flex items-center gap-2 cursor-pointer"
                                >
                                    <RotateCcw className={`w-3.5 h-3.5 ${loadingBookings ? 'animate-spin text-primary' : ''}`} />
                                    Làm mới
                                </Button>
                                <Button
                                    onClick={() => navigate('/booking')}
                                    className="bg-primary hover:bg-primary/90 text-primary-foreground h-10 px-4 text-xs sm:text-sm rounded-xl font-semibold shadow-xs cursor-pointer"
                                >
                                    + Đặt bàn mới
                                </Button>
                            </div>
                        </CardHeader>
                        <CardContent>
                            {loadingBookings ? (
                                <div className="py-12 text-center text-muted-foreground">
                                    <Loading />
                                    <p className="text-xs mt-2">Đang tải lịch sử đặt bàn...</p>
                                </div>
                            ) : myBookings.length === 0 ? (
                                <div className="py-12 text-center space-y-3 bg-muted/20 rounded-xl border border-dashed border-border p-6">
                                    <Calendar className="w-10 h-10 mx-auto text-muted-foreground/40" />
                                    <p className="font-bold text-foreground text-sm">
                                        Bạn chưa có lượt đặt bàn nào
                                    </p>
                                    <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                                        Đặt bàn trước tại RestoHub để có vị trí đẹp nhất và nhận ưu đãi hấp dẫn
                                    </p>
                                    <Button
                                        onClick={() => navigate('/booking')}
                                        className="bg-primary text-primary-foreground text-xs font-bold rounded-xl mt-2 cursor-pointer"
                                    >
                                        Đặt bàn ngay
                                    </Button>
                                </div>
                            ) : (
                                <div className="space-y-3.5">
                                    {myBookings.map((b) => {
                                        const canCancel = b.status === 'pending' || b.status === 'confirmed';
                                        return (
                                            <div
                                                key={b._id}
                                                className="p-4 sm:p-5 rounded-2xl border border-border/80 bg-card hover:shadow-xs transition-shadow space-y-3"
                                            >
                                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/60 pb-3">
                                                    <div className="flex items-start sm:items-center gap-3 min-w-0">
                                                        <div className="min-w-10 h-10 px-1.5 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold text-xs shrink-0">
                                                            {b.tableId?.tableNumber ? `B${b.tableId.tableNumber}` : '🍽️'}
                                                        </div>
                                                        <div className="min-w-0">
                                                            <div className="font-bold text-sm text-foreground flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                                                <span>Bàn {b.tableId?.tableNumber || 'Chưa xếp'}</span>
                                                                {b.tableId?.location && (
                                                                    <span className="text-xs font-normal text-muted-foreground flex items-center gap-0.5">
                                                                        <MapPin size={11} /> {b.tableId.location}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5">
                                                                    <span className="flex items-center gap-1 whitespace-nowrap">
                                                                        <Calendar size={12} />
                                                                        {b.bookingDate ? new Date(b.bookingDate).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '—'}
                                                                    </span>
                                                                    <span className="flex items-center gap-1 whitespace-nowrap">
                                                                        <Clock size={12} />
                                                                        {b.bookingTime}
                                                                    </span>
                                                                    <span className="flex items-center gap-1 whitespace-nowrap">
                                                                        <Users size={12} />
                                                                        {b.numberOfGuests} khách
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        </div>

                                                        <div className="flex items-center gap-2 self-start sm:self-auto">
                                                            {getBookingStatusBadge(b.status)}
                                                        </div>
                                                    </div>

                                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                                                        <div className="space-y-1">
                                                            {b.specialRequests && (
                                                                <p className="text-muted-foreground italic">
                                                                    Ghi chú: "{b.specialRequests}"
                                                                </p>
                                                            )}
                                                            {b.depositAmount > 0 && (
                                                                <p className="text-muted-foreground flex flex-wrap items-center gap-1">
                                                                    <CreditCard size={12} />
                                                                    <span>Tiền cọc: <strong className="text-foreground">{b.depositAmount.toLocaleString('vi-VN')}đ</strong></span>
                                                                    <span className={b.depositPaid ? 'text-emerald-500 font-bold' : 'text-amber-500 font-bold'}>
                                                                        ({b.depositPaid ? 'Đã thanh toán' : 'Chưa thanh toán'})
                                                                    </span>
                                                                </p>
                                                            )}
                                                        </div>

                                                        <div className="flex items-center gap-2 self-end sm:self-auto">
                                                            {b.status === 'pending' && !b.depositPaid && b.depositAmount > 0 && (
                                                                <Button
                                                                    size="sm"
                                                                    disabled={payingBookingId === b._id}
                                                                    onClick={() => handlePayBookingDeposit(b._id)}
                                                                    className="bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 text-white font-semibold text-xs h-8 px-3 rounded-xl cursor-pointer"
                                                                >
                                                                    {payingBookingId === b._id ? (
                                                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                                    ) : (
                                                                        <QrCode className="w-3.5 h-3.5" />
                                                                    )}
                                                                    <span>Thanh toán cọc</span>
                                                                </Button>
                                                            )}
                                                            {canCancel && (
                                                                <Button
                                                                    variant="outline"
                                                                    size="sm"
                                                                    onClick={() => setBookingToCancel(b)}
                                                                    className="text-rose-600 border-rose-200 hover:bg-rose-50 hover:text-rose-700 dark:border-rose-900 dark:hover:bg-rose-950 text-xs h-8 rounded-xl cursor-pointer"
                                                                >
                                                                    Hủy đặt bàn
                                                                </Button>
                                                            )}
                                                        </div>
                                                    </div>

                                                    {b.shareCode && (
                                                        <BookingShareCard
                                                            compact
                                                            booking={b}
                                                            onBookingUpdated={(updated) =>
                                                                setMyBookings((prev) =>
                                                                    prev.map((item) =>
                                                                        item._id === b._id
                                                                            ? { ...item, ...updated }
                                                                            : item
                                                                    )
                                                                )
                                                            }
                                                        />
                                                    )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>
                )}

                <TabsContent value="password" className="mt-0">
                    <Card className="space-y-4 py-6 rounded-xl border-border/80 shadow-xs">
                        <form onSubmit={handleSubmitChangePassword}>
                            <CardHeader className="pb-6">
                                <CardTitle className="text-base sm:text-lg text-foreground font-bold">
                                    Xác minh danh tính
                                </CardTitle>
                                <CardDescription className="text-xs sm:text-sm">
                                    Vì lý do bảo mật, vui lòng nhập mật khẩu
                                    hiện tại của bạn để tiếp tục.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-6">
                                <div className="space-y-2">
                                    <Label htmlFor="currentPassword">
                                        Mật khẩu hiện tại
                                    </Label>
                                    <div className="relative">
                                        <Input
                                            type={
                                                showPassword
                                                    ? 'text'
                                                    : 'password'
                                            }
                                            name="currentPassword"
                                            value={passwordData.currentPassword}
                                            onChange={handleOnChange}
                                            placeholder="Nhập mật khẩu hiện tại"
                                            required
                                            className="text-xs sm:text-sm h-10 rounded-xl"
                                        />
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent cursor-pointer"
                                            onClick={() =>
                                                setShowPassword(!showPassword)
                                            }
                                        >
                                            {showPassword ? (
                                                <EyeOff className="h-4 w-4" />
                                            ) : (
                                                <Eye className="h-4 w-4" />
                                            )}
                                        </Button>
                                    </div>
                                    {showForgotPassword && (
                                        <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">
                                            Quên mật khẩu hiện tại?{' '}
                                            <Link to="/forgot-password" className="underline font-semibold">
                                                Đặt lại mật khẩu qua Email
                                            </Link>
                                        </p>
                                    )}
                                </div>
                            </CardContent>
                            <CardFooter className="pt-6">
                                <Button
                                    disabled={loading}
                                    type="submit"
                                    className="bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl font-semibold px-6 cursor-pointer"
                                >
                                    {loading ? <Loading /> : 'Tiếp Tục'}
                                </Button>
                            </CardFooter>
                        </form>
                    </Card>
                </TabsContent>
            </Tabs>

            {imageURL && (
                <ViewImage url={imageURL} close={() => setImageURL('')} />
            )}

            {bookingToCancel && (
                <ConfirmBox
                    close={() => setBookingToCancel(null)}
                    cancel={() => setBookingToCancel(null)}
                    confirm={handleConfirmCancelBooking}
                    title="Xác nhận hủy đặt bàn"
                    message={
                        bookingToCancel.depositPaid
                            ? 'Lượt đặt bàn này đã thanh toán cọc. Nếu hủy trước giờ hẹn trên 24 tiếng, nhà hàng sẽ hỗ trợ hoàn lại tiền cọc. Bạn có chắc chắn muốn hủy?'
                            : 'Bạn có chắc chắn muốn hủy lượt đặt bàn này không?'
                    }
                    confirmText="Xác nhận hủy"
                    cancelText="Giữ lại"
                />
            )}
        </div>
    );
};

export default Profile;
