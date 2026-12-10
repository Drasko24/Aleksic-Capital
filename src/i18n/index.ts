/**
 * Localisation entry point. The site is currently published only in
 * Montenegrin (Latin script, Ijekavian). UI strings live in dictionaries so
 * that another locale can be added later without touching components.
 * No language switch is rendered until a second locale actually exists.
 */
import { me } from './me';

export type Messages = typeof me;
export const locale = 'sr-Latn-ME';
export const htmlLang = 'sr-Latn-ME';
export const messages: Messages = me;
