/* Test hook for test-host-wide.html: ?w=<px> sets the width of the container around the AI search field. */
(function () {
  var w = Number(new URLSearchParams(location.search).get("w"));
  if (w > 0) document.getElementById("frame").style.width = w + "px";
})();
