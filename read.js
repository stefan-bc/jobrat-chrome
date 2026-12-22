// Runs in the page when the button is pressed. Returns what the job ad says; anything it can't find stays empty.
// The sites change their class names often, so this looks for links, ids and test ids first.
function readJob() {
  const text = (e) => (e?.innerText || "").trim();
  const pick = (root, ...sels) => { for (const s of sels) { const e = [...root.querySelectorAll(s)].find((x) => text(x)); if (e) return e; } return null; };
  const lines = (e) => text(e).split("\n").map((x) => x.trim()).filter(Boolean);
  const notRating = (x) => !/^\d([.,]\d)?\s*(★|out of.*)?$/.test(x) && x !== "★";
  const MONEY = /[€£$]\s?\d|\d\s?(€|£|EUR|GBP|USD)|\d.*\b(a|per) (year|month|week|day|hour)\b/i;
  const params = new URLSearchParams(location.search), host = location.hostname;
  const workplace = (s) => (/\bremote\b/i.test(s) ? "Remote" : /\bhybrid\b/i.test(s) ? "Hybrid" : /\bon-?site\b(?! parking)/i.test(s) ? "Onsite" : "");
  const kind = (s) => (/\bpart[- ]time\b/i.test(s) ? "Part-time" : /\b(contract|temporary|fixed[- ]term)\b/i.test(s) ? "Contract" : /\bfull[- ]time\b/i.test(s) ? "Full-time" : "");

  function linkedin() {
    const id = location.pathname.match(/\/jobs\/view\/(?:.*-)?(\d+)/)?.[1] || params.get("currentJobId");
    if (!id) return null;
    const out = { source: "LinkedIn", url: `https://www.linkedin.com/jobs/view/${id}/` };
    // signed out, or the layout before 2026
    const old = pick(document, ".job-details-jobs-unified-top-card__job-title", ".top-card-layout__title");
    if (old) {
      const where = text(pick(document, ".job-details-jobs-unified-top-card__primary-description-container", ".job-details-jobs-unified-top-card__tertiary-description-container", ".topcard__flavor--bullet"));
      const chips = lines(pick(document, ".job-details-fit-level-preferences", ".description__job-criteria-list")).join("\n");
      return { ...out, title: text(old), company: text(pick(document, ".job-details-jobs-unified-top-card__company-name", ".topcard__org-name-link")),
        location: where.split("·")[0].trim(), description: text(pick(document, "#job-details", ".show-more-less-html__markup")), workplaceType: workplace(chips), jobType: kind(chips), salary: chips.split("\n").find((x) => MONEY.test(x)) };
    }
    const titleLink = [...document.querySelectorAll(`a[href*="/jobs/view/${id}"]`)].find((a) => text(a) && a.closest("p, h1, h2"));
    const inTab = location.pathname.startsWith("/jobs/view/") ? document.title.replace(/^\(\d+\)\s*/, "").split(" | ") : [];
    const box = [...document.querySelectorAll('[data-testid="expandable-text-box"]')].find((b) => text(b).length > 100);
    const column = (titleLink || box)?.closest('[data-testid="lazy-column"]') || document;
    const co = pick(column, 'a[href*="/company/"]');
    const title = text(titleLink) || (inTab.length > 2 ? inTab[0] : "");
    // the smallest block around the company that also holds the "place · posted · applicants" line
    let card = titleLink || co;
    while (card && card !== document.body && !(text(card).includes(" · ") && (!title || text(card).includes(title)))) card = card.parentElement;
    const parts = card && card !== document.body ? [...card.querySelectorAll("p")].map(text).filter(Boolean) : [];
    const where = parts.find((x) => x.includes(" · ") && x !== title) || "";
    // the chips under it, such as Hybrid and Part-time, are links or buttons holding one word
    const chips = [...column.querySelectorAll("a, button")].map(text).filter((x) => x.length < 40).slice(0, 25);
    const chip = (rx) => chips.find((x) => rx.test(x)) || "";
    return { ...out, title: title || parts[1], company: lines(co)[0] || (inTab.length > 2 ? inTab[1] : parts[0]), location: where.split(" · ")[0],
      description: text((column === document ? [box] : [...column.querySelectorAll('[data-testid="expandable-text-box"]')])[0] || box).replace(/\s*… more$/, ""),
      workplaceType: workplace(chip(/^(remote|hybrid|on-?site)$/i)), jobType: kind(chip(/^(full-time|part-time|contract|temporary)$/i)), salary: chip(MONEY) };
  }

  function indeed() {
    const title = pick(document, '[data-testid="vj-job-title"]', '[data-testid="jobsearch-JobInfoHeader-title"]', "h1.jobsearch-JobInfoHeader-title", "h2.jobsearch-JobInfoHeader-title");
    // the first ad of a search opens by itself, before its id is in the address
    const id = params.get("vjk") || params.get("jk") || [...document.querySelectorAll("a[data-jk]")].find((a) => text(a) === text(title))?.dataset.jk;
    if (!id || !title) return null;
    const meta = pick(document, '[data-testid="company-info-metadata"]'), about = pick(document, '[data-testid="structured-job-summary"]', "#salaryInfoAndJobType");
    const who = lines(meta).filter(notRating), facts = lines(about).flatMap((x) => x.split(" - "));
    const place = text(pick(document, '[data-testid="inlineHeader-companyLocation"]', '[data-testid="jobsearch-JobInfoHeader-companyLocation"]')) || (who.length > 1 ? who.at(-1) : "");
    let description = text(pick(document, "#jobDescriptionText"));
    if (!description) {
      const all = text(pick(document, '[data-testid="viewjob-job-content"]')), head = text(pick(document, '[data-testid="vj-job-description-heading"]'));
      description = head && all.includes(head) ? all.slice(all.indexOf(head) + head.length).trim() : all;
    }
    return { source: "Indeed", url: `https://${host}/viewjob?jk=${id}`, title: text(title).replace(/\s*- job post$/i, ""), company: text(pick(document, '[data-testid="inlineHeader-companyName"]')) || who[0],
      location: place.replace(/^(hybrid work|hybrid|remote) in /i, "").replace(/\s*•.*$/, ""), salary: facts.find((x) => MONEY.test(x)), description, workplaceType: workplace(place + "\n" + facts.join("\n")), jobType: kind(facts.join("\n")) };
  }

  function glassdoor() {
    const title = pick(document, 'h1[id^="jd-job-title-"]');
    if (!title) return null;
    const id = title.id.match(/\d+/)[0], header = title.closest("header") || title.closest('[class*="JobDetails_jobDetailsHeader"]') || title.parentElement.parentElement;
    const names = lines(title.closest('[class*="employerAndJobTitle"]') || title.parentElement.parentElement).filter((x) => x !== text(title) && notRating(x));
    const badges = lines(pick(header, '[class*="locationAndPay"]', '[data-test="location"]'));
    const link = location.pathname.startsWith("/job-listing/") ? location : [...document.querySelectorAll(`a[href*="${id}"]`)].find((a) => a.pathname.startsWith("/job-listing/"));
    return { source: "Glassdoor", url: `https://${host}${link?.pathname || "/job-listing/j"}?jl=${id}`, title: text(title), company: (names[0] || "").replace(/\s*\d([.,]\d)?\s*★?$/, ""), location: badges.find((x) => !MONEY.test(x)),
      salary: (badges.find((x) => MONEY.test(x)) || "").replace(/\s*\((employer provided|glassdoor est\.?)\)/i, ""), description: text(pick(document, '[class*="JobDetails_jobDescription__"]', '[class*="jobDescriptionContent"]')), workplaceType: workplace(badges.join("\n")) };
  }

  // Most company job pages describe the ad for search engines in a standard form.
  function standard() {
    const flat = (x) => (Array.isArray(x) ? x.flatMap(flat) : x?.["@graph"] ? flat(x["@graph"]) : x ? [x] : []);
    const all = [...document.querySelectorAll('script[type="application/ld+json"]')].flatMap((s) => { try { return flat(JSON.parse(s.textContent)); } catch { return []; } });
    const ads = all.filter((x) => [x["@type"]].flat().includes("JobPosting"));
    // a page listing several: the one in the page's own title
    const named = (x) => x.title && document.title.includes(html(x.title)) && (!x.hiringOrganization?.name || document.title.includes(html(x.hiringOrganization.name)));
    const html = (s) => { const d = new DOMParser().parseFromString(String(s || "").replace(/<(br|\/p|\/li|\/h\d|\/div)[^>]*>/gi, "$&\n"), "text/html"); return d.body.textContent.replace(/\n\s*\n+/g, "\n\n").trim(); };
    const fits = ads.length > 1 ? ads.filter(named) : ads, j = fits[0];
    if (!j || new Set(fits.map((x) => html(x.title))).size > 1) return null;
    let body = html(j.description); if (/<\w+[^>]*>/.test(body)) body = html(body); // escaped twice on some sites
    const at = [j.jobLocation].flat().map((l) => l?.address).filter(Boolean).map((a) => (typeof a === "string" ? a : [a.addressLocality, a.addressCountry?.name || a.addressCountry].filter(Boolean).join(", ")));
    const pay = j.baseSalary?.value, amount = pay && (pay.minValue ? `${pay.minValue}${pay.maxValue && pay.maxValue !== pay.minValue ? " to " + pay.maxValue : ""}` : pay.value || (typeof pay !== "object" && pay));
    return { source: siteName(), url: document.querySelector('link[rel="canonical"]')?.href || location.href, title: html(j.title), company: html(j.hiringOrganization?.name || (typeof j.hiringOrganization === "string" ? j.hiringOrganization : "")).replace(/^\d+\s+/, ""), // Workday puts an entity number first
      location: [...new Set(at)].slice(0, 3).join("; "), salary: amount ? [j.baseSalary.currency, amount, pay.unitText && "per " + pay.unitText.toLowerCase()].filter(Boolean).join(" ") : "", description: body,
      workplaceType: j.jobLocationType === "TELECOMMUTE" ? "Remote" : "", jobType: kind([j.employmentType].flat().join(" ").replace(/_/g, " ").replace(/contractor/i, "contract")) };
  }

  // Anywhere else: the page's own title, headings and the usual names for each part.
  function plain() {
    const headings = [...document.querySelectorAll("h1, h2, h3")].map(text).filter((x) => x && x.length < 200);
    const shared = document.querySelector('meta[property="og:title"]')?.content || "", tab = document.title;
    const title = headings.find((x) => x.length > 3 && (tab.startsWith(x) || shared.startsWith(x) || tab.includes(` ${x} `))) || headings[0] || shared || tab;
    const rest = (tab.includes(title) ? tab : shared).replace(title, "\n").replace(/^job application for/i, "");
    const named = rest.match(/^\s*\n\s*(?:job\s+)?(?:at|bei|chez|@)\s+([^|–—\n]+?)\s*(?: - .*|[|–—].*)?$/i)?.[1] || rest.match(/(?:careers|jobs) at ([^|–—\n]+)/i)?.[1] || rest.match(/([^|–—\n]+?) (?:careers|jobs)\b/i)?.[1];
    const near = (...names) => names.flatMap((n) => ["itemprop", "data-testid", "data-automation-id", "id", "class"].map((a) => `[${a}*="${n}" i]`));
    const short = (sels) => { for (const s of sels) { const e = [...document.querySelectorAll(s)].find((x) => x.tagName !== "INPUT" && !x.closest("nav, header nav, footer, form") && text(x) && text(x).length < 120 && !/^(location|locations)$/i.test(text(x))); if (e) return lines(e).filter((x) => !/^locations?:?$/i.test(x)).join(", ").replace(/^locations?:?\s*/i, ""); } return ""; };
    const body = [...document.querySelectorAll(near("jobPostingDescription", "job-description", "job_description", "jobdescription", "job__description", "posting-description").join())].map(text).filter((x) => x.length > 300).sort((a, b) => b.length - a.length)[0];
    const chosen = String(getSelection()).trim(), main = text(pick(document, "main", '[role="main"]', "article", "body")), all = body || main;
    const facts = lines({ innerText: main }).filter((x) => x.length < 60).slice(0, 40).join("\n");
    const tenant = host.match(/^([a-z0-9-]+)\.(?:.*\.)?(personio|bamboohr|recruitee|teamtailor|myworkdayjobs|breezy|workable)\./)?.[1].replace(/-/g, " ").replace(/\b[a-z]/g, (x) => x.toUpperCase());
    return { source: siteName(), url: location.href, title, company: (named || document.querySelector('meta[property="og:site_name"]')?.content || tenant || "").replace(/\s*\([A-Z]{2}\)$/, "").trim(),
      location: document.querySelector("[formattedaddress]")?.getAttribute("formattedaddress") || short(near("job-location", "job_location", "joblocation", "job__location", "locations", "location")), description: chosen.length > 200 ? chosen : all,
      salary: lines({ innerText: all }).find((x) => x.length < 120 && /[€£$]\s?\d|\d\s?(€|£|EUR|GBP|USD)/.test(x)) || "", workplaceType: workplace(facts), jobType: kind(facts) };
  }

  // An ad shown in a Greenhouse frame: popup.js fetches it by its number.
  function framed() {
    const frame = [...document.querySelectorAll('iframe[src*="greenhouse.io/embed/job_app"]')].map((f) => new URL(f.src).searchParams).find((p) => p.get("token") || p.get("gh_jid"));
    const board = frame?.get("for") || [...document.scripts].map((s) => s.src.match(/greenhouse\.io\/embed\/job_board\/js\?for=([^&]+)/)?.[1]).find(Boolean);
    const id = frame?.get("token") || frame?.get("gh_jid") || params.get("gh_jid");
    return board && id ? { board, id } : null;
  }

  const site = /(^|\.)linkedin\./.test(host) ? linkedin : /(^|\.)indeed\./.test(host) ? indeed : /(^|\.)glassdoor\./.test(host) ? glassdoor : null;
  const found = site ? site() : standard() || plain();
  if (!found) return { none: true };
  const inFrame = !site && !(found.location && found.description?.length > 500) && framed();
  const out = Object.fromEntries(Object.entries(found).map(([k, v]) => [k, (v || "").trim().slice(0, k === "description" ? 100000 : 500)]));
  out.logo = logo(out.company);

  // Job systems by their own name, others by their address.
  function siteName() {
    const known = { greenhouse: "Greenhouse", lever: "Lever", ashbyhq: "Ashby", workable: "Workable", smartrecruiters: "SmartRecruiters", personio: "Personio", teamtailor: "Teamtailor", recruitee: "Recruitee" };
    const k = Object.keys(known).find((x) => host.includes(x + "."));
    return k ? known[k] : host.replace(/^www\./, "");
  }
  return inFrame ? { ...out, greenhouse: inFrame } : out;

  // The company's logo: from the ad's data, else a picture on the page named after the company.
  function logo(company) {
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        for (const x of [JSON.parse(s.textContent)].flat(2).flatMap((x) => x["@graph"] || [x])) {
          const l = x?.hiringOrganization?.logo;
          const url = typeof l === "string" ? l : l?.url || l?.contentUrl;
          if (url) return new URL(url, location.href).href;
        }
      } catch {}
    }
    const og = document.querySelector('meta[property="og:image"]')?.content || "";
    if (/(^|\.)myworkdayjobs\.com$/.test(host) && /logo/i.test(og)) return new URL(og, location.href).href; // the employer's own logo there
    const name = company.toLowerCase();
    if (!name) return "";
    const img = [...document.images].find((i) => i.alt.toLowerCase().includes(name) && i.naturalWidth >= 16 && i.width >= 16 && i.width <= 300 && Math.abs(i.naturalWidth - i.naturalHeight) <= i.naturalWidth * 0.25 && /^https:/.test(i.currentSrc));
    return img?.currentSrc || "";
  }
}
