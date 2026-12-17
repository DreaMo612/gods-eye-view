/**
 * Onemnia ↔ Gods Eye Web Fork — Host Listener v3
 * Channel: onemnia-gods-eye-web-v1
 * Global:  window.__ONEMNIA_GEW_HOST__
 *
 * Bound from app/tools.js after voice/camera verbs ready:
 * viewer · searchAndFlyTo · styleManager · moveCamera
 */
import { applyStartView, START_VIEW } from './camera.js';
import { cameraOf } from './render/rendererOf.js';
import {
  initCameraVerbs,
  interruptCameraMotion,
  moveCamera,
} from './cameraVerbs.js';

const CHANNEL = 'onemnia-gods-eye-web-v1';
const HOST_VERSION = 3;
const SAT_ON_STACK = 'esri-imagery';
const SAT_OFF_STACK = 'osm';

/** @type {{
 *   viewer?: unknown,
 *   searchAndFlyTo?: Function,
 *   styleManager?: { setMapStack?: Function, getMapStack?: Function },
 * } | null} */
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
 * @param {{
 *   viewer: unknown,
 *   searchAndFlyTo: Function,
 *   styleManager?: { setMapStack?: Function },
 * } | null} next
 */
export function bindOnemniaGewRuntime(next) {
  runtime = next && next.viewer ? next : null;
  if (runtime?.viewer) {
    try {
      initCameraVerbs(runtime.viewer, null, {});
    } catch {
      /* voice may already own verbs */
    }
  }
  if (window.__ONEMNIA_GEW_HOST__) {
    window.__ONEMNIA_GEW_HOST__.ready = Boolean(runtime);
    window.__ONEMNIA_GEW_HOST__.bound = Boolean(runtime);
    window.__ONEMNIA_GEW_HOST__.version = HOST_VERSION;
  }
  reply('host_runtime_bound', {
    ok: Boolean(runtime),
    hostVersion: HOST_VERSION,
    orbitSat: true,
  });
  console.log(
    '[onemnia-gew] runtime ' +
      (runtime ? 'bound' : 'cleared') +
      ' · v' +
      HOST_VERSION +
      ' · orbit/sat',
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
      Number(pose?.height) || Number(pose?.position?.height) || 1_000_000;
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
    interruptCameraMotion('onemnia-come-home');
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

function runOrbit(action) {
  if (!runtime?.viewer) {
    reply('host_orbit_fail', { action, reason: 'runtime_unbound' });
    return false;
  }
  try {
    if (action === 'stop') {
      const result = moveCamera({ motion: 'stop' });
      reply('host_orbit_ok', { action: 'stop', result });
      return Boolean(result?.ok !== false);
    }
    const result = moveCamera({
      motion: 'orbit',
      mode: 'continuous',
      direction: 'right',
      speed: 'normal',
    });
    reply('host_orbit_ok', {
      action: 'start',
      ok: Boolean(result?.ok),
      armed: result?.armed || null,
      error: result?.error || null,
    });
    return Boolean(result?.ok);
  } catch (err) {
    reply('host_orbit_fail', {
      action,
      message: String(err?.message || err || 'fail'),
    });
    return false;
  }
}

async function runSat(on) {
  if (!runtime?.styleManager?.setMapStack) {
    reply('host_sat_fail', { reason: 'no_style_manager' });
    return false;
  }
  try {
    let next = SAT_ON_STACK;
    if (on === false) next = SAT_OFF_STACK;
    else if (on === true) next = SAT_ON_STACK;
    else {
      const current =
        runtime.getActiveMapStack?.() ||
        runtime.styleManager.mapStackController?.getActiveId?.() ||
        null;
      next = current === SAT_ON_STACK ? SAT_OFF_STACK : SAT_ON_STACK;
    }
    await runtime.styleManager.setMapStack(next);
    const enabled = next === SAT_ON_STACK;
    reply('host_sat_ok', { on: enabled, stack: next });
    return true;
  } catch (err) {
    reply('host_sat_fail', {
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
        orbitSat: true,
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
    case 'orbit':
      return runOrbit(payload.action === 'stop' ? 'stop' : 'start');
    case 'sat':
      void runSat(
        payload.on === true ? true : payload.on === false ? false : null,
      );
      return true;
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
  orbitSat: true,
  onCommand,
  bind: bindOnemniaGewRuntime,
};

reply('host_listener_ready', {
  version: HOST_VERSION,
  hasViewer: false,
  geocode: true,
  orbitSat: true,
  awaitingRuntime: true,
});

console.log(
  '[onemnia-gew] host v' +
    HOST_VERSION +
    ' · orbit/sat · awaiting runtime · ' +
    CHANNEL,
);
