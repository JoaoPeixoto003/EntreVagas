/* global localStorage, matchMedia, document */
(() => {
  let saved;
  try {
    saved = localStorage.getItem("entrevagas-theme");
  } catch {
    // The system preference is available with local storage blocked.
  }
  const dark =
    saved === "dark" ||
    (saved !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
})();
