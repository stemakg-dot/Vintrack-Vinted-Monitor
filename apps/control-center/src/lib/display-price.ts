const CURRENCY_SYMBOLS: Record<string, string> = {
    EUR: "€",
    GBP: "£",
    USD: "$",
};

/** Turns a stored price such as "12.00 EUR" into "€12.00". Anything else is shown as it is. */
export function displayPrice(price: string | null | undefined): string {
    const value = (price ?? "").trim();
    const [amount, currency, ...rest] = value.split(" ");
    const symbol = currency
        ? CURRENCY_SYMBOLS[currency.toUpperCase()]
        : undefined;
    if (!symbol || !amount || rest.length) return value;
    return `${symbol}${amount}`;
}
