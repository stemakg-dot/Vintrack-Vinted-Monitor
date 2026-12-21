package scraper

import (
	"testing"
	"time"

	"vintrack-worker/internal/discord"
	"vintrack-worker/internal/model"
)

func TestSellerCountryAllowedMatchesTheCodeExactly(t *testing.T) {
	ireland := "ie"
	cases := []struct {
		location string
		allowed  string
		want     bool
	}{
		{"🇮🇪 IE", ireland, true},
		{"🇮🇪 IE", " IE ", true},
		{"🇫🇷 FR", ireland, false},
		// Part of a code is not a match.
		{"🇮🇪 IE", "i", false},
		{"🇮🇪 IE", "e", false},
		// Vinted calls the UK "GB"; the monitor may say either.
		{"🇬🇧 UK", "gb", true},
		{"🇬🇧 UK", "uk", true},
		{"🇮🇪 IE", "fr,ie", true},
		{"", ireland, false},
		// A seller whose country could not be checked is posted, marked unknown.
		{discord.UnknownLocation, ireland, true},
	}
	for _, c := range cases {
		allowed := c.allowed
		if got := sellerCountryAllowed(c.location, &allowed); got != c.want {
			t.Errorf("sellerCountryAllowed(%q, %q) = %v, want %v", c.location, c.allowed, got, c.want)
		}
	}
}

func TestUnknownCountryIsOnlyUsedForCountryOnlyMonitors(t *testing.T) {
	engine := &Engine{}
	ireland := "ie"
	rating := 4.5
	cases := []struct {
		name string
		job  enrichmentJob
	}{
		{"no country filter", enrichmentJob{monitor: model.Monitor{}}},
		{"country already known", enrichmentJob{
			monitor: model.Monitor{AllowedCountries: &ireland},
			item:    model.Item{Location: "🇫🇷 FR"},
		}},
		{"rating filter still waiting for the rating", enrichmentJob{
			monitor: model.Monitor{AllowedCountries: &ireland, MinSellerRating: &rating},
		}},
	}
	for _, c := range cases {
		if engine.finishWithUnknownCountry(c.job) {
			t.Errorf("%s: posted with an unknown country", c.name)
		}
	}
}

func TestListedAtUsesThePhotoUploadTime(t *testing.T) {
	upload := time.Date(2026, time.December, 21, 9, 30, 0, 0, time.UTC)
	if got := listedAt(upload.Unix()); !got.Equal(upload) {
		t.Fatalf("listedAt = %v, want %v", got, upload)
	}
	for _, bad := range []int64{0, -1, 1_000_000, time.Now().Add(48 * time.Hour).Unix()} {
		if got := listedAt(bad); !got.IsZero() {
			t.Fatalf("listedAt(%d) = %v, want zero", bad, got)
		}
	}
	items := (*Engine)(nil).buildItems(model.Monitor{Region: "ie"}, []model.VintedItem{func() model.VintedItem {
		v := model.VintedItem{ID: 7, Url: "/items/7-coat", Price: model.VintedPrice{Amount: "9.00", Currency: "EUR"}}
		v.Photo.HighResolution.Timestamp = upload.Unix()
		return v
	}()})
	if !items[0].ListedAt.Equal(upload) || items[0].URL != "https://www.vinted.ie/items/7-coat" {
		t.Fatalf("unexpected item: %+v", items[0])
	}
}
