const HUBSPOT_TOKEN = process.env.HUBSPOT_TOKEN;

exports.handler = async (event) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 200, headers, body: "" };
  }

  if (event.httpMethod !== "POST") {
    return { statusCode: 405, headers, body: JSON.stringify({ error: "Method not allowed" }) };
  }

  try {
    const { email, password } = JSON.parse(event.body);

    if (!email || !password) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: "Email and password required" }),
      };
    }

    const searchRes = await fetch("https://api.hubapi.com/crm/v3/objects/contacts/search", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${HUBSPOT_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        filterGroups: [
          {
            filters: [
              {
                propertyName: "email",
                operator: "EQ",
                value: email.toLowerCase().trim(),
              },
            ],
          },
        ],
        properties: [
          "email",
          "firstname",
          "lastname",
          "company",
          "scopify_os_password",
          "scopify_service_zips",
          "scopify_service_prefixes",
          // Billing (29 Sep 2026). Replaces scopify_beta_tester, which is
          // retired: the plan says who pays what.
          "scopify_billing_plan",
          "scopify_card_label",
          "scopify_free_consultations",
          "scopify_profile_complete",
          "scopify_scheduling_url",
          "scopify_portfolio_images",
          "scopify_hero_image",
          // Photo captions (23 Sep 2026) — one per slot, the alt text the
          // architect edits in My Practice. Omit these and the fields
          // hydrate empty, and the next save writes blanks over them.
          "scopify_caption_hero",
          "scopify_caption_p1",
          "scopify_caption_p2",
          "scopify_caption_p3",
          "scopify_project_types",
          "scopify_specializations",
          "scopify_takes_refinish_only",
          "scopify_min_budget",
          "architect_fee_rate",
          "scopify_day",
          "scopify_slot_times",
          // The SECOND calendar. HubSpot returns only what is asked for, so
          // omitting these makes the On-Site picker hydrate EMPTY on every
          // sign-in — and the next save from that state would silently wipe
          // the architect's site-visit availability.
          "scopify_onsite_day",
          "scopify_onsite_slot_times",
          "scopify_paused",
          "scopify_account_status",
          // Contract template — Parts 3, 6 and 7. The profile editor reads
          // these off the session, so omitting them here would show every
          // architect five empty boxes over their saved terms.
          "architect_services_included",
          "architect_services_key_terms",
          "architect_services_separate",
          "architect_general_conditions",
          "architect_additional_terms",
          // Added 22 Aug. architect_services_excluded was created and seeded
          // on 21 Aug but never added here, so the profile editor never saw
          // it. THE MOMENT app.jsx grows an Excluded textarea, that omission
          // becomes destructive: the editor renders session.contractExcluded
          // (undefined -> ''), and handleSave sends every contract section
          // on every save including blanks, so the first save from ANY tab
          // would write '' over the seeded Excluded text. Silently, for
          // every architect who saved anything.
          "architect_services_excluded",
          "architect_renewal_months",
          "architect_terms_confirmed_at",
        ],
      }),
    });

    if (!searchRes.ok) {
      console.error("HubSpot search error:", searchRes.status, await searchRes.text());
      return {
        statusCode: 500,
        headers,
        body: JSON.stringify({ error: "Authentication service error" }),
      };
    }

    const searchData = await searchRes.json();

    if (!searchData.results || searchData.results.length === 0) {
      return {
        statusCode: 401,
        headers,
        body: JSON.stringify({ error: "Invalid credentials. Contact support@scopifyapp.com for access." }),
      };
    }

    const contact = searchData.results[0].properties;

    // A cancelled account has had scopify_os_password blanked, so this
    // would already fail as "invalid credentials". Checking status first
    // gives the true reason instead — someone who closed their account
    // and forgot should not be left thinking they mistyped a password.
    if (contact.scopify_account_status === 'cancelled') {
      return {
        statusCode: 403,
        headers,
        body: JSON.stringify({ error: "This account has been closed. Contact support@scopifyapp.com if you'd like to reopen it." }),
      };
    }

    if (!contact.scopify_os_password || contact.scopify_os_password !== password) {
      return {
        statusCode: 401,
        headers,
        body: JSON.stringify({ error: "Invalid credentials. Contact support@scopifyapp.com for access." }),
      };
    }

    
    // Last sign-in stamp (12 Oct 2026). Lets Mike see which architects have
    // opened Scopify OS before a follow-up. Epoch ms: HubSpot datetime
    // properties reject anything else. Capped at 1.5 s and never thrown:
    // a HubSpot hiccup must not block a sign-in. Awaited rather than fired
    // and forgotten, because Netlify can freeze the function on return.
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 1500);
      const stampRes = await fetch(
        `https://api.hubapi.com/crm/v3/objects/contacts/${searchData.results[0].id}`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${HUBSPOT_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            properties: { scopify_os_last_login: String(Date.now()) },
          }),
          signal: ctrl.signal,
        }
      );
      clearTimeout(timer);
      if (!stampRes.ok) {
        console.error("Last-login stamp failed:", stampRes.status, await stampRes.text());
      }
    } catch (stampErr) {
      console.error("Last-login stamp skipped:", stampErr.message);
    }

    const name = [contact.firstname, contact.lastname].filter(Boolean).join(" ") || email;
    const firm = contact.company || "";
    // Blank reads as standard, matching billing-plan.js.
    const billingPlan = ['standard', 'free', 'special', 'internal']
      .includes(String(contact.scopify_billing_plan || '').toLowerCase())
        ? String(contact.scopify_billing_plan).toLowerCase()
        : 'standard';
    const cardLabel = contact.scopify_card_label || "";
    const freeConsultations = contact.scopify_free_consultations !== undefined
      && contact.scopify_free_consultations !== null
      && contact.scopify_free_consultations !== ''
        ? Number(contact.scopify_free_consultations)
        : null;
    const serviceZips = contact.scopify_service_zips || "";
    const servicePrefixes = contact.scopify_service_prefixes || "";
    const contactId = searchData.results[0].id;
    const profileComplete = contact.scopify_profile_complete === "true";
    const schedulingUrl = contact.scopify_scheduling_url || "";
    const portfolioImages = contact.scopify_portfolio_images || "";
    // Landscape marketing image for the public landing-page carousel.
    // MUST be carried on the session: app.jsx sends heroImage on every
    // save, so if this is absent the profile field renders empty and
    // the next save writes '' over a real value.
    const heroImage = contact.scopify_hero_image || "";
    const captions = {
      hero: contact.scopify_caption_hero || "",
      p1:   contact.scopify_caption_p1   || "",
      p2:   contact.scopify_caption_p2   || "",
      p3:   contact.scopify_caption_p3   || "",
    };
    const projectTypes = contact.scopify_project_types || "";
    const specializations = contact.scopify_specializations || "";
    const takesRefinishOnly = contact.scopify_takes_refinish_only === "true";
    const minBudget = contact.scopify_min_budget !== undefined && contact.scopify_min_budget !== null && contact.scopify_min_budget !== ''
      ? Number(contact.scopify_min_budget)
      : null;
    // PERCENTAGE POINTS (7.5), not a decimal. null when unset — never a
    // default. The profile tab shows it empty and profile_complete stays
    // false until the architect enters one.
    const feeRate = contact.architect_fee_rate !== undefined && contact.architect_fee_rate !== null && contact.architect_fee_rate !== ''
      ? Number(contact.architect_fee_rate)
      : null;
    // Multi-value enumerations arrive SEMICOLON-delimited. Passed
    // through raw; the client splits. Note this differs from
    // portfolio images / project types, which are comma-delimited
    // plain strings — that's HubSpot's distinction, not ours.
    const scopifyDay = contact.scopify_day || "";
    const slotTimes = contact.scopify_slot_times || "";
    const onsiteDay = contact.scopify_onsite_day || "";
    const onsiteSlotTimes = contact.scopify_onsite_slot_times || "";
    // Sparse boolean: absent means never set, which is not paused.
    const paused = contact.scopify_paused === "true" || contact.scopify_paused === true;

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        session: {
          email: email.toLowerCase().trim(),
          name,
          firm,
          billingPlan,
          cardLabel,
          freeConsultations,
          serviceZips,
          servicePrefixes,
          contactId,
          profileComplete,
          schedulingUrl,
          portfolioImages,
          heroImage,
          captions,
          projectTypes,
          specializations,
          takesRefinishOnly,
          minBudget,
          feeRate,
          scopifyDay,
          slotTimes,
          onsiteDay,
          onsiteSlotTimes,
          paused,
          contractIncluded:   contact.architect_services_included   || '',
          contractKeyTerms:   contact.architect_services_key_terms  || '',
          contractSeparate:   contact.architect_services_separate   || '',
          contractConditions: contact.architect_general_conditions  || '',
          contractAdditional: contact.architect_additional_terms    || '',
          contractExcluded:   contact.architect_services_excluded   || '',
          // Number or null — never a default. Unlike feeRate, a blank
          // renewal is omitted by update-profile.js rather than written,
          // so null here cannot wipe a stored value.
          renewalMonths: contact.architect_renewal_months !== undefined
            && contact.architect_renewal_months !== null
            && contact.architect_renewal_months !== ''
              ? Number(contact.architect_renewal_months)
              : null,
          // ISO string or null. The send-draft modal shows affirmative
          // "these are my terms" language on first draft and softer send
          // copy afterwards; this is how it tells which.
          termsConfirmedAt: contact.architect_terms_confirmed_at || null,
        },
      }),
    };
  } catch (err) {
    console.error("Login error:", err);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: "Authentication service error" }),
    };
  }
};