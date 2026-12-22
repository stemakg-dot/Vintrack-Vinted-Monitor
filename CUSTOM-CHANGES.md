# Changes in this copy of Vintrack

This copy is set up for one person in Ireland. It differs from upstream in these ways.

## Ireland by default

- New monitors use Vinted Ireland (`ie`) and Irish time (Europe/Dublin).
- Prices show as €12.00 instead of 12.00 EUR, in Discord and on the dashboard.

## Seller country

- Every alert shows the seller's country. If Vinted doesn't say, the alert shows ❔ Unknown.
- The country filter matches the exact country code, so `ie` only means Ireland.
- When a monitor only allows some countries and the seller's country is still unknown
  after the retries, the alert is sent marked ❔ Unknown rather than dropped.
- Alerts show when the listing was uploaded ("Listed"), taken from the main photo's upload time.

## Ignored brands

- Each monitor can skip listings from chosen brands: **Ignore Brands** on the monitor form,
  or `ignore_brands` / `unignore_brands` on `/monitor edit`.
- Whole brand names are compared, ignoring capitals, accents and punctuation. Listings without a brand are kept.

## Lighter for one person

- Redis keeps at most 128 MB (`REDIS_MAXMEMORY`), in a 192 MB container.
- The worker uses fewer parallel workers. Raise them in `.env` if you run many monitors:
  - `ALERT_WORKERS=4`
  - `ALERT_DELIVERY_WORKERS=4`
  - `ENRICHMENT_WORKERS=8`
  - `SELLER_CLIENT_POOL_SIZE=4`
- The GitHub rewards scheduler only starts with `--profile github-rewards`.
- Found listings older than 60 days are deleted (`ITEM_RETENTION_DAYS`; `0` keeps them forever).

## Discord control bot

`/monitor` commands that do what the dashboard does. Each person can only change their own monitors.
The bot only answers Discord accounts that sign in to this Vintrack. Replies are only visible to the person who asked.

| Command | What it does |
| --- | --- |
| `/monitor status` | How many monitors are running, new listings and failed checks in the last hour |
| `/monitor list` | Every monitor with its price, speed and countries |
| `/monitor show` | One monitor's settings, last check and recent errors |
| `/monitor feed` | The newest listings found, for all monitors or one |
| `/monitor pause`, `/monitor resume` | Stop or start a monitor, with the dashboard's limits |
| `/monitor add` | A new monitor from a Vinted search link |
| `/monitor edit` | Change the name, search link, speed, prices, skip words, ignored brands, Irish sellers only, alerts or webhook |
| `/monitor delete` | Delete a monitor; needs `confirm: True` |

`/monitor add` copies the proxy setting from your newest monitor. If that monitor has a webhook, it copies that too. Make your first monitor on the dashboard.

Webhook links are never shown in replies.

### Setting it up

1. Open your app at discord.com/developers/applications. The one you use to sign in is fine.
2. Go to **Bot**, then **Reset Token**. Put the token in `.env` as `DISCORD_BOT_TOKEN`.
3. Go to **OAuth2**, then **URL Generator**. Tick `bot` and `applications.commands`, open the link, and add the bot to your server.
4. In `.env`, set:
   - `DISCORD_BOT_SECRET` to the output of `openssl rand -hex 32`
   - `DISCORD_BOT_GUILD_ID` to your server's ID
5. Run `docker compose up -d`.

## Updating

`make update` always builds these images from this copy's source, under local image names. The published upstream images never replace your changes.
