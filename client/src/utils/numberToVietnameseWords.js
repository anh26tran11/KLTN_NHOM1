// Chuyển đổi số tiền thành chữ tiếng Việt
const defaultNumbers = 'không;một;hai;ba;bốn;năm;sáu;bảy;tám;chín'.split(';');

function readThreeDigits(number, readZeroHundred = true) {
    let hundred = Math.floor(number / 100);
    let remainder = number % 100;
    let ten = Math.floor(remainder / 10);
    let unit = remainder % 10;
    let result = '';

    if (hundred > 0 || readZeroHundred) {
        result += defaultNumbers[hundred] + ' trăm ';
    }

    if (ten > 1) {
        result += defaultNumbers[ten] + ' mươi ';
        if (unit === 1) result += 'mốt ';
        else if (unit === 5) result += 'lăm ';
        else if (unit > 0) result += defaultNumbers[unit] + ' ';
    } else if (ten === 1) {
        result += 'mười ';
        if (unit === 5) result += 'lăm ';
        else if (unit > 0) result += defaultNumbers[unit] + ' ';
    } else if (readZeroHundred && unit > 0) {
        result += 'lẻ ' + defaultNumbers[unit] + ' ';
    } else if (unit > 0) {
        result += defaultNumbers[unit] + ' ';
    }

    return result;
}

export function numberToVietnameseWords(amount) {
    if (!amount || isNaN(amount) || amount === 0) return 'Không đồng';
    
    amount = Math.round(Math.abs(amount));
    const units = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ'];
    let groups = [];

    while (amount > 0) {
        groups.push(amount % 1000);
        amount = Math.floor(amount / 1000);
    }

    let result = '';
    for (let i = groups.length - 1; i >= 0; i--) {
        const num = groups[i];
        if (num > 0) {
            const isFirst = i === groups.length - 1;
            const readZero = !isFirst;
            const text = readThreeDigits(num, readZero);
            result += text + units[i] + ' ';
        }
    }

    result = result.trim();
    if (!result) return 'Không đồng';

    // Viết hoa chữ cái đầu và thêm từ 'đồng'
    result = result.charAt(0).toUpperCase() + result.slice(1) + ' đồng';
    // Xử lý khoảng trắng thừa
    return result.replace(/\s+/g, ' ');
}

export default numberToVietnameseWords;
