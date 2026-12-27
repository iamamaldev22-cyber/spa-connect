const corsHeaders = (origin: string | null, allowed: boolean) => ({
  "Access-Control-Allow-Origin": allowed && origin ? origin : "null",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Vary": "Origin",
});

const reply = (origin: string | null, allowed: boolean, status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin, allowed), "Content-Type": "application/json" },
  });

const baseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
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

Deno.serve(async request => {
  const origin = request.headers.get("origin");
  const allowed = !!origin && allowedOrigins.includes(origin);
  if (request.method === "OPTIONS") return new Response(null, { status: allowed ? 204 : 403, headers: corsHeaders(origin, allowed) });
  if (!allowed) return reply(origin, false, 403, { error: "Origin is not allowed." });
  if (request.method !== "POST") return reply(origin, true, 405, { error: "Method not allowed." });

  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return reply(origin, true, 401, { error: "Sign in to invite a team member." });
  if (!baseUrl || !anonKey || !serviceKey) return reply(origin, true, 503, { error: "Invitations are not configured." });

  try {
    const callerResponse = await fetch(`${baseUrl}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: authorization },
    });
    if (!callerResponse.ok) return reply(origin, true, 401, { error: "Your session is invalid or expired." });
    const caller = await callerResponse.json();
    const body = await request.json();
    const businessId = typeof body.business_id === "string" ? body.business_id : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const role = body.role;
    const staffId = typeof body.staff_id === "string" && body.staff_id ? body.staff_id : null;
    if (!/^[0-9a-f-]{36}$/i.test(businessId) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      || !["manager", "receptionist", "therapist"].includes(role)
      || (role === "therapist" && !staffId)
      || (role !== "therapist" && staffId)) {
      return reply(origin, true, 400, { error: "Provide a valid email, role, and matching staff record for therapists." });
    }

    const membershipResponse = await rest(
      `business_memberships?business_id=eq.${encodeURIComponent(businessId)}&user_id=eq.${encodeURIComponent(caller.id)}&role=in.(owner,manager)&select=role&limit=1`,
    );
    if (!membershipResponse.ok) throw new Error("Could not verify caller permissions.");
    if (!(await membershipResponse.json()).length) return reply(origin, true, 403, { error: "Only a business owner or manager can invite team members." });

    if (staffId) {
      const staffResponse = await rest(`staff?id=eq.${encodeURIComponent(staffId)}&business_id=eq.${encodeURIComponent(businessId)}&select=id,user_id&limit=1`);
      if (!staffResponse.ok) throw new Error("Could not verify the selected staff record.");
      const staffRows = await staffResponse.json();
      if (!staffRows.length || staffRows[0].user_id) return reply(origin, true, 400, { error: "Select an unlinked staff record for this therapist." });
    }

    const inviteResponse = await fetch(`${baseUrl}/auth/v1/invite`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email }),
    });
    const inviteResult = await inviteResponse.json();
    if (!inviteResponse.ok || !inviteResult.id) {
      return reply(origin, true, inviteResponse.status || 400, { error: inviteResult.msg || inviteResult.message || "Could not send invitation." });
    }

    const existingMembershipResponse = await rest(
      `business_memberships?business_id=eq.${encodeURIComponent(businessId)}&user_id=eq.${encodeURIComponent(inviteResult.id)}&select=role&limit=1`,
    );
    if (!existingMembershipResponse.ok) throw new Error("Could not verify existing team membership.");
    if ((await existingMembershipResponse.json()).length) {
      return reply(origin, true, 409, { error: "This person is already a member of the workspace." });
    }

    const membershipInsert = await rest("business_memberships", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ business_id: businessId, user_id: inviteResult.id, role }),
    });
    if (!membershipInsert.ok) {
      console.error("Invite sent, but membership creation failed.", await membershipInsert.text());
      return reply(origin, true, 500, { error: "Invitation sent, but role assignment failed. Ask an owner to check memberships before inviting again." });
    }
    if (staffId) {
      const linkResponse = await rest(`staff?id=eq.${encodeURIComponent(staffId)}&business_id=eq.${encodeURIComponent(businessId)}`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ user_id: inviteResult.id }),
      });
      if (!linkResponse.ok) {
        console.error("Invitation and role were created, but therapist record linking failed.", await linkResponse.text());
        return reply(origin, true, 500, { error: "Invitation sent, but linking the therapist record failed. Ask an owner to complete the link." });
      }
    }
    return reply(origin, true, 201, { invited: true });
  } catch (error) {
    console.error("Staff invitation failed.", error instanceof Error ? error.message : "Unknown error");
    return reply(origin, true, 500, { error: "Could not invite this team member." });
  }
});
