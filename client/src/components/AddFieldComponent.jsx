import React from 'react';
import { createPortal } from 'react-dom';
import { IoClose } from 'react-icons/io5';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Label } from '@radix-ui/react-label';
import { Input } from './ui/input';
import GlareHover from './GlareHover';
import { useLanguage } from '@/context/LanguageContext';

const AddFieldComponent = ({ close, value, onChange, onSubmit }) => {
    const { t } = useLanguage();
    return createPortal(
        <section
            data-modal="true"
            onClick={close}
            className="bg-black/60 backdrop-blur-xs z-[60] fixed inset-0 overflow-y-auto
                flex items-center justify-center p-4 sm:p-6"
        >
            <div
                onClick={(e) => e.stopPropagation()}
                className="relative w-full max-w-md my-auto"
            >
                <button
                    type="button"
                    onClick={close}
                    title={t('adminCatalog.common.closeEsc')}
                    aria-label={t('adminCatalog.common.close')}
                    className="absolute -top-3.5 -right-3.5 sm:-top-4 sm:-right-4 z-50 w-9 h-9 sm:w-10 sm:h-10
                        rounded-full bg-card border-2 border-border text-foreground hover:text-rose-500 hover:border-rose-500/50
                        flex items-center justify-center shadow-2xl transition-all duration-150 hover:scale-110 active:scale-95 cursor-pointer"
                >
                    <IoClose size={22} />
                </button>

                <Card className="w-full overflow-hidden border-border shadow-2xl rounded-xl bg-card">
                    {/* Header */}
                    <CardHeader className="pt-5 pb-3 border-b border-border/50">
                        <div className="flex items-center justify-between">
                            <CardTitle className="text-base sm:text-lg text-highlight font-bold uppercase tracking-wide">
                                {t('adminCatalog.product.addFieldModalTitle')}
                            </CardTitle>
                        </div>
                    </CardHeader>

                    <CardContent className="py-4 space-y-5 text-sm">
                        <div className="space-y-2">
                            <Label htmlFor="fieldName">
                                {t('adminCatalog.product.fieldNameLabel')}{' '}
                                <span className="text-red-500">*</span>
                            </Label>
                            <Input
                                type="text"
                                id="fieldName"
                                name="fieldName"
                                autoFocus
                                value={value}
                                onChange={onChange}
                                className="text-sm h-11 rounded-xl"
                                placeholder={t(
                                    'adminCatalog.product.fieldNamePlaceholder'
                                )}
                                required
                            />
                        </div>

                        <div className="flex items-center justify-end gap-3 pt-2 border-t border-border/50">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={close}
                                className="rounded-xl px-5 cursor-pointer"
                            >
                                {t('adminCatalog.common.cancel')}
                            </Button>
                            <Button
                                type="button"
                                disabled={!value}
                                onClick={onSubmit}
                                className="bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl px-5 cursor-pointer"
                            >
                                {t('adminCatalog.common.add')}
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            </div>
        </section>,
        document.body
    );
};

export default AddFieldComponent;
