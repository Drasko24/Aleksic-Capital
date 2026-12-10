/** Čista logika banera: flag u konfiguraciji uključen I bar jedan objavljen `is_demo` oglas. */
export const demoNoticeVisible = (flag: boolean, published: readonly { isDemo: boolean }[]): boolean => flag && published.some((p) => p.isDemo);
