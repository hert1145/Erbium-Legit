  const AIM_ASSIST_RANGE = 64;
  const AIM_ASSIST_CONE = 4.5 * Math.PI / 180;
  const AIM_ASSIST_DAMPING = 0.08;
  let aimAssistWeight = 0;

  function aimAssistSens() {
    try { if (typeof Sens !== 'undefined' && Sens) return Sens; } catch (error) { }
    try { return window.Sens || null; } catch (error) { return null; }
  }

  function aimAssistReady(game) {
    if (!cfg.aimAssist) return false;
    if (!game || game.state !== 'play') return false;
    const player = game.player;
    if (!player || player.dead || player.deathTime > 0) return false;
    if (game.ui && game.ui.screen) return false;
    try { if (document.hidden) return false; } catch (error) { }
    return true;
  }

  function aimAssistEye(game) {
    const player = game && game.player;
    const pos = player && player.pos;
    if (!Array.isArray(pos) || pos.length < 3 || !pos.slice(0, 3).every(Number.isFinite)) return null;
    let height = 1.62;
    try {
      if (typeof player.eye === 'function') {
        const value = Number(player.eye());
        if (Number.isFinite(value)) height = value;
      } else if (Number.isFinite(player.eyeH)) {
        height = player.eyeH;
      }
    } catch (error) { }
    return [pos[0], pos[1] + height, pos[2]];
  }

  function aimAssistForward(game) {
    try {
      if (typeof game.lookDir === 'function') {
        const dir = game.lookDir();
        if (Array.isArray(dir) && dir.length >= 3 && dir.slice(0, 3).every(Number.isFinite)) return [dir[0], dir[1], dir[2]];
      }
    } catch (error) { }
    const player = game && game.player;
    const yaw = Number(player && player.yaw) || 0;
    const pitch = Number(player && player.pitch) || 0;
    const cosPitch = Math.cos(pitch);
    return [-Math.sin(yaw) * cosPitch, Math.sin(pitch), -Math.cos(yaw) * cosPitch];
  }

  function aimAssistEntityVisible(entity) {
    if (!entity || entity.type !== 'player') return false;
    if (entity.dead || entity.deathTime > 0 || entity.invisible || entity.xzFig === true || entity.ghost === true) return false;
    return !(Number.isFinite(entity.health) && entity.health <= 0);
  }

  function aimAssistEnemy(game, entity) {
    if (!aimAssistEntityVisible(entity)) return false;
    if (entity === game.player) return false;
    if (entity.xzMate === true || entity.mate === true || entity.isTeammate === true) return false;
    return true;
  }

  function aimAssistPointVisible(game, eye, point) {
    const raycast = game && game.raycast;
    if (typeof raycast !== 'function') return true;
    const dx = point[0] - eye[0], dy = point[1] - eye[1], dz = point[2] - eye[2];
    const distance = Math.hypot(dx, dy, dz);
    if (!(distance > 0.05)) return true;
    let hit = null;
    try { hit = raycast.call(game, eye, [dx / distance, dy / distance, dz / distance], distance, false, true); } catch (error) { return true; }
    if (!hit) return true;
    let hitDistance = Number(hit.t);
    if (!Number.isFinite(hitDistance)) {
      const hp = hit.point;
      if (Array.isArray(hp) && hp.length >= 3) hitDistance = Math.hypot(hp[0] - eye[0], hp[1] - eye[1], hp[2] - eye[2]);
    }
    if (!Number.isFinite(hitDistance)) return true;
    return hitDistance >= distance - 0.1;
  }

  function aimAssistTargetWeight(game, eye, forward) {
    const forwardLength = Math.hypot(forward[0], forward[1], forward[2]) || 1;
    let bestWeight = 0;
    for (const entity of game.entities || []) {
      if (!aimAssistEnemy(game, entity)) continue;
      const pos = entity.pos;
      if (!Array.isArray(pos) || pos.length < 3 || !pos.slice(0, 3).every(Number.isFinite)) continue;
      const height = Number.isFinite(entity.h) && entity.h > 0 ? entity.h : 1.8;
      const width = Number.isFinite(entity.w) && entity.w > 0 ? entity.w : 0.6;
      const points = [
        [pos[0], pos[1] + height * 0.72, pos[2]],
        [pos[0], pos[1] + height * 0.45, pos[2]],
      ];
      for (const point of points) {
        const dx = point[0] - eye[0], dy = point[1] - eye[1], dz = point[2] - eye[2];
        const distance = Math.hypot(dx, dy, dz);
        if (!(distance > 0.05) || distance > AIM_ASSIST_RANGE) continue;
        const dot = (dx * forward[0] + dy * forward[1] + dz * forward[2]) / (distance * forwardLength);
        const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
        const radius = Math.atan2(Math.max(0.28, width * 0.5), distance);
        const effective = Math.max(0, angle - radius);
        if (effective >= AIM_ASSIST_CONE) continue;
        if (!aimAssistPointVisible(game, eye, point)) continue;
        const t = Math.max(0, Math.min(1, 1 - effective / AIM_ASSIST_CONE));
        const weight = t * t * (3 - 2 * t);
        if (weight > bestWeight) bestWeight = weight;
      }
    }
    return bestWeight;
  }

  function aimAssistWrap(wrapped, original) {
    try {
      for (const key of Object.keys(original || {})) {
        if (key === '__erbiumAimAssist' || key in wrapped) continue;
        wrapped[key] = original[key];
      }
    } catch (error) { }
    wrapped.__erbiumAimAssist = true;
    return wrapped;
  }

  function installAimAssistHooks() {
    const sens = aimAssistSens();
    if (!sens || typeof sens.turn !== 'function' || sens.turn.__erbiumAimAssist) return false;
    const original = sens.turn;
    const wrapped = aimAssistWrap(function () {
      if (!cfg.aimAssist || aimAssistWeight <= 0 || arguments.length < 4) return original.apply(this, arguments);
      const dx = Number(arguments[2]), dy = Number(arguments[3]);
      if (!Number.isFinite(dx) || !Number.isFinite(dy)) return original.apply(this, arguments);
      const scale = 1 - AIM_ASSIST_DAMPING * aimAssistWeight;
      const args = [arguments[0], arguments[1], dx * scale, dy * scale];
      for (let i = 4; i < arguments.length; i++) args.push(arguments[i]);
      return original.apply(this, args);
    }, original);
    sens.turn = wrapped;
    return true;
  }

  function updateAimAssist() {
    installAimAssistHooks();
    const game = window.game;
    if (!aimAssistReady(game)) { aimAssistWeight = 0; return 0; }
    const eye = aimAssistEye(game);
    const forward = aimAssistForward(game);
    if (!eye || !forward) { aimAssistWeight = 0; return 0; }
    aimAssistWeight = aimAssistTargetWeight(game, eye, forward);
    return aimAssistWeight;
  }
