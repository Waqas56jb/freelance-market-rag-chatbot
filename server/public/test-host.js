/* Test host only: the cookie bar disappears when accepted, so the widget icon should move back down. */
document.getElementById("cookie-ok").addEventListener("click", () => {
  document.getElementById("cookie-bar").hidden = true;
});
