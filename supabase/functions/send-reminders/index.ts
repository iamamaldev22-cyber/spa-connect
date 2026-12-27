const baseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const cronSecret = Deno.env.get("REMINDER_CRON_SECRET") ?? "";
const emailApiKey = Deno.env.get("RESEND_API_KEY") ?? "";
const fromEmail = Deno.env.get("REMINDER_FROM_EMAIL") ?? "";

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

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[character] ?? character));

Deno.serve(async request => {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (!cronSecret || request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  if (!baseUrl || !serviceKey || !emailApiKey || !fromEmail) {
    console.error("Reminder function is missing provider or Supabase configuration.");
    return Response.json({ error: "Reminder delivery is not configured." }, { status: 503 });
  }

  try {
    const claimResponse = await rest("rpc/claim_due_reminders", {
      method: "POST",
      body: JSON.stringify({ p_limit: 10, p_lease_seconds: 600 }),
    });
    if (!claimResponse.ok) throw new Error(`Reminder claim failed (${claimResponse.status}).`);
    const claimed = await claimResponse.json();
    let sent = 0;
    let failed = 0;
    let skipped = 0;

    for (const appointment of claimed) {
      try {
        const detailsResponse = await rest(
          `appointments?id=eq.${encodeURIComponent(appointment.id)}&select=appointment_date,appointment_time,customers(name,email),services(name)&limit=1`,
        );
        if (!detailsResponse.ok) throw new Error("Could not load appointment contact details.");
        const [details] = await detailsResponse.json();
        const customer = details?.customers;
        const customerName = Array.isArray(customer) ? customer[0]?.name : customer?.name;
        const customerEmail = Array.isArray(customer) ? customer[0]?.email : customer?.email;
        const service = details?.services;
        const serviceName = Array.isArray(service) ? service[0]?.name : service?.name;
        if (!customerEmail) {
          skipped += 1;
          console.warn("Reminder skipped because the customer has no email address.", appointment.id);
          continue;
        }

        const name = escapeHtml(String(customerName || "there"));
        const serviceText = escapeHtml(String(serviceName || "your appointment"));
        const date = escapeHtml(String(details.appointment_date || ""));
        const time = escapeHtml(String(details.appointment_time || ""));
        const emailResponse = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${emailApiKey}`,
            "Content-Type": "application/json",
            "Idempotency-Key": `spa-connect-reminder-${appointment.id}`,
          },
          body: JSON.stringify({
            from: fromEmail,
            to: [customerEmail],
            subject: `Appointment reminder: ${serviceName || "your spa visit"}`,
            html: `<p>Hello ${name},</p><p>This is a reminder for ${serviceText} on ${date} at ${time}.</p><p>Contact the spa if you need to make a change.</p>`,
          }),
        });
        if (!emailResponse.ok) {
          const errorBody = await emailResponse.text();
          throw new Error(`Email provider returned ${emailResponse.status}: ${errorBody.slice(0, 200)}`);
        }

        const updateResponse = await rest(`appointments?id=eq.${encodeURIComponent(appointment.id)}`, {
          method: "PATCH",
          headers: { Prefer: "return=minimal" },
          body: JSON.stringify({ reminder_sent_at: new Date().toISOString(), reminder_claimed_until: null }),
        });
        if (!updateResponse.ok) throw new Error("Reminder sent but appointment delivery state could not be saved.");
        sent += 1;
      } catch (error) {
        failed += 1;
        console.error("Reminder delivery failed; appointment will be retried after its lease expires.", appointment.id, error instanceof Error ? error.message : "Unknown error");
      }
    }
    return Response.json({ claimed: claimed.length, sent, failed, skipped });
  } catch (error) {
    console.error("Reminder batch failed.", error instanceof Error ? error.message : "Unknown error");
    return Response.json({ error: "Could not process reminder batch." }, { status: 500 });
  }
});
