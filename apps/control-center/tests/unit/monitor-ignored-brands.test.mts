import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
    changeIgnoredBrands,
    getIgnoredBrandsValidationError,
    normalizeIgnoredBrands,
} from "../../src/lib/monitor-ignored-brands.ts";

const read = (path: string) =>
    readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("ignored brands are cleaned up and de-duplicated", () => {
    assert.equal(
        normalizeIgnoredBrands(" Shein, levis,Levi's,SHEIN,\nH & M,H&M "),
        "Shein,levis,H & M",
    );
    assert.equal(normalizeIgnoredBrands(" , "), null);
    assert.equal(normalizeIgnoredBrands(null), null);
    assert.equal(getIgnoredBrandsValidationError(null), null);
    assert.match(
        getIgnoredBrandsValidationError("x".repeat(101)) ?? "",
        /100 characters/,
    );
});

test("Discord can add and remove single brands", () => {
    assert.equal(changeIgnoredBrands(null, "Shein", ""), "Shein");
    assert.equal(
        changeIgnoredBrands("Shein,Levi's", "Primark", "levis"),
        "Shein,Primark",
    );
    assert.equal(changeIgnoredBrands("Shein,Zara", "", "all"), null);
    assert.equal(changeIgnoredBrands("Shein", "", "Nike"), "Shein");
});

test("every way of saving a monitor stores its ignored brands", () => {
    const actions = read("src/actions/monitor.ts");
    assert.equal(actions.match(/ignored_brands: ignoredBrands,/g)?.length, 3);
    for (const page of ["new", "[id]/edit"]) {
        assert.match(
            read(`src/app/(dashboard)/monitors/${page}/page.tsx`),
            /name="ignored_brands"/,
        );
    }
});
