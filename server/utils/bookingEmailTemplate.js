import sepayConfig, { generateVietQR } from '../config/sepay.js';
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

const bookingEmailTemplate = (booking = {}, paymentInfo = {}) => {
    const {
        customerName,
        bookingDate,
        bookingTime,
        numberOfGuests,
        status,
        _id,
        tableId,
        depositAmount,
        depositPaid,
        depositRefunded,
        refundStatus,
        depositRefundAmount,
        cancellationReason,
        paymentIntentId
    } = booking || {};

    const safeStatus = typeof status === 'string' ? status : 'pending';
    const isCancelled = safeStatus === 'cancelled';
    const isConfirmed = safeStatus === 'confirmed';
    const isPaid = Boolean(depositPaid);

    const shortId = _id ? String(_id).slice(-6).toUpperCase() : 'N/A';
    const rawDeposit =
        depositAmount !== undefined && depositAmount !== null
            ? depositAmount
            : (paymentInfo?.depositAmount ?? 0);
    const finalDeposit = Number.isFinite(Number(rawDeposit)) ? Math.max(0, Number(rawDeposit)) : 0;
    const formattedDeposit = finalDeposit.toLocaleString('vi-VN');

    const refundAmtRaw =
        depositRefundAmount !== undefined && depositRefundAmount !== null && Number(depositRefundAmount) > 0
            ? depositRefundAmount
            : finalDeposit;
    const formattedRefundAmount = (Number.isFinite(Number(refundAmtRaw)) ? Math.max(0, Number(refundAmtRaw)) : 0).toLocaleString('vi-VN');

    const paymentCode = paymentIntentId || paymentInfo?.paymentCode || (shortId !== 'N/A' ? `RSH${shortId}` : '');
    const qrUrl = !isCancelled && !isPaid && finalDeposit > 0
        ? (paymentInfo?.qrUrl || generateVietQR(finalDeposit, paymentCode))
        : '';

    const bankName = paymentInfo?.bankName || sepayConfig.bankName || '';
    const accountNumber = paymentInfo?.accountNumber || sepayConfig.accountNumber || '';
    const accountName = paymentInfo?.accountName || sepayConfig.accountName || '';
    const hasBankDetails = Boolean(qrUrl && bankName && accountNumber && accountName);

    const frontendUrl = escapeHtml(process.env.FRONTEND_URL || 'https://restohub.com');
    const safeCustomerName = escapeHtml(customerName || 'Quý khách');
    const safeBookingTime = escapeHtml(bookingTime || 'Đang cập nhật');
    const safeFormattedDate = escapeHtml(formatVNDate(bookingDate));
    const safeGuests = escapeHtml(numberOfGuests ?? '—');
    const safeShortId = escapeHtml(shortId);
    const safePaymentCode = escapeHtml(paymentCode);
    const safeQrUrl = escapeHtml(qrUrl);
    const safeBankName = escapeHtml(bankName);
    const safeAccountNumber = escapeHtml(accountNumber);
    const safeAccountName = escapeHtml(accountName);
    const safeCancellationReason = cancellationReason ? escapeHtml(cancellationReason) : '';

    const rawTableInfo = tableId && typeof tableId === 'object' && tableId.tableNumber
        ? `Bàn số ${tableId.tableNumber}`
        : 'Đang sắp xếp';
    const safeTableInfo = escapeHtml(rawTableInfo);

    const containerStyle = `
        font-family: 'Segoe UI', Arial, sans-serif;
        max-width: 620px;
        margin: 0 auto;
        padding: 24px;
        background-color: #ffffff;
        border-radius: 16px;
        border: 1px solid #e5e7eb;
        box-shadow: 0 10px 25px -5px rgba(0,0,0,0.08);
        color: #1f2937;
    `;

    const headerStyle = `
        text-align: center;
        padding-bottom: 20px;
        border-bottom: 2px solid #f3f4f6;
    `;

    const logoStyle = `
        font-size: 26px;
        font-weight: 800;
        color: #ea580c;
        text-decoration: none;
        letter-spacing: -0.5px;
    `;

    const detailBoxStyle = `
        background-color: #f9fafb;
        padding: 18px 20px;
        border-radius: 12px;
        margin: 20px 0;
        border: 1px solid #e5e7eb;
        border-left: 5px solid ${isCancelled ? '#dc2626' : (isPaid || isConfirmed ? '#16a34a' : '#ea580c')};
    `;

    const qrCardStyle = `
        background: linear-gradient(135deg, #fff7ed 0%, #ffedd5 100%);
        border: 2px solid #fdba74;
        border-radius: 16px;
        padding: 24px 20px;
        margin: 24px 0;
        text-align: center;
    `;

    const paidCardStyle = `
        background: linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%);
        border: 2px solid #86efac;
        border-radius: 16px;
        padding: 20px;
        margin: 20px 0;
        text-align: center;
    `;

    const cancelCardStyle = `
        background: linear-gradient(135deg, #fef2f2 0%, #fee2e2 100%);
        border: 2px solid #fca5a5;
        border-radius: 16px;
        padding: 20px;
        margin: 20px 0;
        text-align: center;
    `;

    const footerStyle = `
        text-align: center;
        padding-top: 24px;
        border-top: 1px solid #f3f4f6;
        font-size: 13px;
        color: #6b7280;
        line-height: 1.6;
    `;

    // Always check cancelled FIRST before depositPaid or confirmed
    let title = 'Xác nhận yêu cầu đặt bàn & Thanh toán cọc';
    let titleColor = '#ea580c';
    let introText = finalDeposit > 0
        ? `Cảm ơn Quý khách đã đặt bàn tại <strong>RestoHub Restaurant</strong>. Để đảm bảo bàn của Quý khách được giữ chắc chắn vào khung giờ cao điểm, vui lòng hoàn tất thanh toán tiền cọc <strong>${formattedDeposit} VNĐ</strong> theo hướng dẫn bên dưới.`
        : `Cảm ơn Quý khách đã đặt bàn tại <strong>RestoHub Restaurant</strong>. Yêu cầu của Quý khách đang được xử lý.`;

    if (isCancelled) {
        title = 'Thông báo hủy đặt bàn';
        titleColor = '#dc2626';
        introText = `Đơn đặt bàn <strong>#${safeShortId}</strong> của Quý khách tại <strong>RestoHub Restaurant</strong> đã được hủy.`;
    } else if (isPaid) {
        title = 'Đặt bàn thành công & Đã nhận tiền cọc!';
        titleColor = '#16a34a';
        introText = `Cảm ơn Quý khách đã đặt bàn và thanh toán tiền cọc tại <strong>RestoHub Restaurant</strong>. Chúng tôi rất hân hạnh được phục vụ Quý khách.`;
    } else if (isConfirmed) {
        title = 'Đặt bàn đã được xác nhận!';
        titleColor = '#16a34a';
        introText = `Đơn đặt bàn của Quý khách tại <strong>RestoHub Restaurant</strong> đã được nhà hàng xác nhận. Chúng tôi rất hân hạnh được đón tiếp Quý khách.`;
    }

    let depositStatusColor = '#d97706';
    let depositStatusLabel = '⏳ Chờ thanh toán cọc';
    if (isCancelled) {
        if (depositRefunded || refundStatus === 'refunded') {
            depositStatusColor = '#16a34a';
            depositStatusLabel = `✅ Đã hoàn tiền cọc (${formattedRefundAmount} đ)`;
        } else if (refundStatus === 'pending_manual') {
            depositStatusColor = '#d97706';
            depositStatusLabel = `⏳ Chờ hoàn tiền cọc thủ công (${formattedRefundAmount} đ)`;
        } else if (isPaid) {
            depositStatusColor = '#dc2626';
            depositStatusLabel = 'Đã thanh toán cọc (không đủ điều kiện hoàn tự động)';
        } else {
            depositStatusColor = '#6b7280';
            depositStatusLabel = 'Chưa thanh toán cọc';
        }
    } else if (isPaid) {
        depositStatusColor = '#16a34a';
        depositStatusLabel = '✅ Đã thanh toán đủ';
    } else if (isConfirmed) {
        depositStatusColor = '#16a34a';
        depositStatusLabel = finalDeposit > 0 ? 'Đã xác nhận (chưa thu cọc trực tuyến)' : 'Không yêu cầu đặt cọc';
    }

    let statusCardHtml = '';
    if (isCancelled) {
        let refundDetailHtml = 'Đơn đặt bàn chưa phát sinh thanh toán tiền cọc.';
        if (depositRefunded || refundStatus === 'refunded') {
            refundDetailHtml = `Khoản tiền cọc <strong>${formattedRefundAmount}đ</strong> đã được hoàn trả cho Quý khách.`;
        } else if (refundStatus === 'pending_manual') {
            refundDetailHtml = `Yêu cầu hoàn tiền cọc <strong>${formattedRefundAmount}đ</strong> đã được ghi nhận và đang chờ bộ phận kế toán xử lý hoàn trả thủ công. Vui lòng liên hệ hotline <strong>1900 1234</strong> nếu cần hỗ trợ thêm.`;
        } else if (isPaid) {
            refundDetailHtml = `Khoản tiền cọc <strong>${formattedDeposit}đ</strong> được áp dụng theo chính sách hủy đặt bàn của nhà hàng. Vui lòng liên hệ hotline <strong>1900 1234</strong> để được giải đáp chi tiết.`;
        }
        statusCardHtml = `
            <div style="${cancelCardStyle}">
                <h3 style="margin: 0 0 8px; color: #b91c1c; font-size: 18px; font-weight: bold;">
                    ĐƠN ĐẶT BÀN ĐÃ BỊ HỦY
                </h3>
                ${safeCancellationReason ? `<p style="margin: 0 0 8px; color: #7f1d1d; font-size: 14px;"><strong>Lý do:</strong> ${safeCancellationReason}</p>` : ''}
                <p style="margin: 0; color: #7f1d1d; font-size: 14px; line-height: 1.5;">
                    ${refundDetailHtml}
                </p>
            </div>
        `;
    } else if (isPaid) {
        statusCardHtml = `
            <div style="${paidCardStyle}">
                <div style="font-size: 32px; margin-bottom: 8px;">🎉</div>
                <h3 style="margin: 0 0 8px; color: #15803d; font-size: 18px; font-weight: bold;">
                    ĐÃ THANH TOÁN TIỀN CỌC THÀNH CÔNG
                </h3>
                <p style="margin: 0; color: #166534; font-size: 14px; line-height: 1.5;">
                    Khoản tiền cọc <strong>${formattedDeposit}đ</strong> đã được ghi nhận qua hệ thống SePay.<br/>
                    Số tiền cọc này sẽ được <strong>khấu trừ trực tiếp vào hóa đơn</strong> khi Quý khách dùng bữa tại nhà hàng.
                </p>
            </div>
        `;
    } else if (isConfirmed) {
        statusCardHtml = `
            <div style="${paidCardStyle}">
                <h3 style="margin: 0 0 8px; color: #15803d; font-size: 18px; font-weight: bold;">
                    ĐẶT BÀN ĐÃ ĐƯỢC XÁC NHẬN
                </h3>
                <p style="margin: 0; color: #166534; font-size: 14px; line-height: 1.5;">
                    Nhân viên RestoHub Restaurant đã xác nhận giữ <strong>${safeTableInfo}</strong> cho Quý khách vào lúc <strong>${safeBookingTime}</strong>.
                </p>
            </div>
        `;
    } else if (finalDeposit > 0 && hasBankDetails) {
        statusCardHtml = `
            <div style="${qrCardStyle}">
                <div style="display: inline-block; background-color: #ea580c; color: #ffffff; padding: 4px 14px; border-radius: 9999px; font-size: 12px; font-weight: bold; text-transform: uppercase; margin-bottom: 12px;">
                    Thanh toán cọc tự động qua SePay
                </div>
                <h3 style="margin: 0 0 6px; color: #9a3412; font-size: 19px; font-weight: bold;">
                    QUÉT MÃ VIETQR ĐẶT CỌC GIỮ BÀN
                </h3>
                <p style="margin: 0 0 16px; color: #7c2d12; font-size: 13px;">
                    Số tiền cọc: <strong style="font-size: 16px; color: #ea580c;">${formattedDeposit}đ</strong> (Khấu trừ vào hóa đơn khi dùng bữa)
                </p>

                <div style="background-color: #ffffff; display: inline-block; padding: 12px; border-radius: 16px; box-shadow: 0 4px 12px rgba(0,0,0,0.1); margin-bottom: 16px;">
                    <img src="${safeQrUrl}" width="260" height="260" style="display: block; border-radius: 8px;" alt="Mã VietQR thanh toán cọc" />
                </div>

                <div style="background-color: #ffffff; border-radius: 12px; padding: 14px 18px; max-width: 440px; margin: 0 auto; text-align: left; font-size: 13px; border: 1px solid #fed7aa;">
                    <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
                        <span style="color: #6b7280;">Ngân hàng:</span>
                        <strong style="color: #111827;">${safeBankName}</strong>
                    </div>
                    <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
                        <span style="color: #6b7280;">Số tài khoản:</span>
                        <strong style="color: #111827; font-family: monospace; font-size: 15px;">${safeAccountNumber}</strong>
                    </div>
                    <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
                        <span style="color: #6b7280;">Chủ tài khoản:</span>
                        <strong style="color: #111827;">${safeAccountName}</strong>
                    </div>
                    <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
                        <span style="color: #6b7280;">Số tiền:</span>
                        <strong style="color: #ea580c; font-size: 15px;">${formattedDeposit} đ</strong>
                    </div>
                    <div style="display: flex; justify-content: space-between; padding-top: 6px; border-top: 1px dashed #fdba74;">
                        <span style="color: #6b7280;">Nội dung CK:</span>
                        <span style="font-family: monospace; font-size: 15px; font-weight: bold; color: #c2410c; background: #ffedd5; padding: 2px 8px; border-radius: 4px;">
                            ${safePaymentCode}
                        </span>
                    </div>
                </div>

                <p style="margin: 14px 0 0; color: #9a3412; font-size: 12px; line-height: 1.5;">
                    ⚠️ <em>Lưu ý: Quý khách vui lòng chuyển khoản đúng nội dung <strong>${safePaymentCode}</strong> để hệ thống SePay tự động xác nhận đơn đặt bàn của bạn ngay tức thì.</em>
                </p>
            </div>
        `;
    } else if (finalDeposit > 0) {
        statusCardHtml = `
            <div style="${qrCardStyle}">
                <p style="margin: 0; color: #9a3412; font-size: 14px; line-height: 1.5;">
                    Cổng thanh toán VietQR hiện chưa được cấu hình. Vui lòng liên hệ hotline <strong>1900 1234</strong> và cung cấp mã <strong>${safePaymentCode || `#${safeShortId}`}</strong> để được hỗ trợ đặt cọc <strong>${formattedDeposit}đ</strong>.
                </p>
            </div>
        `;
    }

    return `
        <div style="${containerStyle}">
            <div style="${headerStyle}">
                <a href="${frontendUrl}" style="${logoStyle}">🍽️ RestoHub Restaurant</a>
                <p style="margin: 6px 0 0; color: #6b7280; font-size: 14px;">Ẩm thực tinh tế &amp; Trải nghiệm công nghệ</p>
            </div>

            <div style="padding: 20px 0;">
                <h2 style="color: ${titleColor}; text-align: center; font-size: 22px; margin-top: 0;">${title}</h2>
                <p style="font-size: 15px;">Kính gửi Quý khách <strong>${safeCustomerName}</strong>,</p>
                <p style="font-size: 14px; line-height: 1.6; color: #4b5563;">
                    ${introText}
                </p>

                <div style="${detailBoxStyle}">
                    <h3 style="margin-top: 0; margin-bottom: 12px; color: #111827; font-size: 16px;">📋 Chi tiết đặt bàn:</h3>
                    <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
                        <tr>
                            <td style="padding: 4px 0; color: #6b7280; width: 140px;">Mã đặt bàn:</td>
                            <td style="padding: 4px 0; font-weight: bold; color: #111827;">#${safeShortId}</td>
                        </tr>
                        <tr>
                            <td style="padding: 4px 0; color: #6b7280;">Bàn được xếp:</td>
                            <td style="padding: 4px 0; font-weight: bold; color: #ea580c;">${safeTableInfo}</td>
                        </tr>
                        <tr>
                            <td style="padding: 4px 0; color: #6b7280;">Thời gian:</td>
                            <td style="padding: 4px 0; font-weight: bold; color: #111827;">${safeBookingTime} - ${safeFormattedDate}</td>
                        </tr>
                        <tr>
                            <td style="padding: 4px 0; color: #6b7280;">Số lượng khách:</td>
                            <td style="padding: 4px 0; font-weight: bold; color: #111827;">${safeGuests} người</td>
                        </tr>
                        <tr>
                            <td style="padding: 4px 0; color: #6b7280;">Tiền cọc giữ bàn:</td>
                            <td style="padding: 4px 0; font-weight: bold; color: #ea580c;">${formattedDeposit} đ</td>
                        </tr>
                        <tr>
                            <td style="padding: 4px 0; color: #6b7280;">Trạng thái cọc:</td>
                            <td style="padding: 4px 0; font-weight: bold; color: ${depositStatusColor};">
                                ${depositStatusLabel}
                            </td>
                        </tr>
                    </table>
                </div>

                ${statusCardHtml}

                ${!isCancelled ? `
                <div style="background-color: #f3f4f6; padding: 14px 18px; border-radius: 10px; font-size: 13px; color: #4b5563; line-height: 1.5;">
                    💡 <strong>Chính sách giữ bàn:</strong> Bàn của Quý khách sẽ được giữ trong vòng <strong>15 phút</strong> so với giờ đặt. Nếu có bất kỳ thay đổi nào về thời gian, Quý khách vui lòng liên hệ hotline để được hỗ trợ kịp thời.
                </div>
                ` : ''}
            </div>

            <div style="${footerStyle}">
                <p style="margin: 0 0 6px; font-weight: bold; color: #374151;">Đội ngũ RestoHub Restaurant</p>
                <p style="margin: 0 0 4px;">📍 123 Ẩm Thực, Quang Trung, Hải Châu, TP. Đà Nẵng</p>
                <p style="margin: 0 0 4px;">📞 Hotline: 1900 1234 | ✉️ Email: support@restohub.com</p>
                <p style="margin: 10px 0 0; font-size: 12px; color: #9ca3af;">&copy; ${new Date().getFullYear()} RestoHub Restaurant. All rights reserved.</p>
            </div>
        </div>
    `;
};

export default bookingEmailTemplate;
