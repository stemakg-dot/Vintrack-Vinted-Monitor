"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
    BRANDS,
    compareBrandsForSearch,
    matchesBrandSearch,
} from "@/lib/brands";
import {
    getIgnoredBrandsValidationError,
    parseIgnoredBrands,
} from "@/lib/monitor-ignored-brands";
import { Plus, X } from "lucide-react";
import { useState } from "react";

type IgnoredBrandsInputProps = {
    name: string;
    value: string[];
    onChange: (brands: string[]) => void;
};

export function IgnoredBrandsInput({
    name,
    value,
    onChange,
}: IgnoredBrandsInputProps) {
    const [draft, setDraft] = useState("");
    const serialized = value.join(",");
    const error = getIgnoredBrandsValidationError(serialized);
    const selected = new Set(value.map((brand) => brand.toLowerCase()));
    const suggestions = draft.trim()
        ? BRANDS.filter(
              (brand) =>
                  !selected.has(brand.label.toLowerCase()) &&
                  matchesBrandSearch(brand, draft),
          )
              .sort((a, b) => compareBrandsForSearch(a, b, draft))
              .slice(0, 6)
        : [];

    const add = (text: string) => {
        if (!text.trim()) return;
        onChange(parseIgnoredBrands([...value, text].join(",")));
        setDraft("");
    };

    return (
        <div className="space-y-2">
            <input type="hidden" name={name} value={serialized} />
            <div className="flex gap-2">
                <Input
                    id={name}
                    value={draft}
                    autoComplete="off"
                    placeholder="e.g. Shein, Primark"
                    className="flex-1"
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key !== "Enter" && event.key !== ",") return;
                        event.preventDefault();
                        add(draft);
                    }}
                    onPaste={(event) => {
                        const text = event.clipboardData.getData("text");
                        if (!/[,\n\r]/.test(text)) return;
                        event.preventDefault();
                        add(`${draft}${text}`);
                    }}
                />
                <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => add(draft)}
                    disabled={!draft.trim()}
                    title="Ignore brand"
                    aria-label="Ignore brand"
                >
                    <Plus className="h-4 w-4" />
                </Button>
            </div>
            {suggestions.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                    {suggestions.map((brand) => (
                        <button
                            key={brand.id}
                            type="button"
                            onClick={() => add(brand.label)}
                            className="border-border hover:bg-muted rounded-md border border-dashed px-2 py-1 text-[12px] transition-colors"
                        >
                            + {brand.label}
                        </button>
                    ))}
                </div>
            )}
            {error && <p className="text-destructive text-[12px]">{error}</p>}
            {value.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                    {value.map((brand) => (
                        <Badge
                            key={brand.toLowerCase()}
                            variant="outline"
                            className="gap-1.5 py-1 pr-1"
                        >
                            <span>{brand}</span>
                            <button
                                type="button"
                                onClick={() =>
                                    onChange(
                                        value.filter((item) => item !== brand),
                                    )
                                }
                                className="text-muted-foreground hover:text-foreground inline-flex h-4 w-4 items-center justify-center rounded-full transition-colors"
                                aria-label={`Stop ignoring ${brand}`}
                                title={`Stop ignoring ${brand}`}
                            >
                                <X className="h-3 w-3" />
                            </button>
                        </Badge>
                    ))}
                </div>
            )}
        </div>
    );
}
