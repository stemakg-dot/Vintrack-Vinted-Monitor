package scraper

import (
	"strings"
	"unicode"

	"golang.org/x/text/unicode/norm"

	"vintrack-worker/internal/model"
)

// normalizeBrand makes brand names comparable: "Levi's" equals "levis" and
// "H & M" equals "H&M". Names without any letter or digit are kept as typed.
func normalizeBrand(name string) string {
	lowered := strings.ToLower(strings.TrimSpace(name))
	var out strings.Builder
	for _, r := range norm.NFKD.String(lowered) {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			out.WriteRune(r)
		}
	}
	if out.Len() == 0 {
		return lowered
	}
	return out.String()
}

// parseIgnoredBrands returns the monitor's ignored brands as a lookup set, or
// nil when it ignores none.
func parseIgnoredBrands(raw *string) map[string]struct{} {
	if raw == nil {
		return nil
	}
	var brands map[string]struct{}
	for _, part := range strings.FieldsFunc(*raw, func(r rune) bool {
		return r == ',' || r == '\n' || r == '\r'
	}) {
		brand := normalizeBrand(part)
		if brand == "" {
			continue
		}
		if brands == nil {
			brands = make(map[string]struct{})
		}
		brands[brand] = struct{}{}
	}
	return brands
}

// brandIgnored compares whole brand names, so ignoring "Nike" keeps "Nikelab".
// Listings without a brand are never ignored.
func brandIgnored(brand string, ignored map[string]struct{}) bool {
	if len(ignored) == 0 {
		return false
	}
	name := normalizeBrand(brand)
	if name == "" {
		return false
	}
	_, found := ignored[name]
	return found
}

func filterIgnoredBrandItems(items []model.VintedItem, raw *string) ([]model.VintedItem, int) {
	ignored := parseIgnoredBrands(raw)
	if len(ignored) == 0 || len(items) == 0 {
		return items, 0
	}
	filtered := make([]model.VintedItem, 0, len(items))
	for _, item := range items {
		if !brandIgnored(item.BrandTitle, ignored) {
			filtered = append(filtered, item)
		}
	}
	return filtered, len(items) - len(filtered)
}
