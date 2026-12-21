// Discord control bot: /monitor commands that work like the dashboard.
// It only answers Discord accounts that sign in to this Vintrack, and only
// for their own monitors. Replies are visible to the person who asked.
import {
    Client,
    Events,
    GatewayIntentBits,
    MessageFlags,
    REST,
    Routes,
} from "discord.js";
import {
    argsFromOptions,
    COMMANDS,
    fitMessage,
    formatResult,
    HELP,
} from "./discord-bot-commands.mjs";

const token = process.env.DISCORD_BOT_TOKEN?.trim() ?? "";
const secret = process.env.DISCORD_BOT_SECRET?.trim() ?? "";
const guildId = process.env.DISCORD_BOT_GUILD_ID?.trim() ?? "";
const endpoint =
    process.env.DISCORD_BOT_API_URL?.trim() ||
    "http://control-center:3000/api/internal/discord-bot";
const allowed = new Set(
    (
        process.env.DISCORD_BOT_ALLOWED_USER_IDS ||
        process.env.AUTH_ALLOWED_DISCORD_IDS ||
        ""
    )
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean),
);

function log(message, extra) {
    console.log(`[discord-bot] ${message}`, extra ?? "");
}

if (!token || secret.length < 32) {
    // Not set up: stay idle instead of restarting over and over.
    log(
        "not configured: set DISCORD_BOT_TOKEN and a DISCORD_BOT_SECRET of at least 32 characters",
    );
    setInterval(() => {}, 1 << 30);
} else {
    await start();
}

async function callDashboard(discordUserId, action, args) {
    const response = await fetch(endpoint, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${secret}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ discordUserId, action, args }),
        signal: AbortSignal.timeout(20_000),
    });
    if (response.status === 401)
        throw new Error("The bot and dashboard secrets do not match.");
    const body = await response.json().catch(() => null);
    if (!body)
        throw new Error(`The dashboard answered HTTP ${response.status}.`);
    return body;
}

async function start() {
    const client = new Client({ intents: [GatewayIntentBits.Guilds] });

    client.once(Events.ClientReady, (ready) => {
        log(`signed in as ${ready.user.tag}`);
        const rest = new REST().setToken(token);
        const route = guildId
            ? Routes.applicationGuildCommands(ready.application.id, guildId)
            : Routes.applicationCommands(ready.application.id);
        // Keep trying until the commands are registered, so inviting the bot
        // or fixing the server ID later works without a restart.
        const register = async () => {
            try {
                await rest.put(route, { body: COMMANDS });
                log(
                    `ready: /monitor commands registered`,
                    guildId ? "(in your server)" : "(in every server)",
                );
            } catch (error) {
                const hint = /Missing Access|Unknown Guild/i.test(
                    String(error?.message),
                )
                    ? " - add the bot to the server with the applications.commands scope, and check DISCORD_BOT_GUILD_ID"
                    : "";
                log(
                    `could not register commands, retrying in 1 minute: ${error?.message ?? error}${hint}`,
                );
                setTimeout(register, 60_000);
            }
        };
        register();
    });

    client.on(Events.InteractionCreate, async (interaction) => {
        if (interaction.isAutocomplete()) {
            if (allowed.size && !allowed.has(interaction.user.id))
                return interaction.respond([]);
            try {
                const focused = interaction.options.getFocused();
                const body = await callDashboard(
                    interaction.user.id,
                    "autocomplete",
                    { query: focused },
                );
                await interaction.respond(body.ok ? body.result.choices : []);
            } catch {
                await interaction.respond([]).catch(() => {});
            }
            return;
        }
        if (
            !interaction.isChatInputCommand() ||
            interaction.commandName !== "monitor"
        )
            return;

        const action = interaction.options.getSubcommand();
        if (allowed.size && !allowed.has(interaction.user.id)) {
            await interaction.reply({
                content: "You can't use this bot.",
                flags: MessageFlags.Ephemeral,
            });
            return;
        }
        if (action === "help") {
            await interaction.reply({
                content: HELP,
                flags: MessageFlags.Ephemeral,
            });
            return;
        }

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        let content;
        try {
            const options = interaction.options.data[0]?.options ?? [];
            const body = await callDashboard(
                interaction.user.id,
                action,
                argsFromOptions(options),
            );
            content = body.ok
                ? formatResult(action, body.result)
                : `⚠️ ${body.message}`;
        } catch (error) {
            log(
                `${action} failed`,
                error instanceof Error ? error.message : error,
            );
            content =
                "⚠️ The dashboard could not be reached. Try again in a minute.";
        }
        await interaction
            .editReply({
                content: fitMessage(content),
                allowedMentions: { parse: [] },
            })
            .catch((error) => log("reply failed", error.message));
    });

    client.on(Events.Error, (error) => log("client error", error.message));
    await client.login(token);
}
