import { loadOriginal2025, seedPlan2026 } from "../src/lib/seed";
(async () => {
  const which = process.argv[2] ?? "all";
  if (which === "all" || which === "2025") console.log("2025 import report", await loadOriginal2025({ resetTasks: true }));
  if (which === "all" || which === "2026") { await seedPlan2026(); console.log("2026 plan seeded"); }
})();
