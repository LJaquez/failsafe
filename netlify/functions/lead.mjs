// Receives quiz leads from /full-funnel/ and passes them to Zapier while keeping Zapier webhook safe.
// These names need to match submitToZapier() in full-funnel.html, because the Zap's field mappings depend on them.
const FIELDS = [
    "firstName",
    "lastName",
    "email",
    "phone",
    "company",
    "website",
    "leadSource",
    "revenue",
    "bookingPref",
    "pageUri",
    "submittedAt",
    "sms_consent_text_version",
    "sms_consent_timestamp",
    "fbEventId",
    "fbp",
    "fbc",
];
const REQUIRED = [
    "firstName",
    "lastName",
    "email",
    "phone",
    "company",
    "website",
    "leadSource",
    "revenue",
    "bookingPref",
];
const MAX_BODY_LENGTH = 20000;

const reply = (status, body) => Response.json(body, { status });

export default async (req) => {
    const raw = await req.text();
    if (raw.length > MAX_BODY_LENGTH) return reply(413, { error: "Too large" });

    const input = new URLSearchParams(raw);

    // Hidden field that people never see. Answer as if it worked so bots don't adapt.
    if (input.get("hp_ref")) {
        console.warn("Lead dropped: honeypot field was filled in");
        return reply(200, { ok: true });
    }

    const lead = new URLSearchParams();
    for (const name of FIELDS) lead.set(name, (input.get(name) || "").trim());

    // Same rules as the quiz's own validation.
    const valid =
        REQUIRED.every((name) => lead.get(name) !== "") &&
        /^\S+@\S+\.\S+$/.test(lead.get("email")) &&
        lead.get("phone").replace(/\D/g, "").length >= 10;
    if (!valid) return reply(400, { error: "Invalid lead" });

    const webhookUrl = process.env.ZAPIER_WEBHOOK_URL;
    if (!webhookUrl) {
        console.error("Lead not sent: ZAPIER_WEBHOOK_URL is not set for this deploy context");
        return reply(500, { error: "Not configured" });
    }

    try {
        const res = await fetch(webhookUrl, {
            method: "POST",
            body: lead,
            signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) {
            console.error(`Lead not sent: Zapier answered with status ${res.status}`);
            return reply(502, { error: "Delivery failed" });
        }
    } catch (err) {
        // Only the error name: the message could contain the webhook URL.
        console.error(`Lead not sent: request to Zapier failed (${err.name})`);
        return reply(502, { error: "Delivery failed" });
    }

    return reply(200, { ok: true });
};

export const config = {
    path: "/api/lead",
    method: "POST",
    rateLimit: {
        windowLimit: 10,
        windowSize: 60,
        aggregateBy: ["ip", "domain"],
    },
};
