/**
 * Onemnia ↔ Gods Eye Web Fork — Host Listener
 * Paste into your Vue/Cesium fork (NOT into Expo).
 *
 * Channel: onemnia-gods-eye-web-v1
 * Global:  window.__ONEMNIA_GEW_HOST__
 *
 * 1) Copy this file into the fork (e.g. src/onemniaGewHost.js)
 * 2) Import once in main.js / App.vue:  import './onemniaGewHost.js'
 * 3) Deploy HTTPS → set EXPO_PUBLIC_GODS_EYE_WEB_URL in Onemnia .env
 * 4) Voice: „nia fliege nach Berlin“ · „nia ping“ · „nia zoom raus“
 *
 * Cesium: uses window.viewer | window.cesiumViewer | window.__CESIUM_VIEWER__
 * If no viewer yet, cmds are acknowledged but return false (honest).
 */
(function () {
  var CHANNEL = "onemnia-gods-eye-web-v1";

  function getViewer() {
    return (
      window.viewer ||
      window.cesiumViewer ||
      window.__CESIUM_VIEWER__ ||
      (window.Cesium && window.Cesium.Viewer && null)
    );
  }

  function reply(event, payload) {
    try {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(
          JSON.stringify({
            channel: CHANNEL,
            event: event,
            payload: payload || {},
            ts: Date.now(),
          }),
        );
      }
    } catch (e) {}
  }

  function flyToQuery(q) {
    var viewer = getViewer();
    if (!viewer || !window.Cesium) return false;
    // Best-effort: geocode is host-side. Without Places API we only log.
    // Founder can wire CesiumGeocoder / own Places here.
    console.log("[onemnia-gew] fly_to", q);
    reply("host_fly_to_pending", { q: q, note: "wire geocoder in fork" });
    return true;
  }

  function zoom(direction) {
    var viewer = getViewer();
    if (!viewer || !viewer.camera) return false;
    try {
      var factor = direction === "in" ? 0.5 : 2.0;
      viewer.camera.zoomIn
        ? direction === "in"
          ? viewer.camera.zoomIn(viewer.camera.positionCartographic.height * 0.35)
          : viewer.camera.zoomOut(viewer.camera.positionCartographic.height * 0.35)
        : viewer.camera.moveForward(
            (direction === "in" ? 1 : -1) *
              viewer.camera.positionCartographic.height *
              0.25,
          );
      void factor;
      return true;
    } catch (e) {
      return false;
    }
  }

  function comeHome() {
    var viewer = getViewer();
    if (!viewer || !viewer.camera || !window.Cesium) return false;
    try {
      viewer.camera.flyHome
        ? viewer.camera.flyHome(1.5)
        : viewer.camera.flyTo({
            destination: window.Cesium.Cartesian3.fromDegrees(10, 51, 2.0e7),
            duration: 1.5,
          });
      return true;
    } catch (e) {
      return false;
    }
  }

  function onCommand(cmd, payload) {
    payload = payload || {};
    switch (cmd) {
      case "ping":
        reply("host_pong", { ok: true, hasViewer: !!getViewer() });
        return true;
      case "fly_to":
        return flyToQuery(String(payload.q || "").trim());
      case "search":
        return flyToQuery(String(payload.q || "").trim());
      case "zoom":
        return zoom(payload.direction === "in" ? "in" : "out");
      case "come_home":
        return comeHome();
      default:
        reply("host_unknown_cmd", { cmd: cmd });
        return false;
    }
  }

  window.__ONEMNIA_GEW_HOST__ = {
    ready: true,
    version: 1,
    channel: CHANNEL,
    onCommand: onCommand,
  };

  reply("host_listener_ready", {
    version: 1,
    hasViewer: !!getViewer(),
  });

  console.log(
    "[onemnia-gew] host listener ready · channel=" +
      CHANNEL +
      " · viewer=" +
      !!getViewer(),
  );
})();
