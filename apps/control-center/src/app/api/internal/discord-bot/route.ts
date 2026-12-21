import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { BotError, runDiscordBotAction } from "@/lib/discord-bot.server";

// Only the Discord control bot calls this, from inside the Docker network,
// with the shared DISCORD_BOT_SECRET.
function authorized(authorization: string | null, secret: string | undefined) {
    if (!secret || secret.length < 32 || !authorization) return false;
    const expected = Buffer.from(`Bearer ${secret}`);
    const actual = Buffer.from(authorization);
    return (
        expected.length === actual.length && timingSafeEqual(expected, actual)
    );
}

export async function POST(request: Request) {
    const secret = process.env.DISCORD_BOT_SECRET?.trim();
    if (!authorized(request.headers.get("authorization"), secret)) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    let body: { discordUserId?: unknown; action?: unknown; args?: unknown };
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }
    const discordUserId =
        typeof body.discordUserId === "string" ? body.discordUserId : "";
    const action = typeof body.action === "string" ? body.action : "";
    const args =
        body.args && typeof body.args === "object" && !Array.isArray(body.args)
            ? (body.args as Record<string, unknown>)
            : {};
    try {
        const result = await runDiscordBotAction(discordUserId, action, args);
        return NextResponse.json({ ok: true, result });
    } catch (error) {
        if (error instanceof BotError) {
            return NextResponse.json({ ok: false, message: error.message });
        }
        if (
            error instanceof Error &&
            /limit|maintenance|not available/i.test(error.message)
        ) {
            // Messages from Vintrack's own monitor checks are written for members.
            return NextResponse.json({ ok: false, message: error.message });
        }
        console.error("[discord-bot] action failed", action, error);
        return NextResponse.json(
            {
                ok: false,
                message: "Something went wrong. Check the dashboard.",
            },
            { status: 500 },
        );
    }
}
