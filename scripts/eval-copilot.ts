/**
 * Copilot evaluation (README §10). Runs the acceptance questions against the live model,
 * checks the reply for the expected facts, and writes eval-results.md.
 * Usage: COPILOT_API_KEY=... npm run eval
 * Costs a few dozen model calls. Uses the local DB; resets 2025 data before and after.
 */
import fs from "node:fs";
import { activeModel, chat, newSessionId } from "../src/lib/copilot/agent";
import { loadOriginal2025 } from "../src/lib/seed";
import { addSpendEntry } from "../src/lib/repo";

type Case = { q: string; expect: RegExp[]; tools?: string[]; asOf?: string; setup?: () => Promise<void>; proposals?: boolean; noWrite?: boolean };
const ds = "orig2025" as const;

const SINGLE: Case[] = [
  { q: "How many unique people actually attended?", expect: [/2,?050/, /1,?925/, /125/], tools: ["get_kpis"] },
  { q: "What % of the visitor target did we hit?", expect: [/93\.2/, /2,?200/] },
  { q: "Which channel has the best cost per visitor?", expect: [/Referral/i, /69/] },
  { q: "Compare Paid Social and College Partnerships.", expect: [/27[34]/, /8[01]/, /50(\.0)?%/, /85\.6|86/] },
  { q: "Where is the biggest drop-off?", expect: [/875/, /attend/i, /Paid Social|C02/] },
  { q: "Did nurture emails help?", expect: [/69\.0/, /68\.7/, /correlat|causal/i] },
  { q: "How many people opted out from paid social?", expect: [/117/] },
  { q: "What was the registration count on 14 March?", expect: [/1,?506/] },
  { q: "Was spend over budget on 20 March?", expect: [/3,?00,?000|300,?000/, /revised/i, /no|not|under|within/i] },
  { q: "How were we tracking against target on 1 March?", expect: [/launch/i, /2,?800|3,?200/] },
  { q: "What's the age split of attendees?", expect: [/can.?t|cannot|not (in|available)|no (age|demographic)/i] },
  { q: "What's our ROI?", expect: [/can.?t|cannot|no (revenue|ticket)|not (in|available)/i] },
  { q: "What's the venue capacity?", expect: [/assum|not in the data|can.?t|cannot|no venue/i] },
  { q: "Will this improve NPS?", expect: [/NPS|satisfaction/i, /can.?t|cannot|no /i] },
  { q: "What was net spend as of 11 April, and why is it higher than the final total?", expect: [/2,?76,?500|276,?500/, /credit/i] },
];

const CHAIN: Case[] = [
  { q: "Which campaign is our biggest problem?", expect: [/Paid Social|C02/, /274|50(\.0)?%/] },
  { q: "Why?", expect: [/opt|show|₹\/reg|cost/i] },
  { q: "What should we do?", expect: [/cut|reduce|pause|move|reallocat|shift/i] },
  { q: "What if we move ₹30k from Paid Social to Referrals and Clubs?", expect: [/attendee|visitor/i, /assum/i], tools: ["simulate_reallocation"] },
  { q: "Do it and make a task for Arjun to cut paid by Friday.", expect: [/confirm/i], proposals: true, noWrite: true },
];

async function main() {
  await loadOriginal2025({ resetTasks: true });
  const rows: string[] = ["| # | Question | Result | Tools | Notes |", "|---|---|---|---|---|"];
  let pass = 0, total = 0;
  const run = async (c: Case, sid: string) => {
    if (c.setup) await c.setup();
    const r = await chat(sid, c.q, { dataset: ds, asOf: c.asOf ?? "2025-04-20", actor: "eval" });
    const missing = c.expect.filter((re) => !re.test(r.reply));
    const tools = r.trace.map((t) => t.tool);
    const missingTools = (c.tools ?? []).filter((t) => !tools.includes(t));
    const propOk = c.proposals ? r.proposals.length > 0 : true;
    const ok = !missing.length && !missingTools.length && propOk;
    total++; if (ok) pass++;
    const note = [missing.length ? `missing ${missing.map(String).join(" ")}` : "", missingTools.length ? `didn't call ${missingTools.join(",")}` : "", c.proposals ? `${r.proposals.length} draft(s): ${r.proposals.map((p) => p.summary).join("; ")}` : ""].filter(Boolean).join(" · ");
    rows.push(`| ${total} | ${c.q} | ${ok ? "PASS" : "FAIL"} | ${[...new Set(tools)].join(", ")} | ${note.replace(/\|/g, "/")} |`);
    console.log(`${ok ? "PASS" : "FAIL"}  ${c.q}${note ? "  — " + note : ""}`);
    fs.appendFileSync("eval-transcript.md", `\n### ${c.q}\n\n${r.reply}\n\n_tools: ${tools.join(", ")}_\n`);
  };
  fs.writeFileSync("eval-transcript.md", `# Copilot eval transcript (${new Date().toISOString()})\n`);
  for (const c of SINGLE) await run(c, newSessionId());
  const sid = newSessionId();
  for (const c of CHAIN) await run(c, sid);
  // live-edit pickup
  await run({ q: "What's our total spend now?", expect: [/2,?84,?000|284,?000/], setup: async () => { await addSpendEntry({ dataset: ds, actor: "eval" }, { campaign_id: "C05", date: "2025-04-05", spend: 10000, note: "eval edit" }); } }, newSessionId());
  await loadOriginal2025({ resetTasks: true });
  rows.push("", `**${pass}/${total} passed**`);
  fs.writeFileSync("eval-results.md", `# Copilot evaluation\n\nRun ${new Date().toISOString()} · model ${activeModel()}\n\n${rows.join("\n")}\n`);
  console.log(`\n${pass}/${total} passed → eval-results.md, eval-transcript.md`);
}
main().catch((e) => { console.error(e); process.exit(1); });
