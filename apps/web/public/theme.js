/* global localStorage, matchMedia, document */
(() => {
  let saved;
  try {
    saved = localStorage.getItem("entrevagas-theme");
    document.documentElement.toggleAttribute(
      "data-native-cursor",
      localStorage.getItem("entrevagas-native-cursor") === "true",
    );
  } catch {
    // The system preference is available with local storage blocked.
  }
  const dark =
    saved === "dark" ||
    (saved !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
})();
