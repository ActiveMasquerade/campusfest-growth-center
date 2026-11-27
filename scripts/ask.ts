import { chat, newSessionId } from "../src/lib/copilot/agent";
(async () => {
  const sid = process.env.SID || newSessionId();
  const ds = (process.env.DS as "orig2025" | "plan2026") || "orig2025";
  for (const qn of process.argv.slice(2)) {
    const t = Date.now();
    const r = await chat(sid, qn, { dataset: ds, asOf: process.env.ASOF || (ds === "orig2025" ? "2025-04-20" : "2026-02-01"), actor: "test" });
    console.log(`\n=== Q: ${qn}  (${((Date.now() - t) / 1000).toFixed(1)}s, stop=${r.stop_reason})`);
    console.log("tools:", r.trace.map((x) => `${x.tool}${x.ok ? "" : "(ERR " + x.preview + ")"}`).join(", "));
    if (r.proposals.length) console.log("proposals:", JSON.stringify(r.proposals.map((p) => p.summary)));
    console.log(r.reply);
  }
  console.log("\nSID", sid);
})();
