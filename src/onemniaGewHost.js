/**
 * Onemnia ↔ Gods Eye Web Fork — Host Listener v2
 * Channel: onemnia-gods-eye-web-v1
 * Global:  window.__ONEMNIA_GEW_HOST__
 *
 * Bound from app/tools.js with live viewer + searchAndFlyTo
 * (GEV place search / Photon / Nominatim — real camera fly).
 */
import { applyStartView, START_VIEW } from './camera.js';
import { cameraOf } from './render/rendererOf.js';

const CHANNEL = 'onemnia-gods-eye-web-v1';
const HOST_VERSION = 2;

/** @type {{ viewer?: unknown, searchAndFlyTo?: Function } | null} */
let runtime = null;

function reply(event, payload) {
  try {
    if (window.ReactNativeWebView?.postMessage) {
      window.ReactNativeWebView.postMessage(
        JSON.stringify({
          channel: CHANNEL,
          event,
          payload: payload || {},
          ts: Date.now(),
        }),
      );
    }
  } catch {
    /* soft */
  }
}

/**
 * Call once when the Cesium/GEV viewer is ready.
 * @param {{ viewer: unknown, searchAndFlyTo: Function }} next
 */
export function bindOnemniaGewRuntime(next) {
  runtime = next && next.viewer ? next : null;
  if (window.__ONEMNIA_GEW_HOST__) {
    window.__ONEMNIA_GEW_HOST__.ready = Boolean(runtime);
    window.__ONEMNIA_GEW_HOST__.bound = Boolean(runtime);
  }
  reply('host_runtime_bound', {
    ok: Boolean(runtime),
    hostVersion: HOST_VERSION,
  });
  console.log(
    '[onemnia-gew] runtime ' +
      (runtime ? 'bound' : 'cleared') +
      ' · viewer=' +
      Boolean(runtime?.viewer) +
      ' · searchAndFlyTo=' +
      typeof runtime?.searchAndFlyTo,
  );
}

async function flyToQuery(q) {
  q = String(q || '').trim();
  if (!q) {
    reply('host_fly_to_fail', { q, reason: 'empty' });
    return false;
  }
  if (!runtime?.viewer || typeof runtime.searchAndFlyTo !== 'function') {
    reply('host_fly_to_fail', {
      q,
      reason: 'runtime_unbound',
      note: 'Wait for globe init, then retry',
    });
    return false;
  }

  reply('host_fly_to_pending', { q });
  try {
    const result = await runtime.searchAndFlyTo(runtime.viewer, q);
    if (!result || result === 'cancelled' || result?.cancelled) {
      reply('host_fly_to_fail', { q, reason: 'geocode_miss_or_cancel' });
      return false;
    }
    reply('host_fly_to_ok', {
      q,
      label: result.label || q,
      latitude: result.latitude,
      longitude: result.longitude,
      source: 'gev_searchAndFlyTo',
      camera: true,
    });
    return true;
  } catch (err) {
    reply('host_fly_to_fail', {
      q,
      reason: 'geocode_error',
      message: String(err?.message || err || 'fail'),
    });
    return false;
  }
}

function zoom(direction) {
  if (!runtime?.viewer) {
    reply('host_zoom_fail', { direction, reason: 'runtime_unbound' });
    return false;
  }
  try {
    const camera = cameraOf(runtime.viewer);
    const pose = camera.pose?.() || camera.getPose?.();
    const height =
      Number(pose?.height) ||
      Number(pose?.position?.height) ||
      1_000_000;
    const factor = direction === 'in' ? 0.55 : 1.85;
    const nextHeight = Math.min(
      START_VIEW.height,
      Math.max(80, height * factor),
    );
    const lon = Number(pose?.lon ?? pose?.longitude ?? 10);
    const lat = Number(pose?.lat ?? pose?.latitude ?? 51);
    const heading = Number(pose?.heading ?? 0);
    const pitch = Number(pose?.pitch ?? -0.7);

    if (typeof camera.flyTo === 'function') {
      camera.flyTo({
        destination: { lon, lat, height: nextHeight },
        orientation: { heading, pitch, roll: 0 },
        duration: 0.85,
      });
    } else if (typeof camera.setView === 'function') {
      camera.setView({
        destination: { lon, lat, height: nextHeight },
        orientation: { heading, pitch, roll: 0 },
      });
    } else {
      reply('host_zoom_fail', { direction, reason: 'no_camera_api' });
      return false;
    }
    reply('host_zoom_ok', { direction, height: nextHeight });
    return true;
  } catch (err) {
    reply('host_zoom_fail', {
      direction,
      message: String(err?.message || err || 'fail'),
    });
    return false;
  }
}

function comeHome() {
  if (!runtime?.viewer) {
    reply('host_come_home_fail', { reason: 'runtime_unbound' });
    return false;
  }
  try {
    const camera = cameraOf(runtime.viewer);
    if (typeof camera.flyTo === 'function') {
      camera.flyTo({
        destination: {
          lon: START_VIEW.lon,
          lat: START_VIEW.lat,
          height: START_VIEW.height,
        },
        orientation: { heading: 0, pitch: -Math.PI / 2, roll: 0 },
        duration: 1.6,
      });
    } else {
      applyStartView(runtime.viewer, START_VIEW);
    }
    reply('host_come_home_ok', {});
    return true;
  } catch (err) {
    reply('host_come_home_fail', {
      message: String(err?.message || err || 'fail'),
    });
    return false;
  }
}

function onCommand(cmd, payload = {}) {
  switch (cmd) {
    case 'ping':
      reply('host_pong', {
        ok: true,
        hasViewer: Boolean(runtime?.viewer),
        bound: Boolean(runtime),
        hostVersion: HOST_VERSION,
        geocode: true,
      });
      return true;
    case 'fly_to':
      void flyToQuery(String(payload.q || '').trim());
      return true;
    case 'search':
      void flyToQuery(String(payload.q || '').trim());
      return true;
    case 'zoom':
      return zoom(payload.direction === 'in' ? 'in' : 'out');
    case 'come_home':
      return comeHome();
    default:
      reply('host_unknown_cmd', { cmd });
      return false;
  }
}

window.__ONEMNIA_GEW_HOST__ = {
  ready: false,
  bound: false,
  version: HOST_VERSION,
  channel: CHANNEL,
  geocode: true,
  onCommand,
  bind: bindOnemniaGewRuntime,
};

reply('host_listener_ready', {
  version: HOST_VERSION,
  hasViewer: false,
  geocode: true,
  awaitingRuntime: true,
});

console.log(
  '[onemnia-gew] host v' + HOST_VERSION + ' · awaiting runtime bind · ' + CHANNEL,
);
