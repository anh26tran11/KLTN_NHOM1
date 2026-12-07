const STORAGE_KEY = 'restohub_lang';

export function getStoredLanguage() {
    try {
        return typeof localStorage !== 'undefined' &&
            localStorage.getItem(STORAGE_KEY) === 'en'
            ? 'en'
            : 'vi';
    } catch {
        return 'vi';
    }
}

const EXACT_SERVER_MESSAGES_EN = {
    'Email hoặc mật khẩu không chính xác': 'Incorrect email or password',
    'Vui lòng nhập đầy đủ email và mật khẩu': 'Please enter both email and password',
    'Vui lòng điền đầy đủ các trường bắt buộc': 'Please fill in all required fields',
    'Vui lòng điền đầy đủ các trường bắt buộc.': 'Please fill in all required fields.',
    'Vui lòng đăng nhập': 'Please sign in',
    'Vui lòng đăng nhập để tiếp tục': 'Please sign in to continue',
    'Vui lòng đăng nhập để thực hiện thao tác này': 'Please sign in to perform this action',
    'Bạn chưa đăng nhập': 'You are not signed in',
    'Bạn không có quyền truy cập': 'You do not have permission to access this resource',
    'Không có quyền truy cập': 'Access denied',
    'Tài khoản của bạn đã bị khóa': 'Your account has been locked',
    'Email đã tồn tại': 'Email already exists',
    'Số điện thoại này đã được sử dụng': 'This phone number is already in use',
    'Số điện thoại không hợp lệ': 'Invalid phone number',
    'Email không hợp lệ': 'Invalid email address',
    'Đăng nhập thành công': 'Signed in successfully',
    'Đăng xuất thành công': 'Signed out successfully',
    'Đăng ký thành công': 'Registered successfully',
    'Cập nhật thông tin thành công': 'Profile updated successfully',
    'Cập nhật ảnh đại diện thành công': 'Avatar updated successfully',
    'Đổi mật khẩu thành công': 'Password changed successfully',
    'Xác thực mật khẩu thành công': 'Password verified successfully',
    'Mật khẩu hiện tại không chính xác': 'Current password is incorrect',
    'Thêm vào giỏ hàng thành công': 'Added to cart successfully',
    'Cập nhật giỏ hàng thành công': 'Cart updated successfully',
    'Xóa sản phẩm khỏi giỏ hàng thành công': 'Item removed from cart',
    'Thêm danh mục thành công': 'Category created successfully',
    'Cập nhật danh mục thành công': 'Category updated successfully',
    'Xóa danh mục thành công': 'Category deleted successfully',
    'Khôi phục danh mục thành công': 'Category restored successfully',
    'Thêm loại sản phẩm thành công': 'Sub-category created successfully',
    'Cập nhật loại sản phẩm thành công': 'Sub-category updated successfully',
    'Xóa loại sản phẩm thành công': 'Sub-category deleted successfully',
    'Thêm sản phẩm thành công': 'Product created successfully',
    'Cập nhật sản phẩm thành công': 'Product updated successfully',
    'Xóa sản phẩm thành công': 'Product deleted successfully',
    'Thêm bàn thành công': 'Table added successfully',
    'Cập nhật bàn thành công': 'Table updated successfully',
    'Xóa bàn thành công': 'Table deleted successfully',
    'Tạo mã giảm giá thành công': 'Voucher created successfully',
    'Cập nhật mã giảm giá thành công': 'Voucher updated successfully',
    'Xóa mã giảm giá thành công': 'Voucher deleted successfully',
    'Đặt bàn thành công': 'Reservation created successfully',
    'Hủy đặt bàn thành công': 'Reservation cancelled successfully',
    'Cập nhật trạng thái thành công': 'Status updated successfully',
    'Cập nhật trạng thái thất bại': 'Failed to update status',
    'Gửi thông báo thành công': 'Notification sent successfully',
    'Xóa thông báo thành công': 'Notification deleted successfully',
    'Thêm nhân viên thành công': 'Employee added successfully',
    'Cập nhật nhân viên thành công': 'Employee updated successfully',
    'Tải ảnh lên thành công': 'Image uploaded successfully',
    'Thao tác thành công': 'Action completed successfully',
    'Không tìm thấy dữ liệu': 'Data not found',
    'Không tìm thấy loại sản phẩm': 'Sub-category not found',
    'Không tìm thấy danh mục': 'Category not found',
    'Không tìm thấy sản phẩm': 'Product not found',
    'Không tìm thấy đơn hàng': 'Order not found',
    'Không tìm thấy bàn': 'Table not found',
    'Không tìm thấy đặt bàn': 'Booking not found',
    'Không tìm thấy mã giảm giá': 'Voucher not found',
    'Không thể tải dữ liệu': 'Failed to load data',
    'Đã xảy ra lỗi không xác định': 'An unexpected error occurred',
    'Lỗi máy chủ nội bộ': 'Internal server error',
    'Phiên đăng nhập đã hết hạn': 'Your session has expired',
    'Token không hợp lệ hoặc đã hết hạn': 'Invalid or expired token',
    'Quá nhiều yêu cầu, vui lòng thử lại sau': 'Too many requests, please try again later',
    'Nội dung vi phạm tiêu chuẩn cộng đồng': 'Content violates community guidelines',
};

const REGEX_SERVER_MESSAGES_EN = [
    [/^Loại sản phẩm "(.+)" đã tồn tại\..*$/i, 'Sub-category "$1" already exists. Please choose another name.'],
    [/^Danh mục "(.+)" đã tồn tại\..*$/i, 'Category "$1" already exists. Please choose another name.'],
    [/^Sản phẩm "(.+)" đã tồn tại\..*$/i, 'Product "$1" already exists. Please choose another name.'],
    [/^Mã giảm giá "(.+)" đã tồn tại\..*$/i, 'Voucher code "$1" already exists.'],
    [/^Bàn\s+([^\s]+)\s+đã tồn tại.*$/i, 'Table $1 already exists.'],
    [/^Bàn\s+([^\s]+)\s+đang bảo trì.*$/i, 'Table $1 is currently under maintenance or unavailable.'],
    [/^Loại sản phẩm này đang được gắn cho (\d+) sản phẩm, không thể xóa$/i, 'Cannot delete: this sub-category is linked to $1 product(s).'],
    [/^Không thể xóa danh mục.*$/i, 'Cannot delete this category because it is still referenced by active items.'],
    [/^Đã (khóa|mở khóa) tài khoản thành công$/i, (_, act) => (act.toLowerCase() === 'khóa' ? 'Account locked successfully' : 'Account unlocked successfully')],
    [/^Nội dung chứa từ ngữ không phù hợp.*$/i, 'Content contains inappropriate language and cannot be submitted.'],
    [/^Vui lòng nhập (.+)$/i, 'Please enter $1'],
    [/^Không tìm thấy (.+)$/i, 'Could not find $1'],
    [/^Lỗi khi tải (.+)$/i, 'Failed to load $1'],
];

export function translateServerMessage(msg, lang = getStoredLanguage()) {
    if (!msg || typeof msg !== 'string') return msg || '';
    if (lang !== 'en') return msg;
    const trimmed = msg.trim();
    if (EXACT_SERVER_MESSAGES_EN[trimmed]) {
        return EXACT_SERVER_MESSAGES_EN[trimmed];
    }
    for (const [pattern, replacement] of REGEX_SERVER_MESSAGES_EN) {
        if (pattern.test(trimmed)) {
            return trimmed.replace(pattern, replacement);
        }
    }
    return msg;
}

const NOTIFICATION_PATTERNS_EN = [
    [/^🍳\s*Món ăn đã xong\s*-\s*Bàn\s+(.+)$/i, '🍳 Dish ready - Table $1'],
    [/^Món ăn đã xong\s*[-–]\s*Bàn\s+(.+)$/i, 'Dish ready - Table $1'],
    [/^🍽️?\s*Món ăn đã xong!?$/i, '🍽️ Dish ready!'],
    [/^🔔\s*Đơn mới tại Bàn\s+(.+)$/i, '🔔 New order at Table $1'],
    [/^🍳\s*Đơn gọi món mới\s*[-–]\s*Bàn\s+(.+)$/i, '🍳 New kitchen order - Table $1'],
    [/^Đơn gọi món mới\s*[-–]?\s*Bàn\s+(.+)$/i, 'New order - Table $1'],
    [/^💳\s*Yêu cầu thanh toán\s*[-–]\s*Bàn\s+(.+)$/i, '💳 Payment request - Table $1'],
    [/^Yêu cầu thanh toán\s*[-–]\s*Bàn\s+(.+)$/i, 'Payment request - Table $1'],
    [/^Bàn\s+([^\s]+)\s+yêu cầu thanh toán(.*)$/i, 'Table $1 requested checkout$2'],
    [/^✅\s*Thanh toán thành công(.*)$/i, '✅ Payment successful$1'],
    [/^Thanh toán thành công(.*)$/i, 'Payment successful$1'],
    [/^💰\s*Thanh toán SePay thành công(.*)$/i, '💰 SePay payment confirmed$1'],
    [/^🎉\s*Đặt bàn thành công(.*)$/i, '🎉 Reservation confirmed$1'],
    [/^Đặt bàn thành công(.*)$/i, 'Reservation confirmed$1'],
    [/^📅\s*Đơn đặt bàn mới(.*)$/i, '📅 New reservation$1'],
    [/^Đơn đặt bàn mới(.*)$/i, 'New reservation$1'],
    [/^Hủy đặt bàn(.*)$/i, 'Reservation cancelled$1'],
    [/^Món\s+"([^"]+)"\s+\(Bàn\s+([^)]+)\)\s+đã hoàn tất.*$/i, 'Dish "$1" (Table $2) is ready to be served.'],
    [/^Bếp đã hoàn tất món\s+"([^"]+)"\s+cho Bàn\s+([^\s.]+).*$/i, 'Kitchen finished "$1" for Table $2. Ready to serve!'],
    [/^Khách tại Bàn\s+([^\s]+)\s+vừa gọi thêm\s+(\d+)\s+món.*$/i, 'Guest at Table $1 ordered $2 more item(s).'],
    [/^Khách tại Bàn\s+([^\s]+)\s+vừa gửi yêu cầu thanh toán.*$/i, 'Guest at Table $1 has requested to pay the bill.'],
];

export function localizeNotificationText(text, lang = getStoredLanguage()) {
    if (!text || typeof text !== 'string' || lang !== 'en') return text || '';
    const trimmed = text.trim();
    for (const [pattern, replacement] of NOTIFICATION_PATTERNS_EN) {
        if (pattern.test(trimmed)) {
            return trimmed.replace(pattern, replacement);
        }
    }
    return text;
}
