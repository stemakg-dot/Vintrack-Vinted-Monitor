export const MAX_MONITOR_IGNORED_BRANDS = 200;
export const MAX_IGNORED_BRAND_LENGTH = 100;

// Same rule as the worker's normalizeBrand: capitals, accents and punctuation
// do not matter.
function brandKey(name: string) {
    const lowered = name.trim().toLowerCase();
    return (
        lowered.normalize("NFKD").replace(/[^\p{L}\p{Nd}]+/gu, "") || lowered
    );
}

export function parseIgnoredBrands(value: string | null | undefined) {
    const seen = new Set<string>();
    return (value ?? "")
        .split(/[,\n\r]+/)
        .map((brand) => brand.trim().replace(/\s+/g, " "))
        .filter((brand) => {
            if (!brand) return false;
            const key = brandKey(brand);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
}

export function normalizeIgnoredBrands(value: FormDataEntryValue | null) {
    return parseIgnoredBrands(String(value ?? "")).join(",") || null;
}

/** The list after ignoring some brands and un-ignoring others ("all" clears). */
export function changeIgnoredBrands(
    current: string | null,
    add: string,
    remove: string,
) {
    const removed = new Set(parseIgnoredBrands(remove).map(brandKey));
    const kept =
        remove.trim().toLowerCase() === "all"
            ? []
            : parseIgnoredBrands(current).filter(
                  (brand) => !removed.has(brandKey(brand)),
              );
    return normalizeIgnoredBrands([...kept, add].join(","));
}

export function getIgnoredBrandsValidationError(value: string | null) {
    const brands = parseIgnoredBrands(value);
    if (brands.length > MAX_MONITOR_IGNORED_BRANDS) {
        return `Ignore at most ${MAX_MONITOR_IGNORED_BRANDS} brands.`;
    }
    if (brands.some((brand) => brand.length > MAX_IGNORED_BRAND_LENGTH)) {
        return `Each ignored brand must be at most ${MAX_IGNORED_BRAND_LENGTH} characters.`;
    }
    return null;
}
