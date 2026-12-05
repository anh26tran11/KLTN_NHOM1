import { OtpVerificationForm } from '@/components/otpVerification/otp-verification-form';
import { Link } from 'react-router-dom';
import logo from '@/assets/logo2.png';

export default function OtpVerificationPage() {
    return (
        <div className="grid min-h-screen">
            <div className="overflow-hidden grid">
                <div className="flex flex-col gap-4 p-6 md:p-10">
                    <div className="flex justify-center gap-2 md:justify-start mb-2">
                        <Link
                            to="/"
                            className="flex items-center gap-2 font-bold text-lg"
                        >
                            <img src={logo} alt="Logo" width={30} height={30} />
                            RestoHub
                        </Link>
                    </div>
                    <div className="flex flex-1 items-center justify-center">
                        <div className="w-full max-w-md bg-card/90 backdrop-blur-md border border-border/80 rounded-2xl p-6 sm:p-8 shadow-lg">
                            <OtpVerificationForm />
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
