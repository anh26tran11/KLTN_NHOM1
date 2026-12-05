import { escapeHtml } from './validation.js';

const orderEmailTemplate = (order) => {
    const ordersList = (Array.isArray(order) ? order : [order]).filter(Boolean);
    if (ordersList.length === 0) {
        return '';
    }

    const firstOrder = ordersList[0];
    const totalPayment = ordersList.reduce((sum, o) => sum + (Number(o.totalAmt) || 0), 0);

    // Format date in Vietnam timezone (read createdAt from normalized firstOrder)
    const parsedDate = firstOrder.createdAt ? new Date(firstOrder.createdAt) : new Date();
    const safeDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
    const formattedDate = safeDate.toLocaleDateString('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });

    const safeFrontendUrl = escapeHtml(process.env.FRONTEND_URL || '#');

    // Common styles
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

    const orderItemsHtml = ordersList.map((item) => {
        const safeName = escapeHtml(item.product_details?.name || 'Sản phẩm');
        const qty = Number(item.quantity) || 0;
        const itemTotal = Number(item.totalAmt) || 0;
        return `
        <div style="${itemStyle}">
            <div style="flex: 1; padding-right: 10px;">
                <strong>${safeName}</strong>
                <br>
                <span style="font-size: 12px; color: #666;">Số lượng: ${qty}</span>
            </div>
            <div style="white-space: nowrap;">
                ${itemTotal.toLocaleString('vi-VN')}đ
            </div>
        </div>
    `;
    }).join('');

    const addr = firstOrder.delivery_address && typeof firstOrder.delivery_address === 'object'
        ? firstOrder.delivery_address
        : null;
    const contact = firstOrder.customerContact && typeof firstOrder.customerContact === 'object'
        ? firstOrder.customerContact
        : null;
    const tableNum = firstOrder.tableNumber ? escapeHtml(firstOrder.tableNumber) : '';

    let addressHtml = '<p>Nhận tại cửa hàng</p>';
    if (addr && (addr.receiver_name || addr.address_line || addr.mobile)) {
        const addrParts = [addr.address_line, addr.city, addr.state, addr.country]
            .filter(Boolean)
            .map((part) => escapeHtml(part))
            .join(', ');
        const pincodeSuffix = addr.pincode ? ` - ${escapeHtml(addr.pincode)}` : '';
        addressHtml = `
        <p style="margin: 5px 0;"><strong>Người nhận:</strong> ${escapeHtml(addr.receiver_name || 'N/A')}</p>
        <p style="margin: 5px 0;"><strong>Số điện thoại:</strong> ${escapeHtml(addr.mobile || 'N/A')}</p>
        <p style="margin: 5px 0;"><strong>Địa chỉ:</strong> ${addrParts}${pincodeSuffix}</p>
    `;
    } else if (contact && (contact.name || contact.phone || contact.email)) {
        addressHtml = `
        ${tableNum ? `<p style="margin: 5px 0;"><strong>Bàn:</strong> ${tableNum}</p>` : ''}
        ${contact.name ? `<p style="margin: 5px 0;"><strong>Khách hàng:</strong> ${escapeHtml(contact.name)}</p>` : ''}
        ${contact.phone ? `<p style="margin: 5px 0;"><strong>Số điện thoại:</strong> ${escapeHtml(contact.phone)}</p>` : ''}
        ${contact.email ? `<p style="margin: 5px 0;"><strong>Email:</strong> ${escapeHtml(contact.email)}</p>` : ''}
    `;
    } else if (tableNum) {
        addressHtml = `<p style="margin: 5px 0;"><strong>Dùng tại bàn:</strong> ${tableNum}</p>`;
    }

    const orderIdsText = ordersList.map((o) => '#' + escapeHtml(o.orderId || '')).join(', ');
    const safePaymentStatus = escapeHtml(firstOrder.payment_status || 'Đã thanh toán');
    const safeDateText = escapeHtml(formattedDate);

    return `
        <div style="${containerStyle}">
            <div style="${headerStyle}">
                <a href="${safeFrontendUrl}" style="${logoStyle}">RestoHub Restaurant</a>
            </div>

            <div style="${contentStyle}">
                <h2 style="color: #52c41a; text-align: center;">Đặt hàng thành công!</h2>
                <p>Cảm ơn bạn đã đặt hàng tại RestoHub Restaurant. Đơn hàng của bạn đã được xác nhận và đang được xử lý.</p>

                <div style="${detailBoxStyle}">
                    <h3 style="margin-top: 0; color: #333;">Thông tin đơn hàng:</h3>
                    <p style="margin: 5px 0;"><strong>Mã đơn hàng:</strong> ${orderIdsText}</p>
                    <p style="margin: 5px 0;"><strong>Ngày đặt:</strong> ${safeDateText}</p>
                    <p style="margin: 5px 0;"><strong>Trạng thái thanh toán:</strong> <span style="color: #52c41a; font-weight: bold;">${safePaymentStatus}</span></p>
                    ${tableNum ? `<p style="margin: 5px 0;"><strong>Bàn:</strong> ${tableNum}</p>` : ''}
                </div>

                <div style="${detailBoxStyle}">
                    <h3 style="margin-top: 0; color: #333;">Chi tiết sản phẩm:</h3>
                    ${orderItemsHtml}
                    <div style="margin-top: 10px; padding-top: 10px; border-top: 2px solid #ddd; text-align: right;">
                        <strong>Tổng thanh toán: ${totalPayment.toLocaleString('vi-VN')}đ</strong>
                    </div>
                </div>

                <div style="${detailBoxStyle}">
                    <h3 style="margin-top: 0; color: #333;">Thông tin nhận món:</h3>
                    ${addressHtml}
                </div>

                <div style="text-align: center;">
                    <a href="${safeFrontendUrl}/dashboard/my-orders" style="${buttonStyle}">Xem đơn hàng của tôi</a>
                </div>
            </div>

            <div style="${footerStyle}">
                <p>Trân trọng,<br/>Đội ngũ RestoHub Restaurant</p>
                <a href="${safeFrontendUrl}"
                    target="_blank"
                    style="color:#0d6efd; text-decoration:none;">
                    🌐 restohub.com
                </a>

                <p>RestoHub Restaurant - 123 Ẩm Thực, Quang Trung, TP.Đà Nẵng</p>
                <p>Hotline: 1900 1234 | Email: support@restohub.com</p>
                <p>&copy; ${new Date().getFullYear()} RestoHub Restaurant. All rights reserved.</p>
            </div>
        </div>
    `;
};

export default orderEmailTemplate;
