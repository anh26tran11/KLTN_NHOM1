import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import {
    FaCalendarCheck,
    FaLeaf,
    FaAward,
} from 'react-icons/fa';
import { useLanguage } from '@/context/LanguageContext';

export const FeaturesSection = () => {
    const { t } = useLanguage();
    const features = [
        {
            icon: FaCalendarCheck,
            title: t('home.features.f1Title'),
            description: t('home.features.f1Desc'),
            color: 'text-blue-600 dark:text-blue-400',
            bgColor: 'bg-blue-500/10 border border-blue-500/20',
        },
        {
            icon: FaLeaf,
            title: t('home.features.f2Title'),
            description: t('home.features.f2Desc'),
            color: 'text-emerald-600 dark:text-emerald-400',
            bgColor: 'bg-emerald-500/10 border border-emerald-500/20',
        },
        {
            icon: FaAward,
            title: t('home.features.f3Title'),
            description: t('home.features.f3Desc'),
            color: 'text-amber-600 dark:text-amber-400',
            bgColor: 'bg-amber-500/10 border border-amber-500/20',
        },
    ];

    return (
        <section className="py-12 sm:py-16">
            <div className="container mx-auto px-4">
                {/* Section Header */}
                <div className="text-center mb-10 sm:mb-12">
                    <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold text-foreground mb-3">
                        {t('home.features.title')}
                    </h2>
                    <p className="text-base sm:text-lg text-muted-foreground max-w-2xl mx-auto min-h-[4.5rem] sm:min-h-0">
                        {t('home.features.subtitle')}
                    </p>
                </div>

                {/* Features Grid */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {features.map((feature, index) => {
                        const Icon = feature.icon;
                        return (
                            <Card
                                key={index}
                                className="border border-border/80 bg-card/90 backdrop-blur-sm rounded-2xl shadow-sm hover:shadow-lg transition-all duration-300 hover:-translate-y-1"
                            >
                                <CardContent className="p-6 sm:p-7 text-center space-y-3.5">
                                    {/* Icon */}
                                    <div
                                        className={`inline-flex items-center justify-center w-14 h-14 rounded-2xl ${feature.bgColor}`}
                                    >
                                        <Icon
                                            className={`text-2xl ${feature.color}`}
                                        />
                                    </div>

                                    {/* Title */}
                                    <h3 className="text-lg sm:text-xl font-bold text-foreground">
                                        {feature.title}
                                    </h3>

                                    {/* Description */}
                                    <p className="text-muted-foreground text-sm leading-relaxed">
                                        {feature.description}
                                    </p>
                                </CardContent>
                            </Card>
                        );
                    })}
                </div>
            </div>
        </section>
    );
};
