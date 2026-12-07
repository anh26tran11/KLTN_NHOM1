import React, { useState } from 'react';
import { ChevronDown, Globe } from 'lucide-react';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { Label } from '@radix-ui/react-label';
import { useLanguage } from '@/context/LanguageContext';

export default function EnglishFieldsSection({
    enData = {},
    onChange,
    fields = ['name', 'description'],
}) {
    const { t } = useLanguage();
    const hasInitial = fields.some(
        (f) => typeof enData?.[f] === 'string' && enData[f].trim().length > 0
    );
    const [open, setOpen] = useState(hasInitial);

    const handleField = (field, value) => {
        onChange?.({
            ...enData,
            [field]: value,
        });
    };

    return (
        <div className="rounded-xl border border-border/80 bg-muted/20 overflow-hidden">
            <button
                type="button"
                onClick={() => setOpen((prev) => !prev)}
                className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-bold text-foreground hover:bg-muted/40 transition-colors cursor-pointer"
            >
                <span className="flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-indigo-500" />
                    <span>{t('adminCatalog.englishFields.title')}</span>
                </span>
                <ChevronDown
                    className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`}
                />
            </button>
            {open && (
                <div className="px-3.5 pb-3.5 pt-2 space-y-3 border-t border-border/60">
                    {fields.includes('name') && (
                        <div className="space-y-1">
                            <Label className="text-xs font-semibold text-muted-foreground">
                                {t('adminCatalog.englishFields.nameLabel')}
                            </Label>
                            <Input
                                type="text"
                                value={enData?.name || ''}
                                onChange={(e) => handleField('name', e.target.value)}
                                placeholder={t('adminCatalog.englishFields.namePlaceholder')}
                                className="h-9 rounded-lg bg-background text-sm"
                            />
                        </div>
                    )}
                    {fields.includes('unit') && (
                        <div className="space-y-1">
                            <Label className="text-xs font-semibold text-muted-foreground">
                                {t('adminCatalog.englishFields.unitLabel')}
                            </Label>
                            <Input
                                type="text"
                                value={enData?.unit || ''}
                                onChange={(e) => handleField('unit', e.target.value)}
                                placeholder={t('adminCatalog.englishFields.unitPlaceholder')}
                                className="h-9 rounded-lg bg-background text-sm"
                            />
                        </div>
                    )}
                    {fields.includes('description') && (
                        <div className="space-y-1">
                            <Label className="text-xs font-semibold text-muted-foreground">
                                {t('adminCatalog.englishFields.descriptionLabel')}
                            </Label>
                            <Textarea
                                rows={2}
                                value={enData?.description || ''}
                                onChange={(e) => handleField('description', e.target.value)}
                                placeholder={t('adminCatalog.englishFields.descriptionPlaceholder')}
                                className="rounded-lg bg-background text-sm"
                            />
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
