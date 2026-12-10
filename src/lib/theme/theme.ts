/**
 * Day/Night theme — storage key and the pre-paint script.
 *
 * The visitor's choice lives in localStorage and is mirrored on <html data-theme="night">.
 * Daytime is the default (no attribute). THEME_INIT_SCRIPT runs synchronously in <head>
 * before first paint, so a returning night visitor never sees a day flash.
 */
export const THEME_STORAGE_KEY = 'ac:theme:v1';
export type Theme = 'day' | 'night';

export const THEME_INIT_SCRIPT = `try{if(localStorage.getItem('${THEME_STORAGE_KEY}')==='night')document.documentElement.setAttribute('data-theme','night')}catch(e){}`;
