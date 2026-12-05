import crypto from "crypto";

const generatedOtp = () => {
    return crypto.randomInt(100000, 1000000).toString(); // CSPRNG 6-digit OTP: 100000..999999
};

export default generatedOtp;
