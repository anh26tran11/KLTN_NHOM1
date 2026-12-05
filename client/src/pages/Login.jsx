import { LoginForm } from '@/components/login/login-form';
import banner from '@/assets/register_banner.jpg';
import { TypeAnimation } from 'react-type-animation';
import { Link } from 'react-router-dom';
import logo from '@/assets/logo2.png';

export default function LoginPage() {
    return (
        <div className="grid min-h-svh">
            <div className="overflow-hidden grid lg:grid-cols-2">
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
                            <LoginForm />
                        </div>
                    </div>
                </div>
                <div
                    className="hidden bg-muted lg:flex justify-center items-center relative overflow-hidden"
                    style={{
                        backgroundImage: `url(${banner})`,
                        backgroundSize: 'cover',
                        backgroundPosition: 'center',
                        backgroundRepeat: 'no-repeat',
                    }}
                >
                    <div className="absolute inset-0 bg-black/35" />
                    <h1 className="relative z-10 px-6 py-3 text-foreground bg-card/90 backdrop-blur-md border border-border/60 rounded-2xl font-bold text-2xl shadow-xl min-w-[320px] text-center">
                        <TypeAnimation
                            sequence={[
                                'Chào mừng bạn trở lại!',
                                2000,
                                'Trải nghiệm ẩm thực RestoHub',
                                2000,
                            ]}
                            wrapper="span"
                            speed={65}
                            repeat={Infinity}
                        />
                    </h1>
                </div>
            </div>
        </div>
    );
}
