// The same ES modules run under /assets/ on the custom domain and offline,
// and under /<repository>/assets/ on GitHub Pages.
const base=new URL('../',import.meta.url).pathname.slice(0,-1);
export const sitePath=route=>base+route;
export const currentRoute=()=>location.pathname.slice(base.length);
