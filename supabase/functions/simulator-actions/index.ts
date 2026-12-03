import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  const authorization = req.headers.get("Authorization") ?? "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token) return reply({ error: "Please sign in and try again." }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) {
    console.error("simulator-actions: missing server configuration");
    return reply({ error: "Simulator service is temporarily unavailable. Backend configuration is incomplete." }, 500);
  }

  // The function validates the user token itself. Gateway JWT verification is disabled
  // because this project issues ES256 signing-key tokens; this is not anonymous access.
  const authClient = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: authData, error: authError } = await authClient.auth.getUser(token);
  if (authError || !authData.user) {
    return reply({ error: "Your session could not be verified. Sign out and sign in again." }, 401);
  }

  const adminClient = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    const userId = authData.user.id;
    const { data: profile, error: profileError } = await adminClient
      .from("profiles").select("role").eq("id", userId).maybeSingle();
    if (profileError) {
      console.error("simulator-actions profile lookup:", profileError.message);
      return reply({ error: "Unable to verify your simulator permissions." }, 500);
    }
    if (!profile) return reply({ error: "Your simulator profile is not ready." }, 403);

    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? "");

    if (action === "mark_welcome_seen") {
      const { data, error } = await adminClient.rpc("mark_welcome_seen", { p_user_id: userId });
      if (error) return reply({ error: error.message }, 400);
      return reply({ success: Boolean(data) });
    }

    if (action === "admin_set_pin") {
      if (profile.role !== "admin") return reply({ error: "Administrator access required." }, 403);
      const targetId = String(body.customer_id ?? "");
      const pin = String(body.pin ?? "");
      if (!targetId) return reply({ error: "Choose a customer first." }, 400);
      if (!/^[0-9]{4,6}$/.test(pin)) return reply({ error: "Simulator PIN must contain 4 to 6 digits." }, 400);
      const { data: target, error: targetError } = await adminClient
        .from("profiles").select("id,role").eq("id", targetId).maybeSingle();
      if (targetError) return reply({ error: targetError.message }, 400);
      if (!target || target.role !== "customer") return reply({ error: "Customer profile not found." }, 404);
      const { data, error } = await adminClient.rpc("set_demo_pin", { p_user_id: targetId, p_pin: pin });
      if (error) return reply({ error: error.message }, 400);
      const { error: auditError } = await adminClient.from("activity_logs").insert({
        admin_id: userId,
        action: "simulator_pin_issued",
        target_user_id: targetId,
        details: { simulator_only: true, pin_value_logged: false },
      });
      if (auditError) console.error("PIN issued but audit entry failed:", auditError.message);
      return reply({ success: Boolean(data), customer_id: targetId });
    }

    if (action === "verify_transfer_pin") {
      if (profile.role !== "customer") return reply({ error: "Customer access required." }, 403);
      const pin = String(body.pin ?? "");
      if (!/^[0-9]{4,6}$/.test(pin)) return reply({ error: "Enter the 4–6 digit administrator-issued passcode." }, 400);
      const { data: account, error: accountError } = await adminClient
        .from("demo_accounts").select("transfer_approved,account_status").eq("user_id", userId).maybeSingle();
      if (accountError) return reply({ error: "Unable to verify transfer access." }, 500);
      if (!account?.transfer_approved || String(account.account_status ?? "ACTIVE").toUpperCase() !== "ACTIVE") {
        return reply({ error: "Transfer access is not enabled for this simulator account." }, 403);
      }
      const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
      const { count: failedCount, error: countError } = await adminClient
        .from("activity_logs").select("id", { count: "exact", head: true })
        .eq("target_user_id", userId).eq("action", "simulator_pin_failed").gte("created_at", since);
      if (countError) return reply({ error: "Unable to verify passcode attempts right now." }, 500);
      if ((failedCount ?? 0) >= 5) return reply({ error: "Too many incorrect passcode attempts. Please wait 15 minutes before trying again." }, 429);
      const { data, error } = await adminClient.rpc("verify_demo_pin", { p_user_id: userId, p_pin: pin });
      if (error) return reply({ error: "Passcode verification is temporarily unavailable." }, 500);
      if (!data?.valid) {
        const { error: auditError } = await adminClient.from("activity_logs").insert({
          target_user_id: userId, action: "simulator_pin_failed", details: { simulator_only: true }
        });
        if (auditError) console.error("Failed passcode attempt audit failed:", auditError.message);
        return reply({ valid: false });
      }
      return reply({ valid: true, notice: data.notice ?? null });
    }

    if (action === "simulate_transfer") {
      if (profile.role !== "customer") return reply({ error: "Customer access required." }, 403);
      const { data, error } = await adminClient.rpc("simulate_transfer", {
        p_user_id: userId,
        p_amount: Number(body.amount),
        p_description: String(body.description ?? "").trim(),
        p_demo_pin: String(body.pin ?? ""),
      });
      if (error) return reply({ error: error.message }, 400);
      return reply(data);
    }

    if (action === "admin_adjust_balance") {
      if (profile.role !== "admin") return reply({ error: "Administrator access required." }, 403);
      const { data, error } = await adminClient.rpc("admin_adjust_balance", {
        p_admin_id: userId,
        p_customer_id: String(body.customer_id ?? ""),
        p_amount: Number(body.amount),
        p_direction: String(body.direction ?? ""),
        p_description: String(body.description ?? "").trim(),
      });
      if (error) return reply({ error: error.message }, 400);
      return reply(data);
    }

    if (action === "admin_record_transaction") {
      if (profile.role !== "admin") return reply({ error: "Administrator access required." }, 403);
      const customerId = String(body.customer_id ?? "");
      const amount = Number(body.amount);
      const direction = String(body.direction ?? "");
      const description = String(body.description ?? "").trim();
      const sourceMode = String(body.source_mode ?? "management");
      const senderName = sourceMode === "management" ? "Management" : String(body.sender_name ?? "").trim();
      const occurredAt = String(body.occurred_at ?? "");
      if (!customerId) return reply({ error: "Choose a customer first." }, 400);
      if (!Number.isFinite(amount) || amount <= 0) return reply({ error: "Enter a valid amount." }, 400);
      if (!["in", "out"].includes(direction)) return reply({ error: "Choose incoming or outgoing." }, 400);
      if (!description || description.length > 160) return reply({ error: "Enter a transaction description." }, 400);
      if (!senderName || senderName.length > 100) return reply({ error: "Enter a valid source or sender name." }, 400);
      const parsedDate = new Date(occurredAt);
      if (!occurredAt || Number.isNaN(parsedDate.getTime())) return reply({ error: "Choose a valid transaction date and time." }, 400);
      const { data, error } = await adminClient.rpc("admin_record_transaction", {
        p_admin_id: userId,
        p_customer_id: customerId,
        p_amount: amount,
        p_direction: direction,
        p_description: description,
        p_sender_name: senderName,
        p_occurred_at: parsedDate.toISOString(),
      });
      if (error) return reply({ error: error.message }, 400);
      return reply(data);
    }

    if (action === "mark_notification_read") {
      const notificationId = String(body.notification_id ?? "");
      const { data, error } = await adminClient.rpc("mark_notification_read", {
        p_user_id: userId,
        p_notification_id: notificationId,
      });
      if (error) return reply({ error: error.message }, 400);
      return reply({ success: Boolean(data) });
    }

    return reply({ error: "Unknown simulator action." }, 400);
  } catch (error) {
    console.error("simulator-actions failed:", error instanceof Error ? error.message : "unknown error");
    return reply({ error: "The requested simulator action could not be completed." }, 500);
  }
});
