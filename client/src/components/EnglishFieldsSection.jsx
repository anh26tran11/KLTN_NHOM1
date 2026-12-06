import React, { useState } from 'react';
import { ChevronDown, Globe } from 'lucide-react';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { Label } from '@radix-ui/react-label';

export default function EnglishFieldsSection({
    enData = {},
    onChange,
    fields = ['name', 'description'],
}) {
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
                    <span>Bản dịch tiếng Anh (tùy chọn — cho khách EN)</span>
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
                                English Name
                            </Label>
                            <Input
                                type="text"
                                value={enData?.name || ''}
                                onChange={(e) => handleField('name', e.target.value)}
                                placeholder="E.g. Grilled Beef Steak"
                                className="h-9 rounded-lg bg-background text-sm"
                            />
                        </div>
                    )}
                    {fields.includes('unit') && (
                        <div className="space-y-1">
                            <Label className="text-xs font-semibold text-muted-foreground">
                                English Unit / Serving
                            </Label>
                            <Input
                                type="text"
                                value={enData?.unit || ''}
                                onChange={(e) => handleField('unit', e.target.value)}
                                placeholder="E.g. Plate, Bowl, Pot (for 2)"
                                className="h-9 rounded-lg bg-background text-sm"
                            />
                        </div>
                    )}
                    {fields.includes('description') && (
                        <div className="space-y-1">
                            <Label className="text-xs font-semibold text-muted-foreground">
                                English Description
                            </Label>
                            <Textarea
                                rows={2}
                                value={enData?.description || ''}
                                onChange={(e) => handleField('description', e.target.value)}
                                placeholder="Optional English description..."
                                className="rounded-lg bg-background text-sm"
                            />
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
