const corsHeaders = (origin: string | null, allowed: boolean) => ({
  "Access-Control-Allow-Origin": allowed && origin ? origin : "null",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin",
});

const jsonResponse = (
  origin: string | null,
  allowed: boolean,
  status: number,
  body: Record<string, unknown>,
) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders(origin, allowed), "Content-Type": "application/json" },
});

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function hmacHex(secret: string, value: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function verifyTurnstile(token: string, expectedHostname: string, secret: string) {
  const form = new URLSearchParams({ secret, response: token });
  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
  });
  if (!response.ok) throw new Error("Turnstile verification service is unavailable.");
  const result = await response.json();
  return result.success === true
    && result.action === "public-booking"
    && typeof result.hostname === "string"
    && result.hostname.toLowerCase() === expectedHostname.toLowerCase();
}

function supabaseRest(
  baseUrl: string,
  serviceKey: string,
  table: string,
  query: Record<string, string>,
  init: RequestInit = {},
) {
  const url = new URL(`/rest/v1/${table}`, baseUrl);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  return fetch(url, {
    ...init,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
  });
}

Deno.serve(async request => {
  const origin = request.headers.get("origin");
  const configuredOrigins = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map(value => value.trim().replace(/\/$/, ""))
    .filter(Boolean);
  const allowed = !!origin && configuredOrigins.includes(origin);

  if (request.method === "OPTIONS") {
    return new Response(null, { status: allowed ? 204 : 403, headers: corsHeaders(origin, allowed) });
  }
  if (!allowed) return jsonResponse(origin, false, 403, { error: "Origin is not allowed." });
  if (request.method !== "POST") return jsonResponse(origin, true, 405, { error: "Method not allowed." });
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return jsonResponse(origin, true, 415, { error: "Content-Type must be application/json." });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const turnstileSecret = Deno.env.get("TURNSTILE_SECRET_KEY");
  const rateLimitSecret = Deno.env.get("RATE_LIMIT_HMAC_SECRET");
  if (!supabaseUrl || !serviceRoleKey || !turnstileSecret || !rateLimitSecret) {
    console.error("Public booking function is missing required server configuration.");
    return jsonResponse(origin, true, 503, { error: "Booking is temporarily unavailable." });
  }

  try {
    const body = await request.json();
    const businessId = typeof body.business_id === "string" ? body.business_id : "";
    const serviceId = typeof body.service_id === "string" ? body.service_id : "";
    const customerName = typeof body.customer_name === "string" ? body.customer_name.trim() : "";
    const phone = typeof body.phone === "string" ? body.phone.trim() : "";
    const normalizedPhone = phone.replace(/[^\d+]/g, "");
    const digits = normalizedPhone.replace(/\D/g, "");
    const appointmentDate = typeof body.appointment_date === "string" ? body.appointment_date : "";
    const appointmentTime = typeof body.appointment_time === "string" ? body.appointment_time : "";
    const notes = typeof body.notes === "string" ? body.notes.trim() : "";
    const token = typeof body.turnstile_token === "string" ? body.turnstile_token : "";
    const parsedDate = Date.parse(`${appointmentDate}T00:00:00.000Z`);
    const isValidDate = !Number.isNaN(parsedDate)
      && new Date(parsedDate).toISOString().slice(0, 10) === appointmentDate;

    if (
      !uuidPattern.test(businessId)
      || !uuidPattern.test(serviceId)
      || customerName.length < 1
      || customerName.length > 120
      || digits.length < 5
      || phone.length > 40
      || !/^\d{4}-\d{2}-\d{2}$/.test(appointmentDate)
      || !isValidDate
      || appointmentDate < new Date().toISOString().slice(0, 10)
      || !/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(appointmentTime)
      || notes.length > 500
      || !token
      || token.length > 2048
    ) {
      return jsonResponse(origin, true, 400, { error: "Please check the booking details and try again." });
    }

    const originUrl = new URL(origin);
    if (!await verifyTurnstile(token, originUrl.hostname, turnstileSecret)) {
      return jsonResponse(origin, true, 400, { error: "CAPTCHA verification failed. Please try again." });
    }

    const businessResponse = await supabaseRest(supabaseUrl, serviceRoleKey, "businesses", {
      id: `eq.${businessId}`,
      is_listed: "eq.true",
      select: "id",
      limit: "1",
    });
    if (!businessResponse.ok) throw new Error("Unable to verify spa listing.");
    const businesses = await businessResponse.json();
    if (!businesses.length) return jsonResponse(origin, true, 404, { error: "This spa is not accepting online requests." });

    const serviceResponse = await supabaseRest(supabaseUrl, serviceRoleKey, "services", {
      id: `eq.${serviceId}`,
      business_id: `eq.${businessId}`,
      active: "eq.true",
      select: "id",
      limit: "1",
    });
    if (!serviceResponse.ok) throw new Error("Unable to verify spa service.");
    const services = await serviceResponse.json();
    if (!services.length) return jsonResponse(origin, true, 400, { error: "This service is no longer available." });

    const bucketMillis = 10 * 60 * 1000;
    const bucketStart = new Date(Math.floor(Date.now() / bucketMillis) * bucketMillis).toISOString();
    const phoneHash = await hmacHex(rateLimitSecret, digits);
    const expiredLimitRows = await supabaseRest(
      supabaseUrl,
      serviceRoleKey,
      "booking_request_rate_limits",
      { bucket_start: `lt.${new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()}` },
      { method: "DELETE", headers: { Prefer: "return=minimal" } },
    );
    if (!expiredLimitRows.ok) throw new Error("Unable to clean expired booking rate limits.");

    const rateResponse = await supabaseRest(supabaseUrl, serviceRoleKey, "booking_request_rate_limits", {}, {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ phone_hash: phoneHash, bucket_start: bucketStart }),
    });
    if (rateResponse.status === 409) {
      return jsonResponse(origin, true, 429, { error: "A request was already sent for this phone number. Please try again in a few minutes." });
    }
    if (!rateResponse.ok) throw new Error("Unable to reserve booking request rate limit.");

    const bookingResponse = await supabaseRest(supabaseUrl, serviceRoleKey, "booking_requests", {}, {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        business_id: businessId,
        service_id: serviceId,
        customer_name: customerName,
        phone,
        appointment_date: appointmentDate,
        appointment_time: appointmentTime,
        notes: notes || null,
        status: "Pending",
      }),
    });
    if (!bookingResponse.ok) throw new Error("Unable to save booking request.");

    return jsonResponse(origin, true, 201, { accepted: true });
  } catch (error) {
    console.error("Public booking request failed.", error instanceof Error ? error.message : "Unknown error");
    return jsonResponse(origin, true, 500, { error: "Could not submit the booking request. Please try again." });
  }
});
