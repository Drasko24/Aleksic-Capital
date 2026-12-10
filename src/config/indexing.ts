// Indeksiranje je odvojeno od demo moda: sajt je noindex dok SITE_INDEXABLE nije tačno "true" (podrazumijevano noindex).
// Čita se pri renderu robots.txt i pri gradnji statičkih stranica (metadata), pa vrijednost mora biti postavljena i u buildu.
export const isIndexable = (env: Record<string, string | undefined> = process.env): boolean => env.SITE_INDEXABLE === 'true';
