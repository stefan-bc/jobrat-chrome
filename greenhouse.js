// Some company pages show their ad in a Greenhouse frame, which the button can't read. Greenhouse publishes the same ad openly.
export async function greenhouse(page) {
  const { greenhouse: at, ...rest } = page;
  try {
    const r = await fetch(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(at.board)}/jobs/${encodeURIComponent(at.id)}`, { credentials: "omit" });
    if (!r.ok) return rest;
    const j = await r.json(), text = (html) => new DOMParser().parseFromString(html, "text/html").body.textContent;
    const body = text(text(j.content || "").replace(/<(br|\/p|\/li|\/h\d|\/div)[^>]*>/gi, "$&\n")).replace(/\n\s*\n+/g, "\n\n").trim();
    return { ...rest, none: undefined, title: j.title, company: j.company_name || rest.company, location: j.location?.name || "", description: body };
  } catch { return rest; }
}
