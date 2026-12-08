// Start-guard: u produkciji aplikacija ne starta sa lokalnim/praznim SMTP hostom (start-guard.ts, mail.ts).
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { runStartGuard } = await import('@/lib/server/start-guard');
    runStartGuard();
    // Cleanup (plan §9): ne radi tokom builda ni bez baze; više instanci je bezbjedno (advisory lock).
    if (process.env.NEXT_PHASE !== 'phase-production-build' && process.env.DATABASE_URL) {
      const { startCleanupSchedule } = await import('@/lib/server/cleanup');
      const { getSql } = await import('@/lib/server/db');
      startCleanupSchedule(getSql);
    }
  }
}
