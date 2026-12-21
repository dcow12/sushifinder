export const THEME_KEY = "sf-theme";
export const DARK = "(prefers-color-scheme: dark)";

/** Runs before the first paint, so a dark page never flashes light. theme.ts does the same later on. */
export const themeScript = `(function(d){try{var t=localStorage.getItem("${THEME_KEY}")}catch(e){}d.dataset.theme=t==="dark"||t==="light"?t:matchMedia("${DARK}").matches?"dark":"light"})(document.documentElement);`;
