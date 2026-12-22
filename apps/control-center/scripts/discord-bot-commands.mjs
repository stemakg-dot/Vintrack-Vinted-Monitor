// Slash commands and message formatting for the Discord control bot.
// Kept free of Discord and network code so it can be tested on its own.

const STRING = 3;
const INTEGER = 4;
const BOOLEAN = 5;
const NUMBER = 10;
const SUB_COMMAND = 1;

export const SPEED_CHOICES = [
    { name: "Every 1.5 seconds (default)", value: 1500 },
    { name: "Every 5 seconds", value: 5000 },
    { name: "Every 15 seconds", value: 15000 },
    { name: "Every 30 seconds", value: 30000 },
    { name: "Every minute", value: 60000 },
    { name: "Every 5 minutes", value: 300000 },
];

const monitorOption = (required = true) => ({
    type: STRING,
    name: "monitor",
    description: "Which monitor",
    required,
    autocomplete: true,
});

const speedOption = {
    type: INTEGER,
    name: "speed",
    description: "How often it checks Vinted",
    choices: SPEED_CHOICES,
};

export const COMMANDS = [
    {
        name: "monitor",
        description: "Control your Vintrack monitors",
        options: [
            {
                type: SUB_COMMAND,
                name: "status",
                description: "How your monitors are doing",
            },
            {
                type: SUB_COMMAND,
                name: "list",
                description: "All your monitors",
            },
            {
                type: SUB_COMMAND,
                name: "show",
                description: "One monitor's settings and latest check",
                options: [monitorOption()],
            },
            {
                type: SUB_COMMAND,
                name: "feed",
                description: "The newest listings found",
                options: [
                    monitorOption(false),
                    {
                        type: INTEGER,
                        name: "count",
                        description: "How many (1-10)",
                        min_value: 1,
                        max_value: 10,
                    },
                ],
            },
            {
                type: SUB_COMMAND,
                name: "pause",
                description: "Stop a monitor checking Vinted",
                options: [monitorOption()],
            },
            {
                type: SUB_COMMAND,
                name: "resume",
                description: "Start a paused monitor again",
                options: [monitorOption()],
            },
            {
                type: SUB_COMMAND,
                name: "add",
                description: "Add a monitor from a Vinted search link",
                options: [
                    {
                        type: STRING,
                        name: "link",
                        description: "A Vinted search link",
                        required: true,
                    },
                    {
                        type: STRING,
                        name: "name",
                        description: "Its name (default: the search words)",
                    },
                    speedOption,
                    {
                        type: BOOLEAN,
                        name: "ireland_only",
                        description: "Only post sellers in Ireland",
                    },
                    {
                        type: STRING,
                        name: "webhook",
                        description:
                            "Discord webhook for alerts (default: your newest monitor's)",
                    },
                ],
            },
            {
                type: SUB_COMMAND,
                name: "edit",
                description: "Change a monitor",
                options: [
                    monitorOption(),
                    { type: STRING, name: "name", description: "New name" },
                    {
                        type: STRING,
                        name: "link",
                        description: "New Vinted search link (same country)",
                    },
                    speedOption,
                    {
                        type: NUMBER,
                        name: "min_price",
                        description: "Lowest price in euro (0 removes it)",
                        min_value: 0,
                    },
                    {
                        type: NUMBER,
                        name: "max_price",
                        description: "Highest price in euro (0 removes it)",
                        min_value: 0,
                    },
                    {
                        type: STRING,
                        name: "skip_words",
                        description:
                            "Words that hide a listing, comma separated (none clears them)",
                    },
                    {
                        type: STRING,
                        name: "ignore_brands",
                        description:
                            "Brands to skip, comma separated (added to the list)",
                    },
                    {
                        type: STRING,
                        name: "unignore_brands",
                        description:
                            "Brands to stop skipping, comma separated (all clears the list)",
                    },
                    {
                        type: BOOLEAN,
                        name: "ireland_only",
                        description: "Only post sellers in Ireland",
                    },
                    {
                        type: BOOLEAN,
                        name: "alerts",
                        description: "Send alerts for this monitor",
                    },
                    {
                        type: STRING,
                        name: "webhook",
                        description:
                            "Discord webhook for alerts (none removes it)",
                    },
                ],
            },
            {
                type: SUB_COMMAND,
                name: "delete",
                description: "Delete a monitor and its finds",
                options: [
                    monitorOption(),
                    {
                        type: BOOLEAN,
                        name: "confirm",
                        description: "Set to True to delete",
                        required: true,
                    },
                ],
            },
            {
                type: SUB_COMMAND,
                name: "help",
                description: "What the commands do",
            },
        ],
    },
];

/** The arguments the dashboard expects, from a subcommand's options. */
export function argsFromOptions(options) {
    const args = {};
    for (const option of options ?? []) {
        const key = option.name === "speed" ? "speed_ms" : option.name;
        args[key] = option.value;
    }
    return args;
}

const CURRENCY_SYMBOLS = { EUR: "€", GBP: "£", USD: "$" };

export function displayPrice(price) {
    const value = String(price ?? "").trim();
    const [amount, currency, ...rest] = value.split(" ");
    const symbol = currency
        ? CURRENCY_SYMBOLS[currency.toUpperCase()]
        : undefined;
    return symbol && amount && !rest.length ? `${symbol}${amount}` : value;
}

/** Keeps Discord from turning listing text into mentions or formatting. */
export function safe(value, max = 120) {
    return String(value ?? "")
        .replace(/[\\*_~`|>]/g, (character) => `\\${character}`)
        .replace(/@/g, "@\u200b")
        .slice(0, max);
}

const STATUS_LABELS = {
    active: "🟢 Running",
    paused: "⏸️ Paused",
    maintenance_paused: "🛠️ Paused for maintenance",
};

export function statusLabel(status) {
    return STATUS_LABELS[status] ?? `⚠️ ${safe(status || "unknown", 40)}`;
}

export function speedLabel(ms) {
    const choice = SPEED_CHOICES.find((item) => item.value === ms);
    if (choice) return choice.name.replace(" (default)", "").toLowerCase();
    return ms >= 1000 ? `every ${ms / 1000} seconds` : `every ${ms} ms`;
}

function when(date) {
    const time = Date.parse(date);
    return Number.isFinite(time) ? `<t:${Math.floor(time / 1000)}:R>` : "never";
}

function lastRun(run) {
    if (!run) return "not checked yet";
    if (run.status === "success") return `✅ checked ${when(run.checked_at)}`;
    const code = run.status_code ? ` (HTTP ${run.status_code})` : "";
    return `⚠️ failed${code} ${when(run.checked_at)}`;
}

function priceRange(monitor) {
    const min = monitor.price_min;
    const max = monitor.price_max;
    if (min == null && max == null) return "any price";
    if (min == null) return `up to €${max}`;
    if (max == null) return `from €${min}`;
    return `€${min}–€${max}`;
}

function countries(monitor) {
    const value = (monitor.allowed_countries ?? "").trim();
    if (!value) return "sellers anywhere";
    if (value.toLowerCase() === "ie") return "🇮🇪 Irish sellers only";
    return `sellers in ${safe(value.toUpperCase(), 60)}`;
}

function monitorLine(monitor) {
    return `**${safe(monitor.name, 80)}** · ${statusLabel(monitor.status)} · ${lastRun(monitor.last_run)}`;
}

export const HELP = [
    "**Vintrack commands**",
    "`/monitor status` — how your monitors are doing",
    "`/monitor list` — all monitors",
    "`/monitor show` — one monitor's settings",
    "`/monitor feed` — the newest listings found",
    "`/monitor pause` / `/monitor resume` — stop or start a monitor",
    "`/monitor add` — add a monitor from a Vinted search link",
    "`/monitor edit` — change name, link, speed, prices, skip words, ignored brands, Irish sellers only, alerts or webhook",
    "`/monitor delete` — delete a monitor",
    "Replies are only visible to you.",
].join("\n");

export function formatResult(action, result) {
    switch (action) {
        case "status": {
            const monitors = result.monitors ?? [];
            if (!monitors.length)
                return "You have no monitors yet. Add one with `/monitor add`.";
            const running = monitors.filter(
                (monitor) => monitor.status === "active",
            ).length;
            return [
                `**${running} of ${monitors.length} monitors running** · ${result.found_last_hour} new listings and ${result.failed_last_hour} failed checks in the last hour`,
                ...monitors.map(monitorLine),
            ].join("\n");
        }
        case "list": {
            const monitors = result.monitors ?? [];
            if (!monitors.length)
                return "You have no monitors yet. Add one with `/monitor add`.";
            return monitors
                .map(
                    (monitor) =>
                        `${monitorLine(monitor)}\n  ${priceRange(monitor)} · ${speedLabel(monitor.query_delay_ms)} · ${countries(monitor)}`,
                )
                .join("\n");
        }
        case "show": {
            const monitor = result.monitor;
            const lines = [
                `**${safe(monitor.name, 80)}** — ${statusLabel(monitor.status)}`,
                `Search: ${monitor.query ? safe(monitor.query, 200) : "no search words"} · Vinted ${safe(monitor.region.toUpperCase(), 5)}`,
                `Price: ${priceRange(monitor)} · Checks ${speedLabel(monitor.query_delay_ms)}`,
                `Sellers: ${countries(monitor)}`,
                `Ignored brands: ${monitor.ignored_brands ? safe(monitor.ignored_brands.replaceAll(",", ", "), 300) : "none"}`,
                `Skip words: ${monitor.anti_keywords ? safe(monitor.anti_keywords, 200) : "none"}`,
                `Alerts: ${monitor.notifications_enabled === false ? "off" : "on"} · Webhook: ${monitor.has_webhook ? "set" : "none"}`,
                `Last check: ${lastRun(monitor.last_run)}`,
            ];
            for (const error of monitor.recent_errors ?? []) {
                lines.push(
                    `  ⚠️ ${when(error.checked_at)}: ${safe(error.error_message || `HTTP ${error.status_code}`, 150)}`,
                );
            }
            return lines.join("\n");
        }
        case "feed": {
            const items = result.items ?? [];
            if (!items.length) return "No listings found yet.";
            return items
                .map((item) => {
                    const details = [
                        displayPrice(item.price),
                        item.size,
                        item.location || "❔ Unknown",
                    ]
                        .filter(Boolean)
                        .map((part) => safe(part, 40))
                        .join(" · ");
                    const title = safe(item.title || "Listing", 90);
                    const link = item.url ? `[${title}](<${item.url}>)` : title;
                    return `${link}\n  ${details} · ${safe(item.monitor, 40)} · found ${when(item.found_at)}`;
                })
                .join("\n");
        }
        case "pause":
            return `⏸️ **${safe(result.monitor.name, 80)}** is paused.`;
        case "resume":
            return `🟢 **${safe(result.monitor.name, 80)}** is running again.`;
        case "add": {
            const monitor = result.monitor;
            const state =
                monitor.status === "active"
                    ? "It's running. Its first check only remembers what's listed now, so you'll get alerts for new listings after that."
                    : "It's saved but paused, because a monitor limit was reached. Resume it when there's room.";
            const webhook = monitor.has_webhook
                ? ""
                : "\nIt has no webhook yet, so it won't post alerts. Add one with `/monitor edit`.";
            return `✅ Added **${safe(monitor.name, 80)}**. ${state}${webhook}`;
        }
        case "edit":
            return `✅ Changed ${result.changed.join(", ")} on **${safe(result.monitor.name, 80)}**.`;
        case "delete":
            return `🗑️ Deleted **${safe(result.monitor.name, 80)}**.`;
        default:
            return "Done.";
    }
}

/** Keeps a reply within Discord's 2000 character limit. */
export function fitMessage(message) {
    if (message.length <= 2000) return message;
    const cut = message.slice(0, 1980);
    return `${cut.slice(0, cut.lastIndexOf("\n") > 0 ? cut.lastIndexOf("\n") : 1980)}\n…`;
}
