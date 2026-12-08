// Start-guard: u produkciji aplikacija ne starta sa lokalnim/praznim SMTP hostom (mail.ts, assertMailConfig).
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { assertMailConfig } = await import('@/lib/server/mail');
    assertMailConfig();
  }
}
