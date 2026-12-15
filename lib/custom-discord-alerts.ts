import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { discordSafe } from "@/lib/discord";

// Server-only. A Discord alert for every new custom request (from the public
// intake link or the Chatter Portal - both go through createCustomRequest),
// so a manager makes sure the creator knows about it. The team reacts ✅ on
// the alert once she's been told. Until then, a follow-up is posted every 12
// hours while the custom is still outstanding.
//
// Posts to its own channel (🎁custom-alerts) through that channel's webhook,
// set in Vercel as DISCORD_CUSTOM_ALERTS_WEBHOOK_URL. A webhook can read back
// the messages it posted, including their reactions, so no Discord bot is
// needed to see the tick.

const CHAT_TEAM_TIME_ZONE = "Asia/Manila";
const REMINDER_EVERY_MS = 12 * 60 * 60 * 1000;
const TICKS = new Set(["✅", "✔️", "✔", "☑️", "☑"]);

type Webhook = { id: string; token: string };

function webhook(): Webhook | null {
  const url = process.env.DISCORD_CUSTOM_ALERTS_WEBHOOK_URL;
  const m = url?.match(/\/webhooks\/(\d+)\/([^/?]+)/);
  return m ? { id: m[1], token: m[2] } : null;
}

function webhookUrl(w: Webhook, path = "") {
  return `https://discord.com/api/v10/webhooks/${w.id}/${w.token}${path}`;
}

async function post(content: string): Promise<{ id: string; channel_id: string } | null> {
  const w = webhook();
  if (!w) {
    console.warn("Discord isn't set up (no DISCORD_CUSTOM_ALERTS_WEBHOOK_URL) - skipping custom alert.");
    return null;
  }
  const res = await fetch(webhookUrl(w, "?wait=true"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "Custom Requests",
      content: content.slice(0, 2000),
      allowed_mentions: { parse: ["everyone"] },
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    console.error("Discord custom alert failed:", res.status, await res.text().catch(() => ""));
    return null;
  }
  const msg = (await res.json()) as { id: string; channel_id: string };
  return { id: msg.id, channel_id: msg.channel_id };
}

// true/false = ticked or not. "gone" = the message was deleted, or was posted
// by a different webhook so can't be read. null = couldn't check right now.
async function hasTick(messageId: string): Promise<boolean | "gone" | null> {
  const w = webhook();
  if (!w) return null;
  const res = await fetch(webhookUrl(w, `/messages/${messageId}`), { signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!res) return null;
  if (res.status === 404) return "gone";
  if (!res.ok) return null;
  const msg = (await res.json()) as { reactions?: { emoji?: { name?: string | null } }[] };
  return (msg.reactions ?? []).some((r) => TICKS.has(r.emoji?.name ?? ""));
}

let guildIdCache: string | null | undefined;
async function messageLink(channelId: string | null, messageId: string): Promise<string | null> {
  if (!channelId) return null;
  if (guildIdCache === undefined) {
    const w = webhook();
    guildIdCache = null;
    if (w) {
      const res = await fetch(webhookUrl(w), { signal: AbortSignal.timeout(8000) }).catch(() => null);
      if (res?.ok) guildIdCache = ((await res.json()) as { guild_id?: string }).guild_id ?? null;
    }
  }
  return guildIdCache ? `https://discord.com/channels/${guildIdCache}/${channelId}/${messageId}` : null;
}

function manilaDate(iso: string): string {
  return (
    new Date(iso).toLocaleString("en-US", {
      timeZone: CHAT_TEAM_TIME_ZONE,
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }) + " (Manila time)"
  );
}

type CustomInfo = {
  creatorName: string;
  fan: string;
  createdAt: string;
};

function fanLabel(subName: string | null, subUsername: string | null): string {
  const name = subName?.trim();
  const user = subUsername?.trim().replace(/^@+/, "");
  if (name && user) return `${discordSafe(name)} (${discordSafe(user)})`;
  return discordSafe(name || user || "not given");
}

async function loadCustom(admin: SupabaseClient, customId: string): Promise<(CustomInfo & { status: string }) | null> {
  const { data: c } = await admin
    .from("outstanding_customs")
    .select("creator_id, sub_name, sub_username, requested_at, created_at, status")
    .eq("id", customId)
    .maybeSingle();
  if (!c) return null;
  const { data: creator } = await admin.from("creators").select("name").eq("id", c.creator_id).maybeSingle();
  return {
    creatorName: discordSafe((creator?.name as string | undefined) ?? "A creator"),
    fan: fanLabel(c.sub_name as string | null, c.sub_username as string | null),
    createdAt: (c.requested_at ?? c.created_at) as string,
    status: c.status as string,
  };
}

// Called right after a custom is saved. Best-effort: never fails the save.
export async function announceNewCustom(customId: string): Promise<void> {
  try {
    const admin = createAdminClient();
    const info = await loadCustom(admin, customId);
    if (!info) return;
    const msg = await post(
      [
        `@everyone 🎬 **New custom request for ${info.creatorName}**`,
        `**Fan:** ${info.fan}`,
        `**Created:** ${manilaDate(info.createdAt)}`,
        `Managers: let ${info.creatorName} know, then react ✅ to this message.`,
      ].join("\n")
    );
    if (!msg) return;
    const { error } = await admin
      .from("custom_discord_alerts")
      .insert({ custom_id: customId, message_id: msg.id, channel_id: msg.channel_id });
    if (error) console.error("Couldn't save custom Discord alert:", error);
  } catch (err) {
    console.error("Custom Discord alert failed:", err);
  }
}

// Cron (every 15 minutes): for alerts with no ✅ after 12 hours, post a
// follow-up, then again every 12 hours. Stops once ticked (on the alert or a
// follow-up), or once the custom is no longer outstanding.
export async function sendCustomAlertReminders(admin: SupabaseClient): Promise<{ reminded: number; ticked: number }> {
  if (!webhook()) return { reminded: 0, ticked: 0 };
  const cutoff = new Date(Date.now() - REMINDER_EVERY_MS).toISOString();
  const { data: alerts, error } = await admin
    .from("custom_discord_alerts")
    .select("custom_id, message_id, channel_id, posted_at, last_reminder_at, last_reminder_message_id, reminder_count")
    .is("acknowledged_at", null)
    .lt("posted_at", cutoff)
    .limit(25);
  if (error) throw new Error(error.message);

  let reminded = 0;
  let ticked = 0;
  for (const a of alerts ?? []) {
    if (a.last_reminder_at && Date.parse(a.last_reminder_at as string) > Date.now() - REMINDER_EVERY_MS) continue;

    const info = await loadCustom(admin, a.custom_id as string);
    // Custom gone, or already uploaded / sent: nothing left to chase.
    if (!info || (info.status !== "outstanding" && info.status !== "to_do_later")) {
      await admin
        .from("custom_discord_alerts")
        .update({ acknowledged_at: new Date().toISOString() })
        .eq("custom_id", a.custom_id);
      continue;
    }

    const onAlert = await hasTick(a.message_id as string);
    const onReminder = a.last_reminder_message_id ? await hasTick(a.last_reminder_message_id as string) : false;
    // Deleted alert: someone has dealt with it, so stop chasing.
    if (onAlert === true || onReminder === true || onAlert === "gone") {
      await admin
        .from("custom_discord_alerts")
        .update({ acknowledged_at: new Date().toISOString() })
        .eq("custom_id", a.custom_id);
      ticked++;
      continue;
    }
    if (onAlert === null) continue; // couldn't check this time; try again next run

    const link = await messageLink(a.channel_id as string | null, a.message_id as string);
    const msg = await post(
      [
        `@everyone ⏰ **Reminder: has ${info.creatorName} been told about this custom?**`,
        `**Fan:** ${info.fan}`,
        `**Created:** ${manilaDate(info.createdAt)}`,
        `No ✅ yet. Once she knows, react ✅ to this message${link ? ` or the original: ${link}` : "."}`,
      ].join("\n")
    );
    if (!msg) continue;
    await admin
      .from("custom_discord_alerts")
      .update({
        last_reminder_at: new Date().toISOString(),
        last_reminder_message_id: msg.id,
        reminder_count: (a.reminder_count as number) + 1,
      })
      .eq("custom_id", a.custom_id);
    reminded++;
  }
  return { reminded, ticked };
}
