// Limits the welcome form and its resolver share. No imports, so the
// browser bundle can read them without pulling in server code.

/** Most characters of pasted design text a page is made from. */
export const MAX_PASTE = 20_000;

/** Most characters in a page title, as Confluence allows. */
export const MAX_TITLE = 255;
