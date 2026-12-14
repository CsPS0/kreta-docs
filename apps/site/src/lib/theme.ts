export const THEME_KEY = "theme";

/**
 * Runs in <head> before anything is drawn, so a stored choice never flashes the other theme.
 * Without a stored choice there is no data-theme, and the stylesheet follows the system.
 */
export const THEME_SCRIPT =
  `try{var t=localStorage.getItem("${THEME_KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;
