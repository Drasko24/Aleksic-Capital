// Start-guard: u produkciji aplikacija ne starta sa lokalnim/praznim SMTP hostom (start-guard.ts, mail.ts).
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { runStartGuard } = await import('@/lib/server/start-guard');
    runStartGuard();
  }
}
