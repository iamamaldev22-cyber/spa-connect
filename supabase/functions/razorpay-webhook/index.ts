const baseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const webhookSecret = Deno.env.get("RAZORPAY_WEBHOOK_SECRET") ?? "";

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

async function hmacHex(secret: string, value: Uint8Array) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, value);
  return Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, "0")).join("");
}

function safeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return mismatch === 0;
}

Deno.serve(async request => {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (!webhookSecret || !serviceKey) return new Response("Webhook is not configured", { status: 503 });
  const signature = request.headers.get("x-razorpay-signature");
  if (!signature) return new Response("Missing signature", { status: 400 });
  const contentLength = Number(request.headers.get("content-length") || "0");
  if (contentLength > 1024 * 1024) return new Response("Request too large", { status: 413 });

  try {
    const rawBody = new Uint8Array(await request.arrayBuffer());
    if (rawBody.length > 1024 * 1024) return new Response("Request too large", { status: 413 });
    const expectedSignature = await hmacHex(webhookSecret, rawBody);
    if (!safeEqual(signature.toLowerCase(), expectedSignature)) return new Response("Invalid signature", { status: 401 });
    const event = JSON.parse(new TextDecoder().decode(rawBody));
    if (event.event !== "payment.captured") return Response.json({ received: true, ignored: true });
    const paymentEntity = event.payload?.payment?.entity;
    const orderId = paymentEntity?.order_id;
    const paymentId = paymentEntity?.id;
    if (typeof orderId !== "string" || typeof paymentId !== "string") return new Response("Invalid payment payload", { status: 400 });

    if (paymentEntity.currency !== "INR" || paymentEntity.captured !== true || !Number.isSafeInteger(paymentEntity.amount)) {
      return new Response("Invalid captured payment", { status: 400 });
    }
    const lookup = await rest(`payments?razorpay_order_id=eq.${encodeURIComponent(orderId)}&select=id,status,amount,razorpay_payment_id&limit=1`);
    if (!lookup.ok) throw new Error("Could not find payment order record.");
    const rows = await lookup.json();
    if (!rows.length) return new Response("Unknown order", { status: 404 });
    if (Math.round(Number(rows[0].amount) * 100) !== paymentEntity.amount) {
      return new Response("Captured amount does not match order", { status: 409 });
    }
    if (rows[0].status === "Paid" && rows[0].razorpay_payment_id === paymentId) return Response.json({ received: true, duplicate: true });
    if (rows[0].status === "Paid" || (rows[0].razorpay_payment_id && rows[0].razorpay_payment_id !== paymentId)) {
      return new Response("Payment record does not match captured order", { status: 409 });
    }

    const update = await rest(`payments?id=eq.${encodeURIComponent(rows[0].id)}&status=eq.Pending`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        status: "Paid",
        paid_at: new Date().toISOString(),
        razorpay_payment_id: paymentId,
      }),
    });
    if (!update.ok) throw new Error("Could not update paid payment record.");
    const updatedRows = await update.json();
    if (!updatedRows.length) {
      const duplicateCheck = await rest(`payments?id=eq.${encodeURIComponent(rows[0].id)}&select=status,razorpay_payment_id&limit=1`);
      const [current] = await duplicateCheck.json();
      if (current?.status !== "Paid" || current?.razorpay_payment_id !== paymentId) {
        return new Response("Payment state conflict", { status: 409 });
      }
    }
    return Response.json({ received: true });
  } catch (error) {
    console.error("Razorpay webhook processing failed.", error instanceof Error ? error.message : "Unknown error");
    return new Response("Webhook processing failed", { status: 500 });
  }
});
