import React from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { FaUtensils, FaCalendarAlt } from 'react-icons/fa';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { valideURLConvert } from '@/utils/valideURLConvert';
import { useLanguage } from '@/context/LanguageContext';

export const HeroSection = () => {
    const { t } = useLanguage();
    const categoryData = useSelector((state) => state.product.allCategory);
    const navigate = useNavigate();

    const firstCategory = categoryData?.[0];

    const handleRedirectProductListPage = (id, cat) => {
        const url = `/${valideURLConvert(cat)}-${id}`;
        navigate(url);
    };
    const handleExploreClick = () => {
        if (firstCategory?._id && firstCategory?.name) {
            handleRedirectProductListPage(firstCategory._id, firstCategory.name);
        } else {
            navigate('/products');
        }
    };

    const scrollToTop = () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    return (
        <section className="relative overflow-hidden">
            {/* Background Pattern */}
            <div className="absolute inset-0 opacity-5 pointer-events-none">
                <div className="absolute top-0 left-0 w-64 h-64 sm:w-96 sm:h-96 bg-orange-500 rounded-full blur-3xl"></div>
                <div className="absolute bottom-0 right-0 w-64 h-64 sm:w-96 sm:h-96 bg-amber-500 rounded-full blur-3xl"></div>
            </div>

            <div className="relative container mx-auto px-4 py-10 sm:py-16 md:py-24">
                <div className="max-w-4xl mx-auto text-center space-y-6 sm:space-y-8">
                    {/* Main Heading */}
                    <div className="space-y-3 sm:space-y-4">
                        <h1 className="text-3xl sm:text-4xl md:text-6xl font-bold text-foreground leading-tight">
                            {t('home.hero.welcomePrefix')}{' '}
                            <span className="text-transparent bg-clip-text bg-gradient-to-r from-orange-600 to-amber-600">
                                RestoHub Restaurant
                            </span>
                        </h1>
                        <p className="text-base sm:text-lg md:text-xl text-foreground/80 font-semibold max-w-2xl mx-auto">
                            {t('home.hero.subtitle')}
                        </p>
                    </div>

                    {/* CTA Buttons */}
                    <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
                        <Button
                            onClick={() => {
                                handleExploreClick();
                                scrollToTop();
                            }}
                            size="lg"
                            className="bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-700
                        hover:to-amber-700 text-white font-bold px-8 py-6 text-base sm:text-lg rounded-2xl shadow-lg hover:shadow-xl transition-all
                        duration-300 w-full sm:w-auto sm:min-w-[224px] h-13 sm:h-14 cursor-pointer"
                        >
                            <FaUtensils className="mr-2" />
                            {t('home.hero.viewMenu')}
                        </Button>
                        <Link to="/booking" className="w-full sm:w-auto">
                            <Button
                                size="lg"
                                variant="outline"
                                className="border-2 border-orange-500/80 dark:border-orange-500/70 text-orange-600
                            dark:text-orange-400 bg-card/70 hover:bg-orange-500/10 dark:hover:bg-orange-500/15 font-bold px-8 py-6 text-base sm:text-lg rounded-2xl shadow-sm hover:shadow-md
                            transition-all duration-300 w-full sm:w-auto sm:min-w-[224px] h-13 sm:h-14 cursor-pointer"
                            >
                                <FaCalendarAlt className="mr-2" />
                                {t('home.hero.bookNow')}
                            </Button>
                        </Link>
                    </div>

                    {/* Stats or Features */}
                    <div className="grid grid-cols-3 gap-4 md:gap-8 pt-6 max-w-2xl mx-auto">
                        <div className="text-center p-3 rounded-2xl bg-card/60 border border-border/60 shadow-2xs">
                            <div className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-orange-600 dark:text-orange-400">
                                100+
                            </div>
                            <div className="text-xs sm:text-sm md:text-base text-muted-foreground font-medium mt-1">
                                {t('home.hero.statsDishes')}
                            </div>
                        </div>
                        <div className="text-center p-3 rounded-2xl bg-card/60 border border-border/60 shadow-2xs">
                            <div className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-orange-600 dark:text-orange-400">
                                4.9★
                            </div>
                            <div className="text-xs sm:text-sm md:text-base text-muted-foreground font-medium mt-1">
                                {t('home.hero.statsRating')}
                            </div>
                        </div>
                        <div className="text-center p-3 rounded-2xl bg-card/60 border border-border/60 shadow-2xs">
                            <div className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-orange-600 dark:text-orange-400">
                                24/7
                            </div>
                            <div className="text-xs sm:text-sm md:text-base text-muted-foreground font-medium mt-1">
                                {t('home.hero.statsService')}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
};
