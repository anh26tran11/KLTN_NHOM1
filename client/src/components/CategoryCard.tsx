'use client';

import { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import GlareHover from './GlareHover';
import { Button } from './ui/button';
import { useLanguage } from '@/context/LanguageContext';

interface Category {
    _id: string;
    name: string;
    image: string;
    description: string;
    i18n?: {
        en?: {
            name?: string;
            description?: string;
        };
    };
}

interface CategoryCardProps {
    data: Category;
    onEdit?: (data: Category) => void;
    onDelete?: (data: Category) => void;
    onViewImage?: (url: string) => void;
}

export function CategoryCard({
    data,
    onEdit,
    onDelete,
    onViewImage,
}: CategoryCardProps) {
    const { t, localize } = useLanguage();
    const [isHovered, setIsHovered] = useState(false);
    const displayName = localize(data, 'name');

    return (
        <div className="block rounded-[28px] backdrop-glass border border-input p-2">
            <div>
                <Card
                    className="bg-input hover:bg-transparent rounded-3xl transition-all duration-300 overflow-hidden group relative"
                    onMouseEnter={() => setIsHovered(true)}
                    onMouseLeave={() => setIsHovered(false)}
                >
                    {/* Glow effect on hover */}
                    <div
                        className={`absolute inset-0 bg-gradient-to-r from-highlight/20 to-highlight/10 opacity-0 transition-opacity
                            duration-500 pointer-events-none ${
                                isHovered ? 'opacity-100' : ''
                            }`}
                    />

                    {/* Border glow */}
                    <div
                        className={`absolute inset-0 rounded-3xl border transition-all duration-500 ${
                            isHovered
                                ? 'border-highlight/70 shadow-[0_0_15px_rgba(var(--highlight),0.3)]'
                                : 'border-transparent'
                        }`}
                    />

                    <div className="relative w-full h-full overflow-hidden">
                        <img
                            src={data.image}
                            alt={displayName}
                            className={`w-full h-32 sm:h-44 object-cover bg-background transition-transform duration-700 cursor-pointer ${
                                isHovered
                                    ? 'scale-100 opacity-80'
                                    : 'scale-100 opacity-100'
                            }`}
                            onClick={() => onViewImage?.(data.image)}
                        />
                    </div>

                    <CardContent className="p-3 relative z-10 text-foreground flex flex-col gap-1.5 justify-between sm:h-[100px] w-full">
                        <h3 className="font-semibold transition-colors duration-300 text-center line-clamp-2 h-fit w-full">
                            {displayName}
                        </h3>

                        <div className="flex w-full items-center justify-center gap-2 pt-1 border-t border-border/50">
                            <Button
                                size="sm"
                                variant="outline"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onEdit?.(data);
                                }}
                                className="flex-1 rounded-xl text-xs font-medium border-border/80 hover:bg-muted cursor-pointer"
                            >
                                {t('adminCatalog.common.edit')}
                            </Button>
                            <Button
                                size="sm"
                                variant="destructive"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onDelete?.(data);
                                }}
                                className="flex-1 rounded-xl text-xs font-medium shadow-xs cursor-pointer"
                            >
                                {t('adminCatalog.common.delete')}
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}

export default CategoryCard;
