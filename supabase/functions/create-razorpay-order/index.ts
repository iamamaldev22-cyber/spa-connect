const corsHeaders = (origin: string | null, allowed: boolean) => ({
  "Access-Control-Allow-Origin": allowed && origin ? origin : "null",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Vary": "Origin",
});
const reply = (origin: string | null, allowed: boolean, status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(origin, allowed), "Content-Type": "application/json" } });

const baseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const razorpayKeyId = Deno.env.get("RAZORPAY_KEY_ID") ?? "";
const razorpayKeySecret = Deno.env.get("RAZORPAY_KEY_SECRET") ?? "";
const allowedOrigins = (Deno.env.get("ALLOWED_ORIGINS") ?? "").split(",").map(value => value.trim().replace(/\/$/, "")).filter(Boolean);

async function rest(path: string, init: RequestInit = {}) {
  return fetch(`${baseUrl}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
  });
}

async function hmacHex(secret: string, value: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async request => {
  const origin = request.headers.get("origin");
  const allowed = !!origin && allowedOrigins.includes(origin);
  if (request.method === "OPTIONS") return new Response(null, { status: allowed ? 204 : 403, headers: corsHeaders(origin, allowed) });
  if (!allowed) return reply(origin, false, 403, { error: "Origin is not allowed." });
  if (request.method !== "POST") return reply(origin, true, 405, { error: "Method not allowed." });
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return reply(origin, true, 401, { error: "Sign in to create a payment order." });
  if (!baseUrl || !anonKey || !serviceKey || !razorpayKeyId || !razorpayKeySecret) {
    return reply(origin, true, 503, { error: "Online payments are not configured." });
  }

  try {
    const callerResponse = await fetch(`${baseUrl}/auth/v1/user`, { headers: { apikey: anonKey, Authorization: authorization } });
    if (!callerResponse.ok) return reply(origin, true, 401, { error: "Your session is invalid or expired." });
    const caller = await callerResponse.json();
    const body = await request.json();
    const appointmentId = typeof body.appointment_id === "string" ? body.appointment_id : "";
    if (!/^[0-9a-f-]{36}$/i.test(appointmentId)) return reply(origin, true, 400, { error: "Provide a valid appointment." });

    const appointmentResponse = await rest(
      `appointments?id=eq.${encodeURIComponent(appointmentId)}&select=id,business_id,customer_id,status,services(name,price)&limit=1`,
    );
    if (!appointmentResponse.ok) throw new Error("Could not load appointment.");
    const appointments = await appointmentResponse.json();
    if (!appointments.length) return reply(origin, true, 404, { error: "Appointment not found." });
    const appointment = appointments[0];
    if (!["Pending", "Confirmed"].includes(appointment.status)) {
      return reply(origin, true, 409, { error: "Online payment is available only for pending or confirmed appointments." });
    }
    const membershipResponse = await rest(
      `business_memberships?business_id=eq.${encodeURIComponent(appointment.business_id)}&user_id=eq.${encodeURIComponent(caller.id)}&role=in.(owner,manager)&select=role&limit=1`,
    );
    if (!membershipResponse.ok) throw new Error("Could not verify payment permissions.");
    if (!(await membershipResponse.json()).length) return reply(origin, true, 403, { error: "Only an owner or manager can create a payment order." });

    const service = Array.isArray(appointment.services) ? appointment.services[0] : appointment.services;
    const amountPaise = Math.round(Number(service?.price) * 100);
    if (!Number.isSafeInteger(amountPaise) || amountPaise < 100) return reply(origin, true, 400, { error: "The appointment service price is invalid." });
    const pendingResponse = await rest(
      `payments?appointment_id=eq.${encodeURIComponent(appointment.id)}&method=eq.Razorpay&status=eq.Pending&select=id,amount,razorpay_order_id&order=created_at.desc&limit=1`,
    );
    if (!pendingResponse.ok) throw new Error("Could not check for an existing payment order.");
    const [pendingPayment] = await pendingResponse.json();
    if (pendingPayment?.razorpay_order_id) {
      return reply(origin, true, 200, {
        key_id: razorpayKeyId,
        order_id: pendingPayment.razorpay_order_id,
        amount: Math.round(Number(pendingPayment.amount) * 100),
        currency: "INR",
        payment_id: pendingPayment.id,
      });
    }

    const razorpayResponse = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${btoa(`${razorpayKeyId}:${razorpayKeySecret}`)}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: "INR",
        receipt: `spa_${appointment.id.slice(0, 29)}`,
        notes: { appointment_id: appointment.id, business_id: appointment.business_id },
      }),
    });
    const order = await razorpayResponse.json();
    if (!razorpayResponse.ok || !order.id) {
      console.error("Razorpay order creation failed.", razorpayResponse.status, order.error?.description || "Provider error");
      return reply(origin, true, 502, { error: "Payment provider could not create an order." });
    }

    const paymentResponse = await rest("payments", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        business_id: appointment.business_id,
        appointment_id: appointment.id,
        customer_id: appointment.customer_id,
        amount: Number(service.price),
        method: "Razorpay",
        status: "Pending",
        razorpay_order_id: order.id,
      }),
    });
    if (!paymentResponse.ok) {
      console.error("Razorpay order created but payment record could not be saved.", order.id, await paymentResponse.text());
      return reply(origin, true, 500, { error: "Order created but could not be recorded. Contact the business owner before retrying." });
    }
    const paymentRows = await paymentResponse.json();
    return reply(origin, true, 201, { key_id: razorpayKeyId, order_id: order.id, amount: order.amount, currency: order.currency, payment_id: paymentRows[0]?.id });
  } catch (error) {
    console.error("Razorpay order request failed.", error instanceof Error ? error.message : "Unknown error");
    return reply(origin, true, 500, { error: "Could not create payment order." });
  }
});
