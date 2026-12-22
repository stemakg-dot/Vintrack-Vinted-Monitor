package scraper

import (
	"testing"

	"vintrack-worker/internal/model"
)

func TestIgnoredBrandsMatchWholeBrandNames(t *testing.T) {
	raw := "Shein, levis,H & M,Sezane"
	cases := map[string]bool{
		"SHEIN": true, "Shein": true, "Levi's": true, "H&M": true, "Sézane": true,
		"Shein Curve": false, "H&M Divided": false, "Carhartt": false, "": false,
	}
	for brand, want := range cases {
		item := model.VintedItem{ID: 1, Title: "Shein style jacket", BrandTitle: brand}
		kept, blocked := filterIgnoredBrandItems([]model.VintedItem{item}, &raw)
		if got := blocked == 1; got != want || len(kept)+blocked != 1 {
			t.Errorf("brand %q ignored = %v, want %v", brand, got, want)
		}
		// Shared discovery pages must make the same decision.
		if got := !matchesDiscovery(item, model.Monitor{IgnoredBrands: &raw}); got != want {
			t.Errorf("discovery brand %q ignored = %v, want %v", brand, got, want)
		}
	}
}

func TestNoIgnoredBrandsKeepsEverything(t *testing.T) {
	blank := " , "
	items := []model.VintedItem{{ID: 1, BrandTitle: "Nike"}, {ID: 2}}
	for _, raw := range []*string{nil, &blank} {
		if kept, blocked := filterIgnoredBrandItems(items, raw); blocked != 0 || len(kept) != 2 {
			t.Errorf("kept %d, blocked %d; want everything kept", len(kept), blocked)
		}
	}
}
