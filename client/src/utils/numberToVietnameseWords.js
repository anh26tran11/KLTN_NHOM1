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

const EN_ONES = [
    '',
    'one',
    'two',
    'three',
    'four',
    'five',
    'six',
    'seven',
    'eight',
    'nine',
    'ten',
    'eleven',
    'twelve',
    'thirteen',
    'fourteen',
    'fifteen',
    'sixteen',
    'seventeen',
    'eighteen',
    'nineteen',
];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const EN_SCALES = ['', 'thousand', 'million', 'billion', 'trillion'];

function readThreeDigitsEn(n) {
    const hundred = Math.floor(n / 100);
    const rem = n % 100;
    const parts = [];
    if (hundred > 0) {
        parts.push(`${EN_ONES[hundred]} hundred`);
    }
    if (rem >= 20) {
        const ten = Math.floor(rem / 10);
        const unit = rem % 10;
        parts.push(unit > 0 ? `${EN_TENS[ten]}-${EN_ONES[unit]}` : EN_TENS[ten]);
    } else if (rem > 0) {
        parts.push(EN_ONES[rem]);
    }
    return parts.join(' ');
}

export function numberToEnglishWords(amount) {
    if (!amount || isNaN(amount) || amount === 0) return 'Zero VND';
    let num = Math.round(Math.abs(amount));
    const groups = [];
    while (num > 0) {
        groups.push(num % 1000);
        num = Math.floor(num / 1000);
    }
    const parts = [];
    for (let i = groups.length - 1; i >= 0; i--) {
        if (groups[i] > 0) {
            const chunk = readThreeDigitsEn(groups[i]);
            parts.push(EN_SCALES[i] ? `${chunk} ${EN_SCALES[i]}` : chunk);
        }
    }
    const joined = parts.join(' ').trim();
    if (!joined) return 'Zero VND';
    return `${joined.charAt(0).toUpperCase()}${joined.slice(1)} VND`;
}

export function numberToCurrencyWords(amount, lang = 'vi') {
    return lang === 'en' ? numberToEnglishWords(amount) : numberToVietnameseWords(amount);
}

export default numberToVietnameseWords;
