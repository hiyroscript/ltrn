/* ---- dev-config.js ---- */
/* Developer build only: tools/build-release.sh deletes this file from the release.
   Loaded first so that game.js saves under its own key and never touches a player's real save. */
window.LTRN_DEV = { saveKey: "lightstranslocation.dev.v1" };
