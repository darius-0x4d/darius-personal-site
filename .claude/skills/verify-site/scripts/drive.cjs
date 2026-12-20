#!/usr/bin/env node
// Drive the running site like a visitor and record evidence.
// Usage: node drive.cjs [journey ...]   (no args = every journey)
// Env: VERIFY_PORT (default 3000), VERIFY_BASE_URL (drive a deployment instead),
//      VERIFY_RUN_ID (default timestamp).
// Writes .verify/evidence/<run-id>/{results.json,snapshot.json,*.png}.

const { execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require(path.join(process.env.NODE_PATH || "", "playwright"));
  }
}
const { chromium } = loadPlaywright();

const ROOT = execSync("git rev-parse --show-toplevel", { cwd: __dirname }).toString().trim();
const BASE = (process.env.VERIFY_BASE_URL || `http://localhost:${process.env.VERIFY_PORT || 3000}`).replace(/\/$/, "");
const RUN_ID = process.env.VERIFY_RUN_ID || new Date().toISOString().replace(/[:.]/g, "-");
const OUT = path.join(ROOT, ".verify", "evidence", RUN_ID);
const SANITY_PROJECT = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID || "6bgd3hc5";
const SANITY_DATASET = process.env.NEXT_PUBLIC_SANITY_DATASET || "production";

class Check {
  constructor() {
    this.failures = [];
    this.observed = {};
  }
  expect(cond, message) {
    if (!cond) this.failures.push(message);
  }
  see(key, value) {
    this.observed[key] = value;
  }
}

async function sanityCount(query) {
  const url = `https://${SANITY_PROJECT}.api.sanity.io/v2023-11-11/data/query/${SANITY_DATASET}?query=${encodeURIComponent(query)}`;
  const out = execSync(`curl -s --max-time 10 ${JSON.stringify(url)}`).toString();
  return JSON.parse(out).result;
}

const mainText = (page) => page.locator("main").first().innerText();

const journeys = {
  async home(page, c) {
    const res = await page.goto(`${BASE}/`);
    c.expect(res.status() === 200, `GET / status ${res.status()}`);
    const h1 = (await page.locator("h1").first().innerText()).trim();
    c.see("h1", h1);
    c.expect(h1 === "Darius McFarland", `h1 is "${h1}"`);
    for (const heading of ["How'd I get here?", "Hit me up"]) {
      c.expect(await page.getByRole("heading", { name: heading }).isVisible(), `heading "${heading}" missing`);
    }
    const socials = await page.locator('main a[target="_blank"]').evaluateAll((as) => as.map((a) => a.href));
    c.see("socialLinks", socials);
    c.expect(socials.length === 3, `expected 3 social links, saw ${socials.length}`);
    const nav = await page.locator("aside nav a").allInnerTexts();
    c.see("nav", nav);
    // guestbook is linked only when a database is configured; a link to the
    // "unavailable" page would be a bug.
    c.expect(["home,blog", "home,blog,guestbook"].includes(nav.join(",")), `nav is ${nav.join(",")}`);
    if (nav.includes("guestbook")) {
      const gb = await (await page.request.get(`${BASE}/guestbook`)).text();
      c.expect(!gb.includes("guestbook is unavailable"), "nav links to a guestbook that says unavailable");
    }
    await page.screenshot({ path: path.join(OUT, "home.png"), fullPage: true });
    return { text: await mainText(page) };
  },

  async "blog-list"(page, c) {
    await page.goto(`${BASE}/`);
    await page.locator("aside nav a", { hasText: "blog" }).click();
    await page.waitForURL(`${BASE}/blog`);
    c.see("title", await page.title());
    c.expect((await page.title()) === "Blog | Darius McFarland", `title is "${await page.title()}"`);
    const cards = page.locator('main a[href^="/blog/"]');
    const titles = await cards.locator("h3").allInnerTexts();
    c.see("postTitles", titles);
    const published = await sanityCount('count(*[_type=="post" && isArchived==false])');
    c.see("sanityPublishedCount", published);
    c.expect(titles.length === published, `page lists ${titles.length} posts, Sanity has ${published} published`);
    await page.screenshot({ path: path.join(OUT, "blog-list.png"), fullPage: true });
    return { text: await mainText(page) };
  },

  async "blog-post"(page, c) {
    await page.goto(`${BASE}/blog`);
    const card = page.locator('main a[href^="/blog/"]').first();
    const cardTitle = (await card.locator("h3").innerText()).trim();
    const href = await card.getAttribute("href");
    await card.click();
    await page.waitForURL(`${BASE}${href}`);
    const h1 = (await page.locator("h1").first().innerText()).trim();
    c.see("slug", href);
    c.see("h1", h1);
    c.expect(h1 === cardTitle, `post h1 "${h1}" != card title "${cardTitle}"`);
    const body = await mainText(page);
    c.see("bodyChars", body.length);
    c.expect(body.length > 500, `post body only ${body.length} chars`);
    c.see("codeBlocks", await page.locator("main pre").count());
    const ogImage = await page.locator('meta[property="og:image"]').getAttribute("content");
    c.see("ogImage", ogImage);
    await page.screenshot({ path: path.join(OUT, "blog-post.png"), fullPage: true });
    await page.getByRole("link", { name: "Return to All Posts" }).click();
    await page.waitForURL(`${BASE}/blog`);
    return { text: body };
  },

  async "blog-missing"(page, c) {
    const res = await page.goto(`${BASE}/blog/verify-site-no-such-post`);
    c.see("status", res.status());
    c.expect(res.status() === 404, `missing post status ${res.status()}`);
    c.expect(await page.getByText("This page could not be found.").isVisible(), "404 text missing");
    return {};
  },

  async theme(page, c) {
    await page.emulateMedia({ colorScheme: "light" });
    // networkidle: a click before hydration is a no-op, and a visitor clicks after load.
    await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
    const before = await page.evaluate(() => document.documentElement.className);
    // The toggle has no accessible name; it is the only button in the sidebar nav.
    await page.locator("aside nav button").click();
    await page.waitForFunction((b) => document.documentElement.className !== b, before, { timeout: 3000 }).catch(() => {});
    const after = await page.evaluate(() => document.documentElement.className);
    const stored = await page.evaluate(() => localStorage.getItem("theme"));
    c.see("classBefore", before);
    c.see("classAfter", after);
    c.see("storedTheme", stored);
    c.expect(/\blight\b/.test(before) && /\bdark\b/.test(after), `class went "${before}" -> "${after}"`);
    c.expect(stored === "dark", `localStorage theme is ${stored}`);
    await page.reload();
    c.expect(/\bdark\b/.test(await page.evaluate(() => document.documentElement.className)), "dark theme lost on reload");
    await page.screenshot({ path: path.join(OUT, "theme-dark.png") });
    return {};
  },

  async seo(page, c) {
    const robots = await page.request.get(`${BASE}/robots.txt`);
    const robotsText = await robots.text();
    c.expect(robots.status() === 200 && /Disallow: \/studio\//.test(robotsText), "robots.txt missing studio disallow");
    const sitemap = await page.request.get(`${BASE}/sitemap.xml`);
    const sitemapText = await sitemap.text();
    const urls = [...sitemapText.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    c.see("sitemapUrls", urls);
    c.expect(sitemap.status() === 200 && urls.some((u) => u.includes("/blog/")), "sitemap has no blog posts");
    return { text: robotsText + "\n" + urls.join("\n") };
  },

  async "og-image"(page, c) {
    await page.goto(`${BASE}/blog`);
    const slug = (await page.locator('main a[href^="/blog/"]').first().getAttribute("href")).split("/").pop();
    const og = await page.request.get(`${BASE}/blog/og/${slug}?slug=${slug}`);
    const ogBody = await og.body();
    c.see("slug", slug);
    c.see("status", og.status());
    c.see("contentType", og.headers()["content-type"]);
    c.see("bytes", ogBody.length);
    c.expect(og.status() === 200 && /image\/png/.test(og.headers()["content-type"] || ""), `og image: ${og.status()} ${og.headers()["content-type"]}`);
    fs.writeFileSync(path.join(OUT, "og-image.png"), ogBody);
    return {};
  },

  async agents(page, c) {
    // Public panel counts, read the way a visitor sees them.
    const counts = async () => {
      await page.goto(`${BASE}/guestbook`, { waitUntil: "networkidle" });
      const panel = page.locator('section[aria-labelledby="agents-heading"]');
      c.expect(await panel.isVisible(), "agent panel missing (is VERIFY_DATABASE_URL set?)");
      const rows = await panel.locator("tbody tr").evaluateAll((trs) =>
        trs.map((tr) => [tr.cells[0].innerText.split(" · ")[0].trim(), Number(tr.cells[1].innerText.replace(/,/g, ""))])
      );
      return { map: Object.fromEntries(rows), text: await panel.innerText() };
    };
    const UA = {
      gpt: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.2; +https://openai.com/gptbot",
      claude: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
      unknown: "Mozilla/5.0 (compatible; VerifySiteBot/1.0; +https://example.com)",
      chrome: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
      curl: "curl/8.5.0",
    };
    // A fresh documentation-range IP per run, so the once-per-hour rule does
    // not hide this run's visits. (On Vercel the platform sets x-real-ip; a
    // client cannot.)
    const ip = (n) => `198.51.100.${(Date.now() / 1000 + n * 37) % 250 | 0}`;
    const hit = (path, ua, addr) => page.request.get(`${BASE}${path}`, { headers: { "user-agent": ua, "x-real-ip": addr }, maxRedirects: 0 });

    const before = await counts();
    await hit("/", UA.gpt, ip(1));
    await hit("/blog", UA.gpt, ip(1)); // same agent, visitor and hour: not counted again
    await hit("/", UA.unknown, ip(2));
    await hit("/", UA.claude, ip(3)); // claims ClaudeBot from an address Anthropic did not publish
    await hit("/", UA.chrome, ip(4));
    await hit("/", UA.curl, ip(5));
    await hit("/wp-admin", UA.gpt, ip(6)); // not a page on this site: never counted
    await page.waitForTimeout(2000); // counting runs after the response
    const after = await counts();

    const delta = (name) => (after.map[name] || 0) - (before.map[name] || 0);
    c.see("delta", { GPTBot: delta("GPTBot"), "Other bots": delta("Other bots"), ClaudeBot: delta("ClaudeBot") });
    c.expect(delta("GPTBot") === 1, `GPTBot changed by ${delta("GPTBot")}, expected exactly 1`);
    c.expect(delta("Other bots") === 1, `Other bots changed by ${delta("Other bots")}, expected 1`);
    c.expect(delta("ClaudeBot") === 0, `unverified ClaudeBot claim changed the public count by ${delta("ClaudeBot")}`);
    const total = (m) => Object.values(m).reduce((a, b) => a + b, 0);
    c.expect(total(after.map) - total(before.map) === 2, `panel total changed by ${total(after.map) - total(before.map)}, expected 2 (browser, curl and /wp-admin must not count)`);
    c.expect(!after.text.includes("VerifySiteBot"), "unknown agent name shown publicly");
    await page.screenshot({ path: path.join(OUT, "agents.png"), fullPage: true });
    return { text: after.text.replace(/\d+/g, "#") };
  },

  // Signed-in flows against a local build only: mints a session cookie with
  // the local-only secret site.sh sets, so no real OAuth account is used.
  async "guestbook-signed-in"(page, c) {
    const secret = process.env.NEXTAUTH_SECRET || "verify-site-local-only";
    c.expect(!process.env.VERIFY_BASE_URL, "runs only against the local build");
    if (process.env.VERIFY_BASE_URL) return {};
    const { encode } = require("next-auth/jwt");
    const signInAs = async (uid, name) => {
      await page.context().clearCookies();
      const value = await encode({ token: { name, uid, sub: uid }, secret });
      await page.context().addCookies([{ name: "next-auth.session-token", value, url: BASE, httpOnly: true, sameSite: "Lax" }]);
      await page.goto(`${BASE}/guestbook`, { waitUntil: "load" });
    };
    const stamp = Date.now();
    const uid = `github:verify-${stamp}`;
    const who = `Verify ${stamp}`;
    const entries = page.locator("main ul > li");
    const form = page.getByLabel(/Sign the Guestbook|Update your message/);

    // Visitor signs, with markup and a hidden bidi override in the message.
    await signInAs(uid, who);
    await form.fill("<b>hello</b>\u202e from verify-site");
    await page.getByRole("button", { name: /Submit Message|Update Message/ }).click();
    await page.getByText("Saved. Thanks for stopping by!").waitFor({ timeout: 10000 });
    await page.reload({ waitUntil: "load" });
    const mine = entries.filter({ hasText: `${who}:` });
    c.expect((await mine.count()) === 1, `expected one entry for the visitor, found ${await mine.count()}`);
    const shown = (await mine.first().locator("p").innerText()).trim();
    c.see("shownEntry", shown);
    c.expect(shown.replace(/\s+/g, " ") === `${who}: <b>hello</b> from verify-site` || shown === `${who}:<b>hello</b> from verify-site`, `entry shown as ${JSON.stringify(shown)}`);
    c.expect((await mine.first().locator("b").count()) === 0, "markup in a message was rendered as HTML");
    c.expect(await page.getByRole("button", { name: "Remove" }).count() === 0, "a visitor sees owner Remove buttons");

    // An immediate edit hits the cooldown.
    await form.fill("edited too fast");
    await page.getByRole("button", { name: "Update Message" }).click();
    // Scoped to the form: Next.js also renders a hidden route-announcer alert.
    const alert = page.locator("#guestbook-help [role=alert]");
    await alert.waitFor({ timeout: 10000 });
    c.see("cooldownMessage", await alert.innerText());
    c.expect(/Try again in/.test(await alert.innerText()), "no cooldown message on a rapid edit");

    // Owner sees Remove buttons and the private review list.
    await signInAs("github:121631245", "Site Owner");
    c.expect((await page.getByRole("button", { name: "Remove" }).count()) > 0, "owner sees no Remove buttons");
    c.expect(await page.getByRole("heading", { name: "Owner only: agent review" }).isVisible(), "owner review section missing");
    await page.screenshot({ path: path.join(OUT, "guestbook-owner.png"), fullPage: true });

    // Visitor deletes their own entry.
    await signInAs(uid, who);
    await page.getByRole("button", { name: "Delete my message" }).click();
    await page.getByRole("button", { name: "Delete my message" }).waitFor({ state: "detached", timeout: 10000 });
    await page.reload({ waitUntil: "load" });
    c.expect((await entries.filter({ hasText: `${who}:` }).count()) === 0, "entry still shown after its author deleted it");
    await page.context().clearCookies();
    return {};
  },

  async guestbook(page, c) {
    const res = await page.goto(`${BASE}/guestbook`);
    c.see("status", res.status());
    c.expect(res.status() === 200, `GET /guestbook status ${res.status()}`);
    c.expect((await page.locator("h1").first().innerText()).trim() === "Guestbook", "guestbook h1 missing");
    const text = await mainText(page);
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Sign the Guestbook" }).click();
    const dialog = page.getByRole("dialog", { name: "Sign In" });
    c.expect(await dialog.isVisible(), "sign-in dialog did not open");
    const providers = (await dialog.innerText()).match(/Sign in with \w+/g) || [];
    c.see("providers", providers);
    c.expect(providers.join(",") === "Sign in with GitHub,Sign in with Google", `providers: ${providers.join(",")}`);
    // Wait for the open animation to finish so screenshots compare across runs.
    await dialog.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
    const box = await dialog.boundingBox();
    const vp = page.viewportSize();
    c.see("dialogCenterOffset", box ? [Math.round(box.x + box.width / 2 - vp.width / 2), Math.round(box.y + box.height / 2 - vp.height / 2)] : null);
    c.expect(box && Math.abs(box.x + box.width / 2 - vp.width / 2) <= 2 && Math.abs(box.y + box.height / 2 - vp.height / 2) <= 2, "sign-in dialog is not centered");
    await page.screenshot({ path: path.join(OUT, "guestbook.png"), fullPage: true });
    return { text };
  },

  async studio(page, c) {
    const res = await page.goto(`${BASE}/studio`, { waitUntil: "networkidle" });
    c.see("status", res.status());
    c.expect(res.status() === 200, `GET /studio status ${res.status()}`);
    // Signed out, a working Studio boots to "Choose login provider"; a broken one shows an error screen.
    // Match visible text: Studio's internal element names change between Sanity versions.
    const login = page.getByText(/login provider|log in|sign in/i).first();
    await login.waitFor({ timeout: 20000 }).catch(() => {});
    const text = (await page.locator("body").innerText()).replace(/\s+/g, " ").trim();
    c.see("studioText", text.slice(0, 300));
    c.expect(await login.isVisible(), "Studio did not reach its login screen");
    c.expect(!/error|something went wrong/i.test(text), "Studio shows an error screen");
    await page.screenshot({ path: path.join(OUT, "studio.png") });
    return {};
  },
};

async function main() {
  const wanted = process.argv.slice(2);
  const unknown = wanted.filter((j) => !journeys[j]);
  if (unknown.length) {
    console.error(`unknown journey(s): ${unknown.join(", ")}. Known: ${Object.keys(journeys).join(", ")}`);
    process.exit(2);
  }
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  // Re-running some journeys under the same run id updates them in place.
  const prior = (file) => (fs.existsSync(path.join(OUT, file)) ? JSON.parse(fs.readFileSync(path.join(OUT, file), "utf8")) : {});
  const results = prior("results.json");
  const snapshot = prior("snapshot.json");
  for (const name of wanted.length ? wanted : Object.keys(journeys)) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    const pageErrors = [];
    const consoleErrors = [];
    page.on("pageerror", (e) => pageErrors.push(String(e)));
    page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
    const c = new Check();
    try {
      const out = await journeys[name](page, c);
      if (out.text !== undefined) snapshot[name] = out.text.replace(/\s+/g, " ").trim();
    } catch (e) {
      c.failures.push(`threw: ${e.message.split("\n")[0]}`);
      await page.screenshot({ path: path.join(OUT, `${name}-error.png`), fullPage: true }).catch(() => {});
    }
    c.expect(pageErrors.length === 0, `uncaught page errors: ${pageErrors.join(" | ")}`);
    results[name] = { pass: c.failures.length === 0, failures: c.failures, observed: c.observed, consoleErrors };
    console.log(`${results[name].pass ? "PASS" : "FAIL"} ${name}${c.failures.length ? "  " + c.failures.join("; ") : ""}`);
    await context.close();
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify(results, null, 2));
  fs.writeFileSync(path.join(OUT, "snapshot.json"), JSON.stringify(snapshot, null, 2));
  console.log(`evidence: ${OUT}`);
  const ran = wanted.length ? wanted : Object.keys(journeys);
  process.exit(ran.every((n) => results[n].pass) ? 0 : 1);
}

main();
