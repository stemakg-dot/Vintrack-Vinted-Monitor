import "server-only";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { rememberDiscordWebhook } from "@/lib/discord-webhooks.server";
import { getFeatureAccessForUser } from "@/lib/features.server";
import { touchDashboardActivity } from "@/lib/dashboard-activity";
import { getNextDemoMonitorExpiry } from "@/lib/demo-monitor";
import {
    getMonitorActivationState,
    monitorActivationErrorMessage,
    withMonitorActivationLock,
} from "@/lib/monitor-limits";
import {
    getMonitorAntiKeywordsValidationError,
    normalizeMonitorAntiKeywords,
} from "@/lib/monitor-anti-keywords";
import {
    changeIgnoredBrands,
    getIgnoredBrandsValidationError,
} from "@/lib/monitor-ignored-brands";
import { normalizeQueryDelayMs } from "@/lib/monitor-delay";
import { getMonitorPriceRangeValidationError } from "@/lib/monitor-price";
import {
    getMonitorQueryValidationError,
    normalizeMonitorQuery,
} from "@/lib/monitor-query";
import { DEFAULT_QUIET_HOURS_TIMEZONE } from "@/lib/monitor-schedule";
import { normalizeSizeIdsForRegion } from "@/lib/sizes.server";
import { isValidDiscordWebhook } from "@/lib/validation";
import { parseVintedSearchUrl } from "@/lib/vinted-url";

/**
 * What the Discord control bot can do. Every action runs as the Vintrack
 * member whose Discord login matches the person using the command, and only
 * on that member's own monitors.
 */

export class BotError extends Error {}

type Args = Record<string, unknown>;

const MONITOR_SUMMARY = {
    id: true,
    name: true,
    status: true,
    region: true,
    query: true,
    query_delay_ms: true,
    price_min: true,
    price_max: true,
    anti_keywords: true,
    ignored_brands: true,
    allowed_countries: true,
    discord_webhook: true,
    webhook_active: true,
    notifications_enabled: true,
    proxy_source: true,
    catalog_ids: true,
    brand_ids: true,
    size_id: true,
    status_ids: true,
    color_ids: true,
    created_at: true,
} as const;

function text(value: unknown, max = 4000): string {
    return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function optionalNumber(value: unknown): number | null | undefined {
    if (value === undefined || value === null || value === "") return undefined;
    const number = Number(value);
    if (!Number.isFinite(number)) throw new BotError("Use a number.");
    return number;
}

function optionalBoolean(value: unknown): boolean | undefined {
    return typeof value === "boolean" ? value : undefined;
}

/** The Vintrack member signed in with this Discord account, if any. */
export async function memberForDiscordUser(discordUserId: string) {
    if (!/^\d{5,25}$/.test(discordUserId)) return null;
    const account = await db.account.findFirst({
        where: { provider: "discord", providerAccountId: discordUserId },
        select: { userId: true },
    });
    return account?.userId ?? null;
}

async function findMonitor(userId: string, reference: unknown) {
    const value = text(reference, 255);
    if (!value) throw new BotError("Choose a monitor.");
    const id = /^\d+$/.test(value) ? Number(value) : null;
    const monitors = await db.monitors.findMany({
        where: { userId },
        select: MONITOR_SUMMARY,
        orderBy: { id: "asc" },
    });
    const match =
        (id !== null && monitors.find((monitor) => monitor.id === id)) ||
        monitors.find(
            (monitor) => monitor.name.toLowerCase() === value.toLowerCase(),
        );
    if (!match) throw new BotError(`No monitor called "${value}".`);
    return match;
}

function publicMonitor(monitor: Awaited<ReturnType<typeof findMonitor>>) {
    const { discord_webhook, ...rest } = monitor;
    // Webhook links are secrets: say only whether one is set.
    return { ...rest, has_webhook: Boolean(discord_webhook) };
}

async function latestRuns(monitorIds: number[]) {
    const runs = await Promise.all(
        monitorIds.map((id) =>
            db.monitor_runs.findFirst({
                where: { monitor_id: id },
                orderBy: { checked_at: "desc" },
                select: {
                    monitor_id: true,
                    status: true,
                    status_code: true,
                    error_message: true,
                    checked_at: true,
                },
            }),
        ),
    );
    return Object.fromEntries(
        runs.filter(Boolean).map((run) => [run!.monitor_id, run]),
    );
}

async function list(userId: string) {
    const monitors = await db.monitors.findMany({
        where: { userId },
        select: MONITOR_SUMMARY,
        orderBy: { id: "asc" },
    });
    const runs = await latestRuns(monitors.map((monitor) => monitor.id));
    return {
        monitors: monitors.map((monitor) => ({
            ...publicMonitor(monitor),
            last_run: runs[monitor.id] ?? null,
        })),
    };
}

async function status(userId: string) {
    const { monitors } = await list(userId);
    const since = new Date(Date.now() - 60 * 60 * 1000);
    const ids = monitors.map((monitor) => monitor.id);
    const [foundLastHour, failedLastHour] = ids.length
        ? await Promise.all([
              db.items.count({
                  where: { monitor_id: { in: ids }, found_at: { gte: since } },
              }),
              db.monitor_runs.count({
                  where: {
                      monitor_id: { in: ids },
                      checked_at: { gte: since },
                      status: { not: "success" },
                  },
              }),
          ])
        : [0, 0];
    return {
        monitors,
        found_last_hour: foundLastHour,
        failed_last_hour: failedLastHour,
    };
}

async function show(userId: string, args: Args) {
    const monitor = await findMonitor(userId, args.monitor);
    const runs = await latestRuns([monitor.id]);
    const recentErrors = await db.monitor_runs.findMany({
        where: { monitor_id: monitor.id, status: { not: "success" } },
        orderBy: { checked_at: "desc" },
        take: 3,
        select: { status_code: true, error_message: true, checked_at: true },
    });
    return {
        monitor: {
            ...publicMonitor(monitor),
            last_run: runs[monitor.id] ?? null,
            recent_errors: recentErrors,
        },
    };
}

async function feed(userId: string, args: Args) {
    const count = Math.min(
        Math.max(Math.trunc(Number(args.count) || 5), 1),
        10,
    );
    const where = args.monitor
        ? { monitor_id: (await findMonitor(userId, args.monitor)).id }
        : { monitors: { userId } };
    const items = await db.items.findMany({
        where,
        orderBy: { found_at: "desc" },
        take: count,
        select: {
            title: true,
            price: true,
            total_price: true,
            size: true,
            location: true,
            url: true,
            found_at: true,
            monitors: { select: { name: true } },
        },
    });
    return {
        items: items.map(({ monitors, ...item }) => ({
            ...item,
            monitor: monitors.name,
        })),
    };
}

/** Pause or resume, with the same checks as the dashboard's switch. */
async function setRunning(userId: string, args: Args, running: boolean) {
    const monitor = await findMonitor(userId, args.monitor);
    if (monitor.status === "maintenance_paused") {
        throw new BotError("This monitor is paused for maintenance.");
    }
    await withMonitorActivationLock(userId, async (tx) => {
        const existing = await tx.monitors.findFirst({
            where: { id: monitor.id, userId },
            select: { demo_expires_at: true, proxy_source: true },
        });
        if (!existing) throw new BotError("Monitor not found.");
        if (running) {
            const feature =
                existing.proxy_source === "free"
                    ? "free_proxy_pool"
                    : existing.proxy_source === "group"
                      ? "proxy_groups"
                      : null;
            if (feature) {
                const access = await getFeatureAccessForUser(
                    feature,
                    userId,
                    tx,
                );
                if (!access.allowed) {
                    throw new BotError(
                        "This monitor uses a feature that is not available for your role.",
                    );
                }
            }
            const state = await getMonitorActivationState(
                userId,
                existing.proxy_source,
                tx,
            );
            if (!state.canActivate) {
                throw new BotError(
                    monitorActivationErrorMessage(state, existing.proxy_source),
                );
            }
        }
        await tx.monitors.update({
            where: { id: monitor.id, userId },
            data: {
                status: running ? "active" : "paused",
                ...(running && existing.demo_expires_at
                    ? { demo_expires_at: getNextDemoMonitorExpiry() }
                    : {}),
            },
        });
    });
    refresh(monitor.id);
    return {
        monitor: {
            id: monitor.id,
            name: monitor.name,
            status: running ? "active" : "paused",
        },
    };
}

/** Search filters from a Vinted search link, checked like the dashboard's import. */
async function filtersFromLink(link: string) {
    const parsed = parseVintedSearchUrl(link);
    if (!parsed.ok) throw new BotError(parsed.error);
    const value = parsed.value;
    const query = normalizeMonitorQuery(value.query);
    const queryError = getMonitorQueryValidationError(query);
    if (queryError) throw new BotError(queryError);
    // Prices are whole euros: round outwards so the monitor never covers less.
    const priceMin = value.priceMin ? Math.floor(Number(value.priceMin)) : null;
    const priceMax = value.priceMax ? Math.ceil(Number(value.priceMax)) : null;
    const priceError = getMonitorPriceRangeValidationError(priceMin, priceMax);
    if (priceError) throw new BotError(priceError);
    const sizes = await normalizeSizeIdsForRegion(
        value.sizeIds.join(","),
        value.region,
    );
    if (!sizes.ok) throw new BotError(sizes.message);
    const joined = (ids: string[]) => (ids.length ? ids.join(",") : null);
    return {
        region: value.region,
        query,
        price_min: priceMin,
        price_max: priceMax,
        size_id: sizes.value,
        catalog_ids: joined(value.catalogIds),
        brand_ids: joined(value.brandIds),
        color_ids: joined(value.colorIds),
        status_ids: joined(value.statusIds),
        video_game_platform_ids: joined(value.videoGamePlatformIds),
        vinted_extra_params: value.extraParams || null,
    };
}

function checkedWebhook(value: unknown) {
    const url = text(value, 500);
    if (!url) return undefined;
    if (url.toLowerCase() === "none") return null;
    if (!isValidDiscordWebhook(url)) {
        throw new BotError("That is not a Discord webhook link.");
    }
    return url;
}

function checkedName(value: unknown) {
    const name = text(value, 300);
    if (name.length > 255) throw new BotError("The name is too long.");
    return name;
}

async function add(userId: string, args: Args) {
    const link = text(args.link, 12_000);
    if (!link) throw new BotError("Paste a Vinted search link.");
    const filters = await filtersFromLink(link);
    const name = checkedName(args.name) || filters.query || "Vinted search";
    if (
        await db.monitors.findFirst({
            where: { userId, name: { equals: name, mode: "insensitive" } },
            select: { id: true },
        })
    ) {
        throw new BotError(`You already have a monitor called "${name}".`);
    }

    // A new monitor uses the same proxy setting and webhook as your newest
    // monitor, so Discord never has to ask about proxies.
    const template = await db.monitors.findFirst({
        where: { userId },
        orderBy: { id: "desc" },
        select: {
            proxy_source: true,
            proxy_group_id: true,
            discord_webhook: true,
        },
    });
    const user = await db.user.findUnique({
        where: { id: userId },
        select: { role: true },
    });
    let proxySource = template?.proxy_source ?? null;
    let proxyGroupId = template?.proxy_group_id ?? null;
    if (!proxySource) {
        if (user?.role !== "admin" && user?.role !== "premium") {
            throw new BotError(
                "Create your first monitor on the dashboard, so it knows which proxy setting to use.",
            );
        }
        proxySource = "server";
    }
    if (proxySource === "group") {
        const group = proxyGroupId
            ? await db.proxy_groups.findFirst({
                  where: { id: proxyGroupId, userId },
                  select: { id: true },
              })
            : null;
        if (!group) {
            throw new BotError(
                "Your newest monitor's proxy group no longer exists. Create this monitor on the dashboard.",
            );
        }
    } else {
        proxyGroupId = null;
    }

    const webhook = checkedWebhook(args.webhook);
    const discordWebhook =
        webhook === undefined ? (template?.discord_webhook ?? null) : webhook;
    const queryDelayMs = normalizeQueryDelayMs(args.speed_ms ?? undefined);
    const irelandOnly = optionalBoolean(args.ireland_only) ?? false;

    const created = await withMonitorActivationLock(userId, async (tx) => {
        const state = await getMonitorActivationState(userId, proxySource, tx);
        if (state.maintenanceEnabled && user?.role !== "admin") {
            throw new BotError(
                "Monitor creation is paused while Vintrack is undergoing maintenance.",
            );
        }
        await touchDashboardActivity(tx, userId);
        const monitor = await tx.monitors.create({
            data: {
                userId,
                name,
                ...filters,
                query_delay_ms: queryDelayMs,
                quiet_hours_timezone: DEFAULT_QUIET_HOURS_TIMEZONE,
                allowed_countries: irelandOnly ? "ie" : null,
                discord_webhook: discordWebhook,
                webhook_active: Boolean(discordWebhook),
                proxy_source: proxySource,
                proxy_group_id: proxyGroupId,
                status: state.canActivate ? "active" : "paused",
            },
            select: { id: true, name: true, status: true },
        });
        await rememberDiscordWebhook(tx, userId, discordWebhook, name);
        return monitor;
    });
    refresh(created.id);
    return { monitor: { ...created, has_webhook: Boolean(discordWebhook) } };
}

async function edit(userId: string, args: Args) {
    const monitor = await findMonitor(userId, args.monitor);
    const data: Record<string, unknown> = {};
    const changed: string[] = [];

    const name = checkedName(args.name);
    if (name) {
        data.name = name;
        changed.push("name");
    }
    const link = text(args.link, 12_000);
    if (link) {
        const filters = await filtersFromLink(link);
        if (filters.region !== monitor.region) {
            throw new BotError(
                "That link is for another Vinted country. Add it as a new monitor instead.",
            );
        }
        Object.assign(data, filters);
        changed.push("search link");
    }
    if (args.speed_ms !== undefined && args.speed_ms !== null) {
        data.query_delay_ms = normalizeQueryDelayMs(args.speed_ms);
        changed.push("speed");
    }

    // 0 removes a price limit.
    const minPrice = optionalNumber(args.min_price);
    const maxPrice = optionalNumber(args.max_price);
    if (minPrice !== undefined) {
        data.price_min = minPrice && minPrice > 0 ? Math.floor(minPrice) : null;
        changed.push("minimum price");
    }
    if (maxPrice !== undefined) {
        data.price_max = maxPrice && maxPrice > 0 ? Math.ceil(maxPrice) : null;
        changed.push("maximum price");
    }
    const finalMin = (
        "price_min" in data ? data.price_min : monitor.price_min
    ) as number | null;
    const finalMax = (
        "price_max" in data ? data.price_max : monitor.price_max
    ) as number | null;
    const priceError = getMonitorPriceRangeValidationError(finalMin, finalMax);
    if (priceError) throw new BotError(priceError);

    const skipWords = text(args.skip_words, 10_000);
    if (skipWords) {
        const normalized =
            skipWords.toLowerCase() === "none"
                ? null
                : normalizeMonitorAntiKeywords(skipWords);
        const error = normalized
            ? getMonitorAntiKeywordsValidationError(normalized)
            : null;
        if (error) throw new BotError(error);
        data.anti_keywords = normalized || null;
        changed.push("skip words");
    }
    // Adds to the list, so one brand can be ignored without retyping the rest.
    const ignoreBrands = text(args.ignore_brands, 10_000);
    const unignoreBrands = text(args.unignore_brands, 10_000);
    if (ignoreBrands || unignoreBrands) {
        const normalized = changeIgnoredBrands(
            monitor.ignored_brands,
            ignoreBrands,
            unignoreBrands,
        );
        const error = getIgnoredBrandsValidationError(normalized);
        if (error) throw new BotError(error);
        data.ignored_brands = normalized;
        changed.push("ignored brands");
    }
    const irelandOnly = optionalBoolean(args.ireland_only);
    if (irelandOnly !== undefined) {
        data.allowed_countries = irelandOnly ? "ie" : null;
        changed.push("Irish sellers only");
    }
    const alerts = optionalBoolean(args.alerts);
    if (alerts !== undefined) {
        data.notifications_enabled = alerts;
        changed.push("alerts");
    }
    const webhook = checkedWebhook(args.webhook);
    if (webhook !== undefined) {
        data.discord_webhook = webhook;
        data.webhook_active = Boolean(webhook);
        changed.push("webhook");
    }
    if (!changed.length)
        throw new BotError("Choose at least one thing to change.");

    if (data.name) {
        const clash = await db.monitors.findFirst({
            where: {
                userId,
                id: { not: monitor.id },
                name: { equals: data.name as string, mode: "insensitive" },
            },
            select: { id: true },
        });
        if (clash)
            throw new BotError(
                `You already have a monitor called "${data.name}".`,
            );
    }

    await db.$transaction(async (tx) => {
        await tx.monitors.update({ where: { id: monitor.id, userId }, data });
        if (webhook) {
            await rememberDiscordWebhook(
                tx,
                userId,
                webhook,
                (data.name as string) || monitor.name,
            );
        }
        await touchDashboardActivity(tx, userId);
    });
    refresh(monitor.id);
    return {
        monitor: {
            id: monitor.id,
            name: (data.name as string) || monitor.name,
        },
        changed,
    };
}

async function remove(userId: string, args: Args) {
    const monitor = await findMonitor(userId, args.monitor);
    if (args.confirm !== true) {
        throw new BotError("Set confirm to True to delete the monitor.");
    }
    await db.monitors.deleteMany({ where: { id: monitor.id, userId } });
    refresh(monitor.id);
    return { monitor: { id: monitor.id, name: monitor.name } };
}

async function autocomplete(userId: string, args: Args) {
    const typed = text(args.query, 100).toLowerCase();
    const monitors = await db.monitors.findMany({
        where: { userId },
        select: { id: true, name: true, status: true },
        orderBy: { id: "asc" },
    });
    return {
        choices: monitors
            .filter((monitor) => monitor.name.toLowerCase().includes(typed))
            .slice(0, 25)
            .map((monitor) => ({
                name: monitor.name.slice(0, 100),
                value: String(monitor.id),
            })),
    };
}

function refresh(id: number) {
    try {
        revalidatePath("/dashboard");
        revalidatePath(`/monitors/${id}`);
    } catch {
        // Nothing is cached to refresh outside a request.
    }
}

const ACTIONS: Record<
    string,
    (userId: string, args: Args) => Promise<unknown>
> = {
    status: (userId) => status(userId),
    list: (userId) => list(userId),
    show,
    feed,
    pause: (userId, args) => setRunning(userId, args, false),
    resume: (userId, args) => setRunning(userId, args, true),
    add,
    edit,
    delete: remove,
    autocomplete,
};

export async function runDiscordBotAction(
    discordUserId: string,
    action: string,
    args: Args,
) {
    const handler = ACTIONS[action];
    if (!handler) throw new BotError("Unknown command.");
    const userId = await memberForDiscordUser(discordUserId);
    if (!userId) {
        throw new BotError(
            "Sign in to the Vintrack dashboard with this Discord account first.",
        );
    }
    return handler(userId, args);
}
