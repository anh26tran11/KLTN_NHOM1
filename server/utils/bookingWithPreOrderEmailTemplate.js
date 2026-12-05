import { escapeHtml } from './validation.js';

const formatVNDate = (rawDate) => {
    if (!rawDate) return 'Đang cập nhật';
    const d = new Date(rawDate);
    if (Number.isNaN(d.getTime())) return 'Đang cập nhật';
    return d.toLocaleDateString('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric'
    });
};

const bookingWithPreOrderEmailTemplate = (booking = {}, order = null) => {
    const {
        customerName,
        bookingDate,
        bookingTime,
        numberOfGuests,
        status,
        _id,
        tableId,
        depositPaid,
        depositRefunded,
        refundStatus,
        depositRefundAmount,
        depositAmount,
        cancellationReason
    } = booking || {};

    const safeStatus = typeof status === 'string' && status.trim() ? status.trim() : 'pending';
    const isCancelled = safeStatus === 'cancelled';
    const isConfirmed = safeStatus === 'confirmed';
    const isPaid = Boolean(depositPaid);

    const shortId = _id ? String(_id).slice(-6).toUpperCase() : 'N/A';
    const frontendBase = (process.env.FRONTEND_URL || 'https://restohub.com').replace(/\/+$/, '');
    const safeFrontendUrl = escapeHtml(frontendBase);
    const safeCustomerName = escapeHtml(customerName || 'Quý khách');
    const safeFormattedDate = escapeHtml(formatVNDate(bookingDate));
    const safeBookingTime = escapeHtml(bookingTime || 'Đang cập nhật');
    const safeGuests = escapeHtml(numberOfGuests ?? '—');
    const safeShortId = escapeHtml(shortId);
    const safeStatusLabel = escapeHtml(safeStatus.toUpperCase());
    const safeCancellationReason = cancellationReason ? escapeHtml(cancellationReason) : '';

    const rawTableInfo = tableId && typeof tableId === 'object' && tableId.tableNumber
        ? `Bàn số ${tableId.tableNumber}`
        : 'Đang sắp xếp';
    const safeTableInfo = escapeHtml(rawTableInfo);

    const rawOrderTotal = Number(order?.totalAmt ?? 0);
    const safeOrderTotal = (Number.isFinite(rawOrderTotal) ? Math.max(0, rawOrderTotal) : 0).toLocaleString('vi-VN');
    const safeOrderName = escapeHtml(order?.product_details?.name || 'Combo món ăn');

    const refundRaw = Number(depositRefundAmount || depositAmount || 0);
    const formattedRefund = (Number.isFinite(refundRaw) ? Math.max(0, refundRaw) : 0).toLocaleString('vi-VN');

    const containerStyle = `
        font-family: 'Arial', sans-serif;
        max-width: 600px;
        margin: 0 auto;
        padding: 20px;
        background-color: #ffffff;
        border-radius: 10px;
        box-shadow: 0 0 10px rgba(0,0,0,0.1);
    `;

    const headerStyle = `
        text-align: center;
        padding-bottom: 20px;
        border-bottom: 2px solid #f0f0f0;
    `;

    const logoStyle = `
        font-size: 24px;
        font-weight: bold;
        color: #ff4d4f;
        text-decoration: none;
    `;

    const contentStyle = `
        padding: 20px 0;
        line-height: 1.6;
        color: #333333;
    `;

    const detailBoxStyle = `
        background-color: #f9f9f9;
        padding: 15px;
        border-radius: 5px;
        margin: 15px 0;
        border-left: 4px solid #ff4d4f;
    `;

    const itemStyle = `
        border-bottom: 1px solid #eee;
        padding: 10px 0;
        display: flex;
        justify-content: space-between;
    `;

    const footerStyle = `
        text-align: center;
        padding-top: 20px;
        border-top: 2px solid #f0f0f0;
        font-size: 12px;
        color: #888888;
    `;

    const buttonStyle = `
        display: inline-block;
        padding: 10px 20px;
        background-color: #ff4d4f;
        color: #ffffff;
        text-decoration: none;
        border-radius: 5px;
        font-weight: bold;
        margin-top: 20px;
    `;

    // Always handle cancelled FIRST before paid/confirmed
    let title = 'Cập nhật trạng thái đặt bàn';
    let message = 'Thông tin đơn đặt bàn của bạn tại RestoHub Restaurant đã được cập nhật.';
    let color = '#ff4d4f';

    if (isCancelled) {
        title = 'Thông báo hủy đặt bàn';
        color = '#dc2626';
        if (depositRefunded || refundStatus === 'refunded') {
            message = `Đặt bàn của bạn đã bị hủy. Số tiền cọc ${formattedRefund}đ đã được hoàn lại.`;
        } else if (refundStatus === 'pending_manual') {
            message = `Đặt bàn của bạn đã bị hủy. Yêu cầu hoàn tiền cọc ${formattedRefund}đ đang chờ xử lý hoàn trả thủ công.`;
        } else {
            message = 'Đặt bàn của bạn đã bị hủy. Tiền đã thanh toán (nếu có) sẽ được xử lý theo chính sách của nhà hàng.';
        }
    } else if (isPaid) {
        title = 'Đặt bàn &amp; Món thành công (Đã thanh toán)!';
        message = 'Tuyệt vời! Đặt bàn và khoản thanh toán của bạn đã được ghi nhận. Chúng tôi sẽ chuẩn bị sẵn sàng để phục vụ bạn.';
        color = '#52c41a';
    } else if (isConfirmed) {
        title = 'Đặt bàn &amp; Món đã được xác nhận!';
        message = 'Đơn đặt bàn và món ăn của bạn đã được nhà hàng xác nhận. Chúng tôi rất hân hạnh được phục vụ bạn.';
        color = '#52c41a';
    } else if (safeStatus === 'pending') {
        title = 'Xác nhận yêu cầu đặt bàn &amp; món';
        message = 'Cảm ơn bạn đã đặt bàn và món ăn trước tại nhà hàng chúng tôi. Yêu cầu của bạn đang được xử lý.';
        color = '#faad14';
    }

    const orderItemsHtml = `
        <div style="${itemStyle}">
            <div style="flex: 1; padding-right: 10px;">
                <strong>${safeOrderName}</strong>
            </div>
            <div style="white-space: nowrap;">
                ${safeOrderTotal}đ
            </div>
        </div>
    `;

    return `
        <div style="${containerStyle}">
            <div style="${headerStyle}">
                <a href="${safeFrontendUrl}" style="${logoStyle}">RestoHub Restaurant</a>
            </div>

            <div style="${contentStyle}">
                <h2 style="color: ${color}; text-align: center;">${title}</h2>
                <p>Xin chào <strong>${safeCustomerName}</strong>,</p>
                <p>${message}</p>
                ${isCancelled && safeCancellationReason ? `<p><strong>Lý do hủy:</strong> ${safeCancellationReason}</p>` : ''}

                <div style="${detailBoxStyle}">
                    <h3 style="margin-top: 0; color: #333;">Chi tiết đặt bàn:</h3>
                    <p style="margin: 5px 0;"><strong>Mã đặt bàn:</strong> #${safeShortId}</p>
                    <p style="margin: 5px 0;"><strong>Ngày:</strong> ${safeFormattedDate}</p>
                    <p style="margin: 5px 0;"><strong>Giờ:</strong> ${safeBookingTime}</p>
                    <p style="margin: 5px 0;"><strong>Số khách:</strong> ${safeGuests} người</p>
                    <p style="margin: 5px 0;"><strong>Bàn:</strong> ${safeTableInfo}</p>
                    <p style="margin: 5px 0;"><strong>Trạng thái:</strong> <span style="color: ${color}; font-weight: bold;">${safeStatusLabel}</span></p>
                </div>

                ${order ? `
                <div style="${detailBoxStyle}">
                    <h3 style="margin-top: 0; color: #333;">Chi tiết món ăn đã đặt:</h3>
                    ${orderItemsHtml}
                    <div style="margin-top: 10px; padding-top: 10px; border-top: 2px solid #ddd; text-align: right;">
                        <strong>Tổng tiền món: ${safeOrderTotal}đ</strong>
                    </div>
                </div>
                ` : ''}

                ${!isCancelled ? '<p>Vui lòng đến đúng giờ để chúng tôi có thể phục vụ bạn tốt nhất. Bàn của bạn sẽ được giữ trong vòng 15 phút.</p>' : ''}

                <div style="text-align: center;">
                    <a href="${safeFrontendUrl}/my-orders" style="${buttonStyle}">Xem đơn hàng của tôi</a>
                </div>
            </div>

            <div style="${footerStyle}">
                <p>Trân trọng,<br/>Đội ngũ RestoHub Restaurant</p>
                <a href="${safeFrontendUrl}"
                    target="_blank"
                    style="color:#0d6efd; text-decoration:none;">
                    🌐 restohub.com
                </a>

                <p>RestoHub Restaurant - 123 Ẩm Thực, Quang Trung, TP. Đà Nẵng</p>
                <p>Hotline: 1900 1234 | Email: support@restohub.com</p>
                <p>&copy; ${new Date().getFullYear()} RestoHub Restaurant. All rights reserved.</p>
            </div>
        </div>
    `;
};

export default bookingWithPreOrderEmailTemplate;
