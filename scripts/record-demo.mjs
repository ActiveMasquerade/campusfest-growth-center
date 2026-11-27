// Usage: npm run build && npm start (port 3123: next start -p 3123), then: npx -y -p playwright-core@1 node scripts/record-demo.mjs videos
// Requires a Chromium headless shell (npx playwright install chromium-headless-shell) and HF_TOKEN for the copilot steps.
// Records the Growth Center demo: dashboard tour + insight → recommendation → confirmed task → analytics update.
import { chromium } from "playwright-core";
import fs from "node:fs";

const BASE = "http://localhost:3123";
const OUT = process.argv[2] || "videos";
const root = process.env.HOME + "/.cache/ms-playwright";
const dir = `${root}/${fs.readdirSync(root).filter((x) => x.startsWith("chromium_headless_shell")).sort().at(-1)}`;
const sub = fs.readdirSync(dir).find((x) => x.startsWith("chrome"));
const exe = `${dir}/${sub}/${fs.readdirSync(`${dir}/${sub}`).includes("chrome-headless-shell") ? "chrome-headless-shell" : "headless_shell"}`;

const b = await chromium.launch({ executablePath: exe });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir: OUT, size: { width: 1440, height: 900 } } });
const p = await ctx.newPage();
p.on("dialog", (d) => d.accept());
const log = [];
const t0 = Date.now();
const mark = (s) => { const t = ((Date.now() - t0) / 1000).toFixed(0); log.push(`${t}s  ${s}`); console.log(`${t}s  ${s}`); };

async function caption(text) {
  mark(text);
  await p.evaluate((t) => {
    let el = document.getElementById("demo-cap");
    if (!el) {
      el = document.createElement("div");
      el.id = "demo-cap";
      el.style.cssText = "position:fixed;left:24px;bottom:24px;z-index:9999;max-width:860px;background:rgba(15,23,42,.92);color:#fff;font:600 18px/1.4 system-ui,sans-serif;padding:12px 18px;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.25)";
      document.body.appendChild(el);
    }
    el.textContent = t;
  }, text);
}
const wait = (ms) => p.waitForTimeout(ms);
async function go(path, cap, hold = 3500) {
  await p.goto(BASE + path, { waitUntil: "networkidle" });
  if (cap) await caption(cap);
  await wait(hold);
}
async function scroll(px, hold = 2500) { await p.mouse.wheel(0, px); await wait(hold); }

async function ask(q, cap) {
  await caption(cap ?? `Ask: “${q}”`);
  const box = p.getByPlaceholder("Ask a question or give an instruction…");
  await box.click();
  await box.pressSequentially(q, { delay: 18 });
  await p.getByRole("button", { name: "Send" }).click();
  await p.getByText("Analysing with tools…").waitFor({ state: "visible", timeout: 10000 }).catch(() => {});
  await p.getByText("Analysing with tools…").waitFor({ state: "hidden", timeout: 180000 });
  await wait(600);
  // scroll the chat to show the start of the latest answer, then read down
  await p.evaluate(() => {
    const pane = document.querySelector("aside .overflow-y-auto");
    const msgs = pane?.querySelectorAll(":scope > div");
    const last = msgs?.[msgs.length - 2];
    if (pane && last) pane.scrollTop = last.offsetTop - 70;
  });
  await wait(4500);
  await p.evaluate(() => { const pane = document.querySelector("aside .overflow-y-auto"); if (pane) pane.scrollBy({ top: 380, behavior: "smooth" }); });
  await wait(4000);
}

// ---------------------------------------------------------------- 1. Dashboard tour
await go("/", "Growth Center · CampusFest 2025 original data, as of 20 Apr 2025 (end of day IST). External people only, verified & deduplicated.", 5000);
await caption("2,050 unique verified visitors = 1,925 registered + 125 walk-ins → 93.2% of the 2,200 target. Net spend ₹2,74,000; ₹133.7 per visitor.");
await wait(5000);
await scroll(700, 1500);
await caption("People funnel (left) is kept separate from anonymous reach (right): impressions and clicks are events, never people.");
await wait(5000);
await scroll(600, 1500);
await caption("Pace vs target: the target curve steps up on 15 Mar when the revised plan takes effect.");
await wait(4500);
await scroll(700, 1500);
await caption("Campaign health flags come from editable Scale / Change / Stop rules. Paid Social = Stop (opt-out 12.2% > 10%).");
await wait(5000);

await go("/?asOf=2025-03-01", "Time travel: as of 1 Mar 2025 the launch plan is in effect, and an off-pace alert fires (registrations >15% behind the curve).", 6000);
await go("/campaigns", "Campaigns: every KPI from the brief, live and sortable, with the health flag and reason.", 5500);
await go("/campaigns/C02", "Drill-down: Paid Social. ₹/reg rose ₹113 → ₹199 Feb→Mar, show rate 50%, ₹274 per visitor.", 5500);
await scroll(600, 4000);
await go("/diagnose", "Diagnose: biggest drop-off is registered → attended (875 people), concentrated in Paid Social and Creators.", 5500);
await scroll(650, 1200);
await caption("Engagement vs show rate is labelled correlational. Nurture email made no measurable difference (69.0% vs 68.7%).");
await wait(5500);

// ---------------------------------------------------------------- 2. Copilot workflow
await go("/", "Before the workflow: next-edition projection from current budgets = 2,247 attendees.", 1500);
await scroll(2000, 1500);
await wait(3000);
await p.getByRole("button", { name: "Ask the Growth Copilot" }).click();
await wait(1000);
await ask("Which campaign is our biggest problem?", "Copilot step 1 — insight: “Which campaign is our biggest problem?” (tools compute every number)");
await ask("What if we move ₹30k from Paid Social to Referrals and Clubs?", "Step 2 — recommendation: the planning model runs the what-if and states its assumptions.");
await ask("Do it and make a task for Arjun to cut paid by Friday.", "Step 3 — execution: the copilot only drafts. Nothing is written until the user confirms.");
await caption("User confirms each draft card → written to the database and the audit log (via copilot).");
for (;;) {
  const btn = p.getByRole("button", { name: "Confirm", exact: true }).first();
  if (!(await btn.isVisible().catch(() => false))) break;
  await btn.click();
  await wait(1500);
}
await wait(2500);
await p.getByRole("button", { name: "Close copilot" }).click();
await go("/", "Step 4 — analytics update: the projection recomputed from the database right after confirmation.", 1000);
await scroll(2000, 1500);
await wait(5000);
await go("/execution", "The task is in the tracker (source = ai) and every change is in the audit log with before → after.", 4000);
await scroll(2600, 4500);

await go("/", null, 500);
await p.getByRole("button", { name: "Ask the Growth Copilot" }).click();
await wait(800);
await ask("Will this improve NPS?", "Honest uncertainty: the dataset has no NPS or satisfaction data, so the copilot says it can't answer.");
await caption("Growth Center: one metrics layer for dashboard + copilot, persistent audited edits, confirm-before-write AI actions.");
await wait(4000);

await ctx.close();
await b.close();
fs.writeFileSync(`${OUT}/timeline.txt`, log.join("\n") + "\n");
console.log("done");
