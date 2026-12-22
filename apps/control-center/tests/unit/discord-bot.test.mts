import test from "node:test";
import assert from "node:assert/strict";
import {
    argsFromOptions,
    COMMANDS,
    displayPrice,
    fitMessage,
    formatResult,
    safe,
    speedLabel,
} from "../../scripts/discord-bot-commands.mjs";
import { displayPrice as dashboardPrice } from "../../src/lib/display-price.ts";
import { DEFAULT_REGION, getRegionTimezone } from "../../src/lib/regions.ts";

test("prices show with a currency symbol in Discord and on the dashboard", () => {
    for (const show of [displayPrice, dashboardPrice]) {
        assert.equal(show("12.00 EUR"), "€12.00");
        assert.equal(show("7.50 GBP"), "£7.50");
        assert.equal(show("100.00 PLN"), "100.00 PLN");
        assert.equal(show(""), "");
        assert.equal(show(null), "");
    }
});

test("new monitors default to Vinted Ireland and Irish time", () => {
    assert.equal(DEFAULT_REGION, "ie");
    assert.equal(getRegionTimezone("unknown"), "Europe/Dublin");
});

test("every monitor command fits Discord's limits", () => {
    const [monitor] = COMMANDS;
    assert.equal(monitor.name, "monitor");
    assert.ok(monitor.options.length <= 25);
    for (const sub of monitor.options) {
        assert.match(sub.name, /^[a-z_]{1,32}$/);
        assert.ok(sub.description.length <= 100, sub.name);
        const options = sub.options ?? [];
        assert.ok(options.length <= 25, sub.name);
        let optionalSeen = false;
        for (const option of options as Array<{
            name: string;
            description: string;
            required?: boolean;
        }>) {
            assert.match(option.name, /^[a-z_]{1,32}$/);
            assert.ok(
                option.description.length <= 100,
                `${sub.name}.${option.name}`,
            );
            // Discord rejects required options after optional ones.
            if (!option.required) optionalSeen = true;
            else
                assert.ok(
                    !optionalSeen,
                    `${sub.name}.${option.name} is required after an optional option`,
                );
        }
    }
});

test("options become the dashboard's arguments", () => {
    assert.deepEqual(
        argsFromOptions([
            { name: "monitor", value: "3" },
            { name: "speed", value: 60000 },
            { name: "ireland_only", value: true },
        ]),
        { monitor: "3", speed_ms: 60000, ireland_only: true },
    );
    assert.deepEqual(argsFromOptions(undefined), {});
});

test("listing text cannot ping people or break formatting", () => {
    assert.equal(safe("@everyone *bold*"), "@\u200beveryone \\*bold\\*");
    assert.equal(safe("x".repeat(500), 10).length, 10);
});

test("status and feed replies read clearly", () => {
    const status = formatResult("status", {
        found_last_hour: 4,
        failed_last_hour: 0,
        monitors: [
            {
                name: "Carhartt",
                status: "active",
                last_run: {
                    status: "success",
                    checked_at: "2026-12-21T10:00:00Z",
                },
            },
            { name: "Puffer", status: "paused", last_run: null },
        ],
    });
    assert.match(status, /1 of 2 monitors running/);
    assert.match(
        status,
        /Carhartt\*\* · 🟢 Running · ✅ checked <t:1797847200:R>/,
    );
    assert.match(status, /Puffer\*\* · ⏸️ Paused · not checked yet/);

    const feed = formatResult("feed", {
        items: [
            {
                title: "Carhartt jacket",
                price: "25.00 EUR",
                size: "M",
                location: "",
                url: "https://www.vinted.ie/items/1-jacket",
                monitor: "Carhartt",
                found_at: "2026-12-21T10:00:00Z",
            },
        ],
    });
    assert.match(
        feed,
        /\[Carhartt jacket\]\(<https:\/\/www\.vinted\.ie\/items\/1-jacket>\)/,
    );
    assert.match(feed, /€25\.00 · M · ❔ Unknown · Carhartt/);
});

test("show never prints a webhook link", () => {
    const text = formatResult("show", {
        monitor: {
            name: "Carhartt",
            status: "active",
            region: "ie",
            query: "carhartt",
            query_delay_ms: 60000,
            price_min: null,
            price_max: 25,
            allowed_countries: "ie",
            anti_keywords: null,
            ignored_brands: "Shein,Primark",
            notifications_enabled: true,
            has_webhook: true,
            last_run: null,
            recent_errors: [
                {
                    status_code: 403,
                    error_message: "",
                    checked_at: "2026-12-21T10:00:00Z",
                },
            ],
        },
    });
    assert.match(text, /up to €25 · Checks every minute/);
    assert.match(text, /🇮🇪 Irish sellers only/);
    assert.match(text, /Webhook: set/);
    assert.match(text, /Ignored brands: Shein, Primark/);
    assert.match(text, /HTTP 403/);
    assert.doesNotMatch(text, /discord\.com\/api\/webhooks/);
});

test("long replies are cut to Discord's limit", () => {
    const long = Array.from({ length: 300 }, (_, i) => `line ${i}`).join("\n");
    const fitted = fitMessage(long);
    assert.ok(fitted.length <= 2000);
    assert.ok(fitted.endsWith("…"));
    assert.equal(speedLabel(1500), "every 1.5 seconds");
    assert.equal(speedLabel(2500), "every 2.5 seconds");
});
