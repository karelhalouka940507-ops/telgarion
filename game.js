(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d", { alpha: false });
  const miniCanvas = document.getElementById("minimapCanvas");
  const miniCtx = miniCanvas.getContext("2d");

  const loadingOverlay = document.getElementById("loadingOverlay");
  const loadingFill = document.getElementById("loadingFill");
  const loadingText = document.getElementById("loadingText");
  const heroStateBadge = document.getElementById("heroStateBadge");
  const heroStateText = document.getElementById("heroStateText");
  const districtNameEl = document.getElementById("districtName");
  const zoomLabelEl = document.getElementById("zoomLabel");
  const btnZoomIn = document.getElementById("btnZoomIn");
  const btnZoomOut = document.getElementById("btnZoomOut");
  const btnCenter = document.getElementById("btnCenter");
  const btnZones = document.getElementById("btnZones");
  const hintPill = document.getElementById("hintPill");
  const btnCloseHint = document.getElementById("btnCloseHint");
  const hoverHint = document.getElementById("hoverHint");

  // World & Engine State
  let meta = null;
  let zones = null;
  let rigMeta = null;
  let baseWalkGrid = null;   // water + outer border only
  let groundWalkGrid = null; // baseWalkGrid minus blocked, jumpable, climbable
  let minimapImg = null;
  let debugZones = false;

  const tileCache = new Map();
  const goblinParts = {}; // pose -> { torso, legL, legR }
  const guardParts = {};  // pose -> { torso, legL, legR }
  const goblinExtras = {}; // sneak_front, idle_crossed

  const camera = {
    x: 2000,
    y: 1200,
    zoom: 1.0,
    minZoom: 0.30,
    maxZoom: 2.15,
    follow: true,
  };

  // Hero state machine: "idle" | "walk" | "run" | "jump" | "climb"
  const hero = {
    x: 2000,
    y: 1200,
    z: 0, // elevation above ground in world px
    vx: 0,
    vy: 0,
    angle: Math.PI / 2,
    state: "idle",
    walkSpeed: 150,
    runSpeed: 325,
    path: [],
    actionQueue: [], // queued actions: { type: "move"|"jump"|"climb", ... }
    activeAction: null,
    onZone: null, // { kind: "jumpable"|"climbable", zone } | null
    animTime: 0,
    idleTime: 0,
    dustTimer: 0,
    heightWorld: 80,
    districtId: "",
    districtName: "Radniční náměstí",
  };

  const guards = [];    // 10 NPC Elf Guards
  const markers = [];   // click/double-click/jump/climb markers
  const particles = []; // footstep & climb dust puffs
  const fireflies = []; // ambient lantern motes

  // FPS tracker
  let fpsAvg = 60;

  // Pointer & Gesture State
  const activePointers = new Map();
  let dragStart = null;
  let isPanning = false;
  let pinchState = null;
  let lastClick = { time: 0, x: 0, y: 0 };
  let miniDragging = false;

  const DOUBLE_CLICK_MS = 350;
  const DOUBLE_CLICK_DIST = 52;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Failed to load " + src));
      img.src = src;
    });
  }

  // --- Polygon Geometry Helpers ---
  function pointInPoly(px, py, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1];
      const xj = poly[j][0], yj = poly[j][1];
      const intersect = ((yi > py) !== (yj > py)) &&
        (px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function polyCenter(poly) {
    let sx = 0, sy = 0;
    for (const p of poly) { sx += p[0]; sy += p[1]; }
    return { x: sx / poly.length, y: sy / poly.length };
  }

  function closestPointOnSegment(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
    t = clamp(t, 0, 1);
    return { x: ax + t * dx, y: ay + t * dy };
  }

  function findApproachPointOutsidePoly(fromX, fromY, targetX, targetY, poly, offsetPx = 28) {
    // Pick closest edge point to fromX/fromY (or targetX/targetY) pushed outward by offsetPx
    const ctr = polyCenter(poly);
    let best = null;
    let bestDist = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const pt = closestPointOnSegment(fromX, fromY, a[0], a[1], b[0], b[1]);
      // Outward normal from polygon center
      let nx = pt.x - ctr.x;
      let ny = pt.y - ctr.y;
      const nlen = Math.hypot(nx, ny) || 1;
      nx /= nlen;
      ny /= nlen;
      const candX = clamp(pt.x + nx * offsetPx, 40, meta.worldW - 40);
      const candY = clamp(pt.y + ny * offsetPx, 40, meta.worldH - 40);
      const c = worldToCell(candX, candY);
      const walkC = findNearestWalkableCell(c.cx, c.cy, groundWalkGrid);
      const wp = cellToWorld(walkC.cx, walkC.cy);
      const d = Math.hypot(wp.x - fromX, wp.y - fromY) + Math.hypot(wp.x - targetX, wp.y - targetY) * 0.4;
      if (d < bestDist) {
        bestDist = d;
        best = wp;
      }
    }
    return best || { x: fromX, y: fromY };
  }

  function findZoneAt(wx, wy) {
    if (!zones) return null;
    for (const z of zones.climbable) {
      if (pointInPoly(wx, wy, z.poly)) return { kind: "climbable", zone: z };
    }
    for (const z of zones.jumpable) {
      if (pointInPoly(wx, wy, z.poly)) return { kind: "jumpable", zone: z };
    }
    for (const z of zones.blocked) {
      if (pointInPoly(wx, wy, z.poly)) return { kind: "blocked", zone: z };
    }
    return null;
  }

  function rasterizeZonesIntoGroundGrid() {
    groundWalkGrid = new Uint8Array(baseWalkGrid);
    const W = meta.navW, H = meta.navH, CELL = meta.navCell;
    const allPolys = [
      ...zones.blocked.map((z) => z.poly),
      ...zones.jumpable.map((z) => z.poly),
      ...zones.climbable.map((z) => z.poly),
    ];
    for (let cy = 0; cy < H; cy++) {
      const wy = (cy + 0.5) * CELL;
      for (let cx = 0; cx < W; cx++) {
        if (groundWalkGrid[cy * W + cx] === 0) continue;
        const wx = (cx + 0.5) * CELL;
        for (let k = 0; k < allPolys.length; k++) {
          if (pointInPoly(wx, wy, allPolys[k])) {
            groundWalkGrid[cy * W + cx] = 0;
            break;
          }
        }
      }
    }
  }

  // --- Camera & Coordinates ---
  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (meta) {
      const fitZoom = Math.min(w / meta.worldW, h / meta.worldH) * 0.96;
      camera.minZoom = clamp(fitZoom, 0.22, 0.55);
      camera.zoom = clamp(camera.zoom, camera.minZoom, camera.maxZoom);
    }
  }

  function screenToWorld(sx, sy) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    return {
      x: camera.x + (sx - vw * 0.5) / camera.zoom,
      y: camera.y + (sy - vh * 0.5) / camera.zoom,
    };
  }

  function worldToScreen(wx, wy) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    return {
      x: (wx - camera.x) * camera.zoom + vw * 0.5,
      y: (wy - camera.y) * camera.zoom + vh * 0.5,
    };
  }

  function clampCamera() {
    if (!meta) return;
    const vw = window.innerWidth / camera.zoom;
    const vh = window.innerHeight / camera.zoom;
    if (vw >= meta.worldW) camera.x = meta.worldW * 0.5;
    else camera.x = clamp(camera.x, vw * 0.5, meta.worldW - vw * 0.5);
    if (vh >= meta.worldH) camera.y = meta.worldH * 0.5;
    else camera.y = clamp(camera.y, vh * 0.5, meta.worldH - vh * 0.5);
  }

  function setZoom(newZoom, anchorScreenX, anchorScreenY) {
    const clamped = clamp(newZoom, camera.minZoom, camera.maxZoom);
    const sx = anchorScreenX ?? window.innerWidth * 0.5;
    const sy = anchorScreenY ?? window.innerHeight * 0.5;
    const before = screenToWorld(sx, sy);
    camera.zoom = clamped;
    const after = screenToWorld(sx, sy);
    camera.x += before.x - after.x;
    camera.y += before.y - after.y;
    clampCamera();
    zoomLabelEl.textContent = Math.round(camera.zoom * 100) + "%";
  }

  // --- A* Navigation ---
  function isCellWalkable(cx, cy, grid) {
    if (cx < 0 || cy < 0 || cx >= meta.navW || cy >= meta.navH) return false;
    return grid[cy * meta.navW + cx] === 1;
  }

  function worldToCell(wx, wy) {
    return {
      cx: clamp(Math.floor(wx / meta.navCell), 0, meta.navW - 1),
      cy: clamp(Math.floor(wy / meta.navCell), 0, meta.navH - 1),
    };
  }

  function cellToWorld(cx, cy) {
    return { x: (cx + 0.5) * meta.navCell, y: (cy + 0.5) * meta.navCell };
  }

  function findNearestWalkableCell(cx, cy, grid) {
    if (isCellWalkable(cx, cy, grid)) return { cx, cy };
    const W = meta.navW, H = meta.navH;
    const visited = new Uint8Array(W * H);
    const qx = [cx], qy = [cy];
    visited[cy * W + cx] = 1;
    let head = 0;
    const dirs = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];
    while (head < qx.length) {
      const x = qx[head], y = qy[head];
      head++;
      for (let i = 0; i < 8; i++) {
        const nx = x + dirs[i][0], ny = y + dirs[i][1];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const idx = ny * W + nx;
        if (visited[idx]) continue;
        if (grid[idx] === 1) return { cx: nx, cy: ny };
        visited[idx] = 1;
        qx.push(nx);
        qy.push(ny);
      }
    }
    return { cx: Math.floor(meta.start.x / meta.navCell), cy: Math.floor(meta.start.y / meta.navCell) };
  }

  function hasLineOfSight(ax, ay, bx, by, grid) {
    const dx = bx - ax, dy = by - ay;
    const dist = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.ceil(dist / (meta.navCell * 0.45)));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const c = worldToCell(ax + dx * t, ay + dy * t);
      if (!isCellWalkable(c.cx, c.cy, grid)) return false;
    }
    return true;
  }

  function findPath(sx, sy, gx, gy, grid = groundWalkGrid) {
    const sc0 = worldToCell(sx, sy);
    const startC = findNearestWalkableCell(sc0.cx, sc0.cy, grid);
    const rawGoal = worldToCell(gx, gy);
    const goalSnapped = !isCellWalkable(rawGoal.cx, rawGoal.cy, grid);
    const goalC = goalSnapped ? findNearestWalkableCell(rawGoal.cx, rawGoal.cy, grid) : rawGoal;
    const finalTarget = goalSnapped ? cellToWorld(goalC.cx, goalC.cy) : { x: gx, y: gy };

    if (hasLineOfSight(sx, sy, finalTarget.x, finalTarget.y, grid)) {
      return [finalTarget];
    }

    const W = meta.navW, H = meta.navH, N = W * H;
    const gScore = new Float32Array(N);
    gScore.fill(1e9);
    const parent = new Int32Array(N);
    parent.fill(-1);
    const closed = new Uint8Array(N);

    const sIdx = startC.cy * W + startC.cx;
    const gIdx = goalC.cy * W + goalC.cx;
    gScore[sIdx] = 0;

    const heapIdx = [sIdx];
    const heapF = [Math.hypot(goalC.cx - startC.cx, goalC.cy - startC.cy)];

    function heapPush(idx, f) {
      let i = heapIdx.length;
      heapIdx.push(idx);
      heapF.push(f);
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heapF[p] <= heapF[i]) break;
        [heapIdx[p], heapIdx[i]] = [heapIdx[i], heapIdx[p]];
        [heapF[p], heapF[i]] = [heapF[i], heapF[p]];
        i = p;
      }
    }

    function heapPop() {
      const top = heapIdx[0];
      const lastI = heapIdx.pop();
      const lastF = heapF.pop();
      if (heapIdx.length > 0) {
        heapIdx[0] = lastI;
        heapF[0] = lastF;
        let i = 0;
        const n = heapIdx.length;
        while (true) {
          let l = (i << 1) + 1, r = l + 1, sm = i;
          if (l < n && heapF[l] < heapF[sm]) sm = l;
          if (r < n && heapF[r] < heapF[sm]) sm = r;
          if (sm === i) break;
          [heapIdx[sm], heapIdx[i]] = [heapIdx[i], heapIdx[sm]];
          [heapF[sm], heapF[i]] = [heapF[i], heapF[sm]];
          i = sm;
        }
      }
      return top;
    }

    const dirs = [
      [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
      [1, 1, 1.414], [-1, 1, 1.414], [1, -1, 1.414], [-1, -1, 1.414],
    ];

    let found = false;
    while (heapIdx.length > 0) {
      const cur = heapPop();
      if (cur === gIdx) { found = true; break; }
      if (closed[cur]) continue;
      closed[cur] = 1;
      const cx = cur % W, cy = (cur / W) | 0;
      const curG = gScore[cur];

      for (let d = 0; d < 8; d++) {
        const nx = cx + dirs[d][0], ny = cy + dirs[d][1];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const nIdx = ny * W + nx;
        if (closed[nIdx] || grid[nIdx] === 0) continue;
        if (d >= 4 && (grid[cy * W + nx] === 0 || grid[ny * W + cx] === 0)) continue;
        const ng = curG + dirs[d][2];
        if (ng < gScore[nIdx]) {
          gScore[nIdx] = ng;
          parent[nIdx] = cur;
          heapPush(nIdx, ng + Math.hypot(goalC.cx - nx, goalC.cy - ny));
        }
      }
    }

    if (!found) return [finalTarget];

    const rawPts = [];
    let cur = gIdx;
    while (cur !== -1 && cur !== sIdx) {
      rawPts.push(cellToWorld(cur % W, (cur / W) | 0));
      cur = parent[cur];
    }
    rawPts.reverse();
    if (rawPts.length > 0) rawPts[rawPts.length - 1] = finalTarget;
    else rawPts.push(finalTarget);

    const smooth = [];
    let anchor = { x: sx, y: sy };
    let i = 0;
    while (i < rawPts.length) {
      let furthest = i;
      for (let j = rawPts.length - 1; j > i; j--) {
        if (hasLineOfSight(anchor.x, anchor.y, rawPts[j].x, rawPts[j].y, grid)) {
          furthest = j;
          break;
        }
      }
      smooth.push(rawPts[furthest]);
      anchor = rawPts[furthest];
      i = furthest + 1;
    }
    return smooth;
  }

  // --- Hero Action Queue & Traversal (Walk / Run / Jump / Climb) ---
  function commandHeroMove(worldX, worldY, mode) {
    if (!meta || !zones) return;
    const wx = clamp(worldX, 40, meta.worldW - 40);
    const wy = clamp(worldY, 40, meta.worldH - 40);
    const hit = findZoneAt(wx, wy);

    // Interrupt current ground move cleanly (if mid-jump/climb, finish cleanly by resetting queue)
    hero.actionQueue = [];
    if (hero.activeAction && (hero.activeAction.type === "jump" || hero.activeAction.type === "climb")) {
      // Allow current jump/climb to finish or wait; for responsiveness, queue right after!
    } else {
      hero.activeAction = null;
      hero.path = [];
    }

    let startX = hero.x;
    let startY = hero.y;
    let curZone = hero.onZone;

    // Case A: Already on the SAME jumpable or climbable zone -> walk/run directly along its top!
    if (curZone && hit && hit.kind === curZone.kind && hit.zone.id === curZone.zone.id) {
      hero.actionQueue.push({ type: "elevated_move", x: wx, y: wy, mode, zone: curZone });
      spawnMarker(wx, wy - curZone.zone.height, mode);
      camera.follow = true;
      advanceHeroQueue();
      return;
    }

    // Case B: Currently elevated on a zone, and clicking OFF it -> dismount first!
    if (curZone) {
      const dismountPt = findApproachPointOutsidePoly(wx, wy, hero.x, hero.y, curZone.zone.poly, 30);
      hero.actionQueue.push({
        type: curZone.kind === "climbable" ? "climb" : "jump",
        toX: dismountPt.x,
        toY: dismountPt.y,
        toZ: 0,
        endZone: null,
      });
      startX = dismountPt.x;
      startY = dismountPt.y;
    }

    // Case C: Target is a JUMPABLE low object
    if (hit && hit.kind === "jumpable") {
      const approach = findApproachPointOutsidePoly(startX, startY, wx, wy, hit.zone.poly, 26);
      if (Math.hypot(approach.x - startX, approach.y - startY) > 10) {
        const p = findPath(startX, startY, approach.x, approach.y, groundWalkGrid);
        if (p.length) hero.actionQueue.push({ type: "path", path: p, mode });
      }
      hero.actionQueue.push({
        type: "jump",
        toX: wx,
        toY: wy,
        toZ: hit.zone.height,
        endZone: hit,
      });
      spawnMarker(wx, wy - hit.zone.height, "jump");
      camera.follow = true;
      advanceHeroQueue();
      return;
    }

    // Case D: Target is a CLIMBABLE city wall (hradby)
    if (hit && hit.kind === "climbable") {
      const approach = findApproachPointOutsidePoly(startX, startY, wx, wy, hit.zone.poly, 24);
      if (Math.hypot(approach.x - startX, approach.y - startY) > 10) {
        const p = findPath(startX, startY, approach.x, approach.y, groundWalkGrid);
        if (p.length) hero.actionQueue.push({ type: "path", path: p, mode });
      }
      hero.actionQueue.push({
        type: "climb",
        toX: wx,
        toY: wy,
        toZ: hit.zone.height,
        endZone: hit,
      });
      spawnMarker(wx, wy - hit.zone.height, "climb");
      camera.follow = true;
      advanceHeroQueue();
      return;
    }

    // Case E: Normal ground destination (if clicked on blocked building, A* snaps to nearest street!)
    const path = findPath(startX, startY, wx, wy, groundWalkGrid);
    if (path.length) {
      const endPt = path[path.length - 1];
      if (Math.hypot(endPt.x - startX, endPt.y - startY) >= 6 || curZone) {
        hero.actionQueue.push({ type: "path", path, mode });
        spawnMarker(endPt.x, endPt.y, mode);
        camera.follow = true;
        advanceHeroQueue();
      }
    }
  }

  function advanceHeroQueue() {
    if (hero.activeAction) return;
    if (hero.actionQueue.length === 0) {
      hero.state = "idle";
      hero.vx = 0;
      hero.vy = 0;
      hero.path = [];
      updateHeroStateHud();
      return;
    }
    const next = hero.actionQueue.shift();
    if (next.type === "path") {
      hero.activeAction = next;
      hero.path = next.path;
      hero.state = next.mode;
      hero.idleTime = 0;
    } else if (next.type === "elevated_move") {
      hero.activeAction = next;
      hero.path = [{ x: next.x, y: next.y }];
      hero.state = next.mode;
      hero.idleTime = 0;
    } else if (next.type === "jump") {
      const dist = Math.hypot(next.toX - hero.x, next.toY - hero.y);
      hero.activeAction = {
        type: "jump",
        fromX: hero.x, fromY: hero.y, fromZ: hero.z,
        toX: next.toX, toY: next.toY, toZ: next.toZ,
        endZone: next.endZone,
        t: 0,
        dur: clamp(0.42 + dist / 420, 0.44, 0.72),
      };
      hero.angle = Math.atan2(next.toY - hero.y, next.toX - hero.x);
      hero.state = "jump";
      hero.idleTime = 0;
      spawnDust(hero.x, hero.y, true);
    } else if (next.type === "climb") {
      const dist = Math.hypot(next.toX - hero.x, next.toY - hero.y) + Math.abs(next.toZ - hero.z);
      hero.activeAction = {
        type: "climb",
        fromX: hero.x, fromY: hero.y, fromZ: hero.z,
        toX: next.toX, toY: next.toY, toZ: next.toZ,
        endZone: next.endZone,
        t: 0,
        dur: clamp(0.65 + dist / 210, 0.70, 1.35),
      };
      hero.angle = Math.atan2(next.toY - hero.y, next.toX - hero.x);
      hero.state = "climb";
      hero.idleTime = 0;
    }
    updateHeroStateHud();
  }

  function spawnMarker(x, y, mode) {
    markers.push({
      x, y, mode, age: 0,
      maxAge: mode === "run" || mode === "climb" ? 1.0 : 0.85,
    });
  }

  function updateHeroStateHud() {
    heroStateBadge.classList.remove("state-idle", "state-walk", "state-run", "state-jump", "state-climb");
    const map = {
      idle:  ["state-idle",  "Stojí"],
      walk:  ["state-walk",  "Chůze"],
      run:   ["state-run",   "Běh"],
      jump:  ["state-jump",  "Skok"],
      climb: ["state-climb", "Šplhání"],
    };
    const [cls, txt] = map[hero.state] || map.idle;
    heroStateBadge.classList.add(cls);
    heroStateText.textContent = txt;
  }

  function updateDistrict() {
    if (!meta) return;
    let best = meta.districts[0], bestD = Infinity;
    for (const d of meta.districts) {
      const dist = Math.hypot(hero.x - d.cx, hero.y - d.cy);
      if (dist < bestD) { bestD = dist; best = d; }
    }
    if (best && best.id !== hero.districtId) {
      hero.districtId = best.id;
      hero.districtName = best.name;
      districtNameEl.textContent = best.name;
    }
  }

  // --- NPC Elf Guards Initialization & Patrol AI ---
  function initGuards() {
    guards.length = 0;
    zones.guards.forEach((g, idx) => {
      const wp0 = g.waypoints[0];
      const wp1 = g.waypoints[1] || wp0;
      guards.push({
        id: g.id,
        name: g.name,
        pair: g.pair,
        waypoints: g.waypoints.map((p) => ({ x: p[0], y: p[1] })),
        loop: Boolean(g.loop),
        speed: g.speed || 72,
        pauseDur: g.pause || 1.6,
        wpIdx: 1,
        dir: 1,
        x: wp0[0],
        y: wp0[1],
        angle: Math.atan2(wp1[1] - wp0[1], wp1[0] - wp0[0]),
        state: "walk",
        pauseTimer: 0,
        animTime: (idx % 2) * 0.45, // slight natural step offset in marching pairs
        heightWorld: 104,
      });
    });
  }

  function updateGuards(dt) {
    for (const g of guards) {
      if (g.state === "idle") {
        g.pauseTimer -= dt;
        g.animTime += dt * 2.0;
        if (g.pauseTimer <= 0) {
          g.state = "walk";
        }
        continue;
      }

      const tgt = g.waypoints[g.wpIdx];
      const dx = tgt.x - g.x;
      const dy = tgt.y - g.y;
      const dist = Math.hypot(dx, dy);
      const step = g.speed * dt;

      if (dist > 0.01) {
        const desired = Math.atan2(dy, dx);
        let diff = desired - g.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        g.angle += diff * Math.min(1, dt * 10);
      }

      if (dist <= step) {
        g.x = tgt.x;
        g.y = tgt.y;
        // Advance waypoint
        if (g.loop) {
          g.wpIdx = (g.wpIdx + 1) % g.waypoints.length;
        } else {
          if (g.wpIdx === g.waypoints.length - 1) g.dir = -1;
          else if (g.wpIdx === 0) g.dir = 1;
          g.wpIdx += g.dir;
        }
        g.state = "idle";
        g.pauseTimer = g.pauseDur;
      } else {
        g.x += (dx / dist) * step;
        g.y += (dy / dist) * step;
        g.animTime += dt * 6.8;
      }
    }
  }

  // --- Tile Streaming ---
  function getTile(c, r) {
    const key = c + "_" + r;
    let entry = tileCache.get(key);
    if (!entry) {
      entry = { img: new Image(), loaded: false, failed: false };
      entry.img.decoding = "async";
      entry.img.onload = () => { entry.loaded = true; };
      entry.img.onerror = () => { entry.failed = true; };
      entry.img.src = "assets/tiles/t_" + c + "_" + r + ".webp";
      tileCache.set(key, entry);
    }
    return entry;
  }

  // --- Articulated Leg-Stepping Renderer (Goblin & Elf Guard) ---
  function choosePose(kind, angle, state) {
    const deg = ((angle * 180) / Math.PI + 360) % 360; // 0=E, 90=S, 180=W, 270=N
    if (kind === "goblin") {
      if (state === "run") {
        if (deg >= 235 && deg <= 305) return { pose: "stand_back", flipX: false };
        if (deg > 60 && deg < 120)    return { pose: "lunge_front", flipX: false };
        if (deg <= 60 || deg >= 305)  return { pose: "run_right", flipX: false };
        return { pose: "run_right", flipX: true };
      }
      if (deg >= 225 && deg <= 315) return { pose: "stand_back", flipX: false };
      if (deg >= 65 && deg <= 115)  return { pose: "stand_front", flipX: false };
      if (deg > 25 && deg < 65)     return { pose: "stand_fr", flipX: false };
      if (deg > 115 && deg < 155)   return { pose: "stand_fr", flipX: true };
      if (deg <= 25 || deg > 315)   return { pose: "stand_right", flipX: false };
      return { pose: "stand_left", flipX: false };
    } else {
      // Elf guard poses: stand_front, stand_fr, stand_right, stand_back (mirrored for left)
      if (deg >= 225 && deg <= 315) return { pose: "stand_back", flipX: false };
      if (deg >= 65 && deg <= 115)  return { pose: "stand_front", flipX: false };
      if (deg > 25 && deg < 65)     return { pose: "stand_fr", flipX: false };
      if (deg > 115 && deg < 155)   return { pose: "stand_fr", flipX: true };
      if (deg <= 25 || deg > 315)   return { pose: "stand_right", flipX: false };
      return { pose: "stand_right", flipX: true };
    }
  }

  function drawArticulatedCharacter(opts) {
    const { kind, x, y, z, angle, state, animTime, idleTime, heightWorld, isHero, jumpProgress } = opts;
    const partsMap = kind === "goblin" ? goblinParts : guardParts;
    const metaMap  = kind === "goblin" ? rigMeta.goblin : rigMeta.guard;

    // Ground shadow stays on ground (or object top) while character elevates by z!
    const shadowScale = clamp(1.0 - z * 0.005, 0.58, 1.0);
    ctx.save();
    ctx.fillStyle = isHero ? "rgba(8, 6, 4, 0.48)" : "rgba(8, 6, 4, 0.42)";
    ctx.beginPath();
    ctx.ellipse(x, y + 2, (isHero ? 21 : 23) * shadowScale, (isHero ? 10 : 10.5) * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    if (isHero) {
      const ringCol = state === "run" ? "rgba(251,191,36,0.68)"
        : state === "jump"  ? "rgba(196,181,253,0.72)"
        : state === "climb" ? "rgba(125,211,252,0.75)"
        : state === "walk"  ? "rgba(110,231,168,0.58)"
        : "rgba(214,173,96,0.42)";
      ctx.strokeStyle = ringCol;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(x, y - z + 2, 23, 11, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Special Goblin poses: Climb / Jump / Long-Idle Crossed Arms
    if (kind === "goblin" && state === "climb") {
      const img = goblinExtras.sneak_front;
      if (img && img.complete) {
        const drawH = heightWorld;
        const drawW = drawH * (img.naturalWidth / img.naturalHeight);
        // Alternating hand-over-hand climb bob & slight side reach
        const s = Math.sin(animTime * 2.1);
        const bob = Math.abs(s) * 4.5;
        ctx.translate(x + s * 3.5, y - z - bob);
        ctx.rotate(s * 0.08);
        ctx.scale(1, 0.96 + Math.abs(s) * 0.06);
        ctx.drawImage(img, -drawW * 0.5, -drawH + 6, drawW, drawH);
      }
      ctx.restore();
      return;
    }

    if (kind === "goblin" && state === "idle" && idleTime > 6.5) {
      const deg = ((angle * 180) / Math.PI + 360) % 360;
      if (deg > 20 && deg < 160 && goblinExtras.idle_crossed) {
        const img = goblinExtras.idle_crossed;
        const drawH = heightWorld;
        const drawW = drawH * (img.naturalWidth / img.naturalHeight);
        const b = Math.sin(animTime);
        ctx.translate(x, y - z);
        ctx.scale((deg > 95 ? -1 : 1) * (1 - b * 0.008), 1 + b * 0.014);
        ctx.drawImage(img, -drawW * 0.5, -drawH + 4, drawW, drawH);
        ctx.restore();
        return;
      }
    }

    const { pose, flipX } = choosePose(kind, angle, state);
    const parts = partsMap[pose];
    const pm = metaMap[pose];
    if (!parts || !pm) { ctx.restore(); return; }

    const scale = heightWorld / pm.h;
    const drawW = pm.w * scale;
    const drawH = heightWorld;

    const isMoving = state === "walk" || state === "run";
    const isRun = state === "run";
    const isJump = state === "jump";

    let bobY = 0;
    let angL = 0, angR = 0;
    let liftL = 0, liftR = 0;
    let dxL = 0, dxR = 0;
    let syL = 1, syR = 1;
    let torsoLean = 0;
    let squashX = 1, squashY = 1;

    if (isMoving) {
      const s = Math.sin(animTime);
      const c = Math.cos(animTime);
      // Synced 2x vertical step bounce (NO sideways wobble!)
      bobY = -Math.abs(c) * (isRun ? 4.8 : 2.6);
      if (pm.isSide) {
        const amp = isRun ? 0.56 : 0.44; // radians (~25° walk, ~32° run)
        angL = -s * amp;
        angR =  s * amp;
        liftL = Math.max(0, -c) * (isRun ? 8.5 : 4.8);
        liftR = Math.max(0,  c) * (isRun ? 8.5 : 4.8);
        dxL = -s * (isRun ? 6.5 : 3.2);
        dxR =  s * (isRun ? 6.5 : 3.2);
        syL = 1 - Math.max(0, -c) * (isRun ? 0.14 : 0.08);
        syR = 1 - Math.max(0,  c) * (isRun ? 0.14 : 0.08);
      } else {
        const amp = isRun ? 0.40 : 0.27; // radians (~15.5° walk, ~23° run)
        angL =  s * amp;
        angR = -s * amp;
        liftL = Math.max(0,  s) * (isRun ? 10.5 : 6.2);
        liftR = Math.max(0, -s) * (isRun ? 10.5 : 6.2);
        syL = 1 - Math.max(0,  s) * (isRun ? 0.15 : 0.09);
        syR = 1 - Math.max(0, -s) * (isRun ? 0.15 : 0.09);
      }
      if (isRun) torsoLean = 0.13; // forward sprint lean
    } else if (isJump) {
      // Dynamic jump tuck & squash/stretch!
      const p = jumpProgress || 0.5;
      angL = -0.35;
      angR =  0.42;
      liftL = 7;
      liftR = 9;
      syL = 0.86;
      syR = 0.84;
      torsoLean = 0.12;
      if (p < 0.15 || p > 0.85) { squashX = 1.09; squashY = 0.91; }
      else { squashX = 0.95; squashY = 1.06; }
    } else {
      // Calm breathing idle
      const b = Math.sin(animTime);
      squashY = 1 + b * 0.013;
      squashX = 1 - b * 0.007;
    }

    // Transform to character anchor at feet (x, y - z + bobY)
    ctx.translate(x, y - z + bobY);
    ctx.scale((flipX ? -1 : 1) * squashX, squashY);

    // Local coordinates where sprite top-left is (-drawW/2, -drawH + 4)
    const ox = -drawW * 0.5;
    const oy = -drawH + 4;
    const hipY = pm.hipY * scale;

    function drawLeg(legImg, hipX_src, ang, dx, lift, sy) {
      const px = ox + hipX_src * scale;
      const py = oy + hipY;
      ctx.save();
      ctx.translate(px + dx * scale, py - lift * scale);
      ctx.rotate(ang);
      ctx.scale(1, sy);
      ctx.drawImage(legImg, -hipX_src * scale, -hipY, drawW, drawH);
      ctx.restore();
    }

    // Draw back leg first, then front leg, then torso cleanly on top!
    drawLeg(parts.legL, pm.hipXL, angL, dxL, liftL, syL);
    drawLeg(parts.legR, pm.hipXR, angR, dxR, liftR, syR);

    ctx.save();
    if (torsoLean !== 0) {
      const tpx = 0;
      const tpy = oy + hipY;
      ctx.translate(tpx, tpy);
      ctx.rotate(torsoLean);
      ctx.drawImage(parts.torso, ox - tpx, oy - tpy, drawW, drawH);
    } else {
      ctx.drawImage(parts.torso, ox, oy, drawW, drawH);
    }
    ctx.restore();

    ctx.restore();
  }

  function spawnDust(x, y, isRun) {
    const count = isRun ? 2 : 1;
    for (let i = 0; i < count; i++) {
      particles.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 6,
        vx: -hero.vx * (isRun ? 0.14 : 0.08) + (Math.random() - 0.5) * 22,
        vy: -10 - Math.random() * (isRun ? 24 : 14),
        r: isRun ? 5 + Math.random() * 5 : 3.5 + Math.random() * 3.5,
        age: 0,
        maxAge: isRun ? 0.48 : 0.38,
        isRun,
      });
    }
  }

  // --- Main Update Loop ---
  function updateHero(dt) {
    const act = hero.activeAction;
    if (!act) {
      hero.idleTime += dt;
      hero.animTime += dt * 2.2;
      return;
    }

    if (act.type === "path" || act.type === "elevated_move") {
      if (hero.path.length === 0) {
        hero.activeAction = null;
        advanceHeroQueue();
        return;
      }
      const target = hero.path[0];
      const dx = target.x - hero.x;
      const dy = target.y - hero.y;
      const dist = Math.hypot(dx, dy);
      const speed = hero.state === "run" ? hero.runSpeed : hero.walkSpeed;
      const step = speed * dt;

      if (dist > 0.01) {
        const desiredAngle = Math.atan2(dy, dx);
        let diff = desiredAngle - hero.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        hero.angle += diff * Math.min(1, dt * 16);
      }

      if (dist <= step) {
        hero.x = target.x;
        hero.y = target.y;
        hero.path.shift();
        if (hero.path.length === 0) {
          hero.activeAction = null;
          advanceHeroQueue();
        }
      } else {
        hero.vx = (dx / dist) * speed;
        hero.vy = (dy / dist) * speed;
        hero.x += hero.vx * dt;
        hero.y += hero.vy * dt;
      }

      hero.animTime += dt * (hero.state === "run" ? 13.5 : 8.5);
      hero.dustTimer -= dt;
      if (hero.dustTimer <= 0) {
        spawnDust(hero.x, hero.y - hero.z - 2, hero.state === "run");
        hero.dustTimer = hero.state === "run" ? 0.08 : 0.20;
      }
      updateDistrict();
    } else if (act.type === "jump") {
      act.t = Math.min(1, act.t + dt / act.dur);
      const p = act.t;
      hero.x = act.fromX + (act.toX - act.fromX) * p;
      hero.y = act.fromY + (act.toY - act.fromY) * p;
      // Parabolic jump arc!
      const baseZ = act.fromZ + (act.toZ - act.fromZ) * p;
      const arc = 4 * p * (1 - p) * 32;
      hero.z = baseZ + arc;
      hero.animTime += dt * 10;
      if (p >= 1) {
        hero.x = act.toX;
        hero.y = act.toY;
        hero.z = act.toZ;
        hero.onZone = act.endZone;
        spawnDust(hero.x, hero.y - hero.z, true);
        hero.activeAction = null;
        advanceHeroQueue();
      }
      updateDistrict();
    } else if (act.type === "climb") {
      act.t = Math.min(1, act.t + dt / act.dur);
      const p = act.t;
      // Smooth ease-in-out climb along wall face
      const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      hero.x = act.fromX + (act.toX - act.fromX) * e;
      hero.y = act.fromY + (act.toY - act.fromY) * e;
      hero.z = act.fromZ + (act.toZ - act.fromZ) * e;
      hero.animTime += dt * 7.5;
      hero.dustTimer -= dt;
      if (hero.dustTimer <= 0) {
        spawnDust(hero.x, hero.y - hero.z, false);
        hero.dustTimer = 0.16;
      }
      if (p >= 1) {
        hero.x = act.toX;
        hero.y = act.toY;
        hero.z = act.toZ;
        hero.onZone = act.endZone;
        hero.activeAction = null;
        advanceHeroQueue();
      }
      updateDistrict();
    }
  }

  function update(dt) {
    if (!meta) return;
    if (dt > 0.001) fpsAvg = fpsAvg * 0.92 + (1 / dt) * 0.08;

    updateHero(dt);
    updateGuards(dt);

    if (camera.follow) {
      const lerp = 1 - Math.exp(-dt * 6.5);
      camera.x += (hero.x - camera.x) * lerp;
      camera.y += ((hero.y - hero.z * 0.6) - camera.y) * lerp;
      clampCamera();
    }

    for (let i = markers.length - 1; i >= 0; i--) {
      markers[i].age += dt;
      if (markers[i].age >= markers[i].maxAge) markers.splice(i, 1);
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += dt;
      if (p.age >= p.maxAge) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.r += dt * (p.isRun ? 11 : 6);
    }

    for (const f of fireflies) {
      f.phase += dt * f.speed;
      f.x += Math.cos(f.phase * 0.7) * 8 * dt;
      f.y += Math.sin(f.phase * 0.5) * 6 * dt;
    }
  }

  // --- Debug Zone Overlay (Key 'D') ---
  function drawDebugZones() {
    if (!debugZones || !zones) return;
    function drawPolyList(list, fill, stroke, prefix) {
      ctx.save();
      ctx.lineWidth = 2.5 / Math.sqrt(camera.zoom);
      ctx.font = "bold 13px sans-serif";
      for (const z of list) {
        const p = z.poly;
        ctx.beginPath();
        ctx.moveTo(p[0][0], p[0][1]);
        for (let i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = stroke;
        ctx.stroke();
        const ctr = polyCenter(p);
        ctx.fillStyle = "#fff";
        ctx.fillText(prefix + z.name + (z.height ? " (+" + z.height + ")" : ""), ctr.x - 45, ctr.y);
      }
      ctx.restore();
    }
    drawPolyList(zones.blocked,   "rgba(239, 68, 68, 0.28)",  "rgba(248, 113, 113, 0.9)", "⛔ ");
    drawPolyList(zones.jumpable,  "rgba(251, 191, 36, 0.30)", "rgba(253, 224, 71, 0.95)", "⤴ ");
    drawPolyList(zones.climbable, "rgba(56, 189, 248, 0.32)", "rgba(125, 211, 252, 0.95)", "🧗 ");

    // Guard patrol paths
    ctx.save();
    ctx.strokeStyle = "rgba(248, 113, 113, 0.85)";
    ctx.lineWidth = 2.5;
    ctx.setLineDash([8, 6]);
    for (const g of guards) {
      ctx.beginPath();
      ctx.moveTo(g.waypoints[0].x, g.waypoints[0].y);
      for (let i = 1; i < g.waypoints.length; i++) ctx.lineTo(g.waypoints[i].x, g.waypoints[i].y);
      if (g.loop) ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();
  }

  // --- Main Render Loop ---
  function render() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    ctx.fillStyle = "#0e120f";
    ctx.fillRect(0, 0, vw, vh);
    if (!meta) return;

    ctx.save();
    ctx.translate(vw * 0.5, vh * 0.5);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    // 1. Low-res minimap backdrop
    if (minimapImg) ctx.drawImage(minimapImg, 0, 0, meta.worldW, meta.worldH);

    // 2. Visible high-res 512x512 WebP tiles
    const halfW = (vw * 0.5) / camera.zoom;
    const halfH = (vh * 0.5) / camera.zoom;
    const minC = clamp(Math.floor((camera.x - halfW) / meta.tileSize) - 1, 0, meta.tileCols - 1);
    const maxC = clamp(Math.floor((camera.x + halfW) / meta.tileSize) + 1, 0, meta.tileCols - 1);
    const minR = clamp(Math.floor((camera.y - halfH) / meta.tileSize) - 1, 0, meta.tileRows - 1);
    const maxR = clamp(Math.floor((camera.y + halfH) / meta.tileSize) + 1, 0, meta.tileRows - 1);

    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const tile = getTile(c, r);
        if (tile.loaded) ctx.drawImage(tile.img, c * meta.tileSize, r * meta.tileSize, meta.tileSize, meta.tileSize);
      }
    }

    // 3. Optional debug zone overlay
    drawDebugZones();

    // 4. Active path breadcrumbs
    if (hero.path.length > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(hero.x, hero.y - hero.z);
      for (const pt of hero.path) ctx.lineTo(pt.x, pt.y - hero.z);
      ctx.strokeStyle = hero.state === "run" ? "rgba(251, 191, 36, 0.42)" : "rgba(110, 231, 168, 0.35)";
      ctx.lineWidth = 2.5 / Math.sqrt(camera.zoom);
      ctx.setLineDash([7, 7]);
      ctx.stroke();
      ctx.restore();
    }

    // 5. Destination rings
    for (const m of markers) {
      const t = m.age / m.maxAge;
      const alpha = (1 - t) * 0.92;
      const rx = 12 + t * (m.mode === "run" ? 30 : 24);
      const ry = rx * 0.56;
      ctx.save();
      ctx.strokeStyle =
        m.mode === "run"   ? `rgba(251,191,36,${alpha.toFixed(3)})`
      : m.mode === "jump"  ? `rgba(196,181,253,${alpha.toFixed(3)})`
      : m.mode === "climb" ? `rgba(125,211,252,${alpha.toFixed(3)})`
      : `rgba(110,231,168,${alpha.toFixed(3)})`;
      ctx.lineWidth = m.mode === "run" || m.mode === "climb" ? 3 : 2.2;
      ctx.beginPath();
      ctx.ellipse(m.x, m.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (m.mode === "run" || m.mode === "jump" || m.mode === "climb") {
        const rx2 = 6 + t * 18;
        ctx.beginPath();
        ctx.ellipse(m.x, m.y, rx2, rx2 * 0.56, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 6. Footstep dust puffs
    for (const p of particles) {
      const t = p.age / p.maxAge;
      const a = (1 - t) * (p.isRun ? 0.42 : 0.28);
      ctx.fillStyle = p.isRun ? `rgba(224,186,132,${a.toFixed(3)})` : `rgba(196,178,152,${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.r, p.r * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 7. Y-SORTED CHARACTERS (Goblin + 10 Elf Guards)
    const drawList = [];
    drawList.push({
      sortY: hero.y + (hero.z > 0 ? 12 : 0),
      draw: () => drawArticulatedCharacter({
        kind: "goblin",
        x: hero.x, y: hero.y, z: hero.z,
        angle: hero.angle,
        state: hero.state,
        animTime: hero.animTime,
        idleTime: hero.idleTime,
        heightWorld: hero.heightWorld,
        isHero: true,
        jumpProgress: hero.activeAction && hero.activeAction.type === "jump" ? hero.activeAction.t : 0.5,
      }),
    });

    for (const g of guards) {
      // Frustum cull offscreen guards for high FPS
      if (Math.abs(g.x - camera.x) > halfW + 140 || Math.abs(g.y - camera.y) > halfH + 160) continue;
      drawList.push({
        sortY: g.y,
        draw: () => drawArticulatedCharacter({
          kind: "guard",
          x: g.x, y: g.y, z: 0,
          angle: g.angle,
          state: g.state,
          animTime: g.animTime,
          idleTime: 0,
          heightWorld: g.heightWorld,
          isHero: false,
        }),
      });
    }
    drawList.sort((a, b) => a.sortY - b.sortY);
    for (const item of drawList) item.draw();

    // 8. Ambient lantern fireflies
    for (const f of fireflies) {
      const glow = 0.25 + 0.35 * Math.sin(f.phase * 1.9);
      ctx.fillStyle = `rgba(255,214,132,${glow.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
    renderMinimap();
  }

  function renderMinimap() {
    if (!meta || !minimapImg) return;
    const mw = miniCanvas.width, mh = miniCanvas.height;
    miniCtx.clearRect(0, 0, mw, mh);
    miniCtx.drawImage(minimapImg, 0, 0, mw, mh);

    const sx = mw / meta.worldW;
    const sy = mh / meta.worldH;

    // Elf Guards as crisp small red dots on minimap
    miniCtx.fillStyle = "#ef4444";
    for (const g of guards) {
      miniCtx.beginPath();
      miniCtx.arc(g.x * sx, g.y * sy, 2.6, 0, Math.PI * 2);
      miniCtx.fill();
    }

    // Active hero path
    if (hero.path.length > 0) {
      miniCtx.strokeStyle = hero.state === "run" ? "#fbbf24" : "#6ee7a8";
      miniCtx.lineWidth = 1.5;
      miniCtx.beginPath();
      miniCtx.moveTo(hero.x * sx, hero.y * sy);
      for (const pt of hero.path) miniCtx.lineTo(pt.x * sx, pt.y * sy);
      miniCtx.stroke();
    }

    // Camera viewport rectangle
    const vw = (window.innerWidth / camera.zoom) * sx;
    const vh = (window.innerHeight / camera.zoom) * sy;
    miniCtx.strokeStyle = "rgba(242, 207, 131, 0.85)";
    miniCtx.lineWidth = 1.4;
    miniCtx.strokeRect(camera.x * sx - vw * 0.5, camera.y * sy - vh * 0.5, vw, vh);

    // Goblin dot
    miniCtx.fillStyle = hero.state === "run" ? "#fbbf24"
      : hero.state === "climb" ? "#7dd3fc"
      : hero.state === "jump"  ? "#c4b5fd"
      : "#6ee7a8";
    miniCtx.beginPath();
    miniCtx.arc(hero.x * sx, hero.y * sy, 3.8, 0, Math.PI * 2);
    miniCtx.fill();
    miniCtx.strokeStyle = "#111";
    miniCtx.lineWidth = 1.2;
    miniCtx.stroke();
  }

  // --- Input Handling ---
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  // Desktop hover hint for jumpable / climbable targets
  canvas.addEventListener("mousemove", (e) => {
    if (isPanning || !zones) { hoverHint.classList.add("hidden"); return; }
    const w = screenToWorld(e.clientX, e.clientY);
    const hit = findZoneAt(w.x, w.y);
    if (hit && hit.kind === "jumpable") {
      hoverHint.textContent = "⤴ Vyskočit · " + hit.zone.name;
      hoverHint.classList.remove("hidden", "hint-climb");
      hoverHint.style.left = e.clientX + "px";
      hoverHint.style.top = e.clientY + "px";
    } else if (hit && hit.kind === "climbable") {
      hoverHint.textContent = "🧗 Šplhat · " + hit.zone.name;
      hoverHint.classList.remove("hidden");
      hoverHint.classList.add("hint-climb");
      hoverHint.style.left = e.clientX + "px";
      hoverHint.style.top = e.clientY + "px";
    } else {
      hoverHint.classList.add("hidden");
    }
  });

  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button });

    if (activePointers.size === 2) {
      const pts = Array.from(activePointers.values());
      pinchState = {
        dist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
        midX: (pts[0].x + pts[1].x) * 0.5,
        midY: (pts[0].y + pts[1].y) * 0.5,
        startZoom: camera.zoom,
      };
      isPanning = true;
      dragStart = null;
      return;
    }

    if (activePointers.size === 1) {
      dragStart = {
        x: e.clientX, y: e.clientY,
        camX: camera.x, camY: camera.y,
        button: e.button, moved: false,
      };
      if (e.button === 1 || e.button === 2) {
        isPanning = true;
        camera.follow = false;
        canvas.classList.add("panning");
      }
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button });

    if (activePointers.size === 2 && pinchState) {
      const pts = Array.from(activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;
      camera.follow = false;
      camera.x -= (midX - pinchState.midX) / camera.zoom;
      camera.y -= (midY - pinchState.midY) / camera.zoom;
      pinchState.midX = midX;
      pinchState.midY = midY;
      if (pinchState.dist > 10) setZoom(pinchState.startZoom * (dist / pinchState.dist), midX, midY);
      return;
    }

    if (dragStart && activePointers.size === 1) {
      const dx = e.clientX - dragStart.x;
      const dy = e.clientY - dragStart.y;
      if (!dragStart.moved && Math.hypot(dx, dy) > 10) {
        dragStart.moved = true;
        isPanning = true;
        camera.follow = false;
        canvas.classList.add("panning");
      }
      if (isPanning) {
        camera.x = dragStart.camX - dx / camera.zoom;
        camera.y = dragStart.camY - dy / camera.zoom;
        clampCamera();
      }
    }
  });

  function handlePointerUp(e) {
    const wasPrimaryTap = dragStart && !dragStart.moved && dragStart.button === 0 && activePointers.size === 1 && !pinchState;
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) pinchState = null;
    if (activePointers.size === 0) {
      isPanning = false;
      dragStart = null;
      canvas.classList.remove("panning");
    }

    if (wasPrimaryTap) {
      const now = performance.now();
      const world = screenToWorld(e.clientX, e.clientY);
      const isDouble =
        (now - lastClick.time) <= DOUBLE_CLICK_MS &&
        Math.hypot(e.clientX - lastClick.x, e.clientY - lastClick.y) <= DOUBLE_CLICK_DIST;
      const mode = (isDouble || e.shiftKey) ? "run" : "walk";
      commandHeroMove(world.x, world.y, mode);
      if (isDouble) lastClick.time = 0;
      else lastClick = { time: now, x: e.clientX, y: e.clientY };
    }
  }

  canvas.addEventListener("pointerup", handlePointerUp);
  canvas.addEventListener("pointercancel", handlePointerUp);

  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    setZoom(camera.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY);
  }, { passive: false });

  function toggleDebugZones(force) {
    debugZones = typeof force === "boolean" ? force : !debugZones;
    btnZones.classList.toggle("active", debugZones);
  }

  btnZoomIn.addEventListener("click", () => setZoom(camera.zoom * 1.25));
  btnZoomOut.addEventListener("click", () => setZoom(camera.zoom / 1.25));
  btnCenter.addEventListener("click", () => {
    camera.follow = true;
    camera.x = hero.x;
    camera.y = hero.y;
    clampCamera();
  });
  btnZones.addEventListener("click", () => toggleDebugZones());
  btnCloseHint.addEventListener("click", () => hintPill.classList.add("hidden"));

  window.addEventListener("keydown", (e) => {
    if (e.key === "+" || e.key === "=") setZoom(camera.zoom * 1.2);
    else if (e.key === "-" || e.key === "_") setZoom(camera.zoom / 1.2);
    else if (e.key.toLowerCase() === "d") toggleDebugZones();
    else if (e.key === " " || e.key.toLowerCase() === "c") {
      camera.follow = true;
      camera.x = hero.x;
      camera.y = hero.y;
      clampCamera();
    }
  });

  function panFromMinimap(e) {
    if (!meta) return;
    const rect = miniCanvas.getBoundingClientRect();
    camera.follow = false;
    camera.x = clamp((e.clientX - rect.left) / rect.width, 0, 1) * meta.worldW;
    camera.y = clamp((e.clientY - rect.top) / rect.height, 0, 1) * meta.worldH;
    clampCamera();
  }
  miniCanvas.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    miniCanvas.setPointerCapture(e.pointerId);
    miniDragging = true;
    panFromMinimap(e);
  });
  miniCanvas.addEventListener("pointermove", (e) => { if (miniDragging) panFromMinimap(e); });
  miniCanvas.addEventListener("pointerup", () => { miniDragging = false; });
  miniCanvas.addEventListener("pointercancel", () => { miniDragging = false; });

  window.addEventListener("resize", () => { resizeCanvas(); clampCamera(); });

  // --- Bootstrap ---
  async function loadRigParts(dir, poseNames, targetMap) {
    const jobs = [];
    for (const pose of poseNames) {
      targetMap[pose] = {};
      for (const part of ["torso", "legL", "legR"]) {
        jobs.push(
          loadImage(`assets/${dir}/${pose}_${part}.webp`).then((im) => { targetMap[pose][part] = im; })
        );
      }
    }
    await Promise.all(jobs);
  }

  async function init() {
    resizeCanvas();
    loadingFill.style.width = "18%";

    const [metaRes, zonesRes, rigRes] = await Promise.all([
      fetch("assets/map_meta.json").then((r) => r.json()),
      fetch("assets/zones.json").then((r) => r.json()),
      fetch("assets/rig_meta.json").then((r) => r.json()),
    ]);
    meta = metaRes;
    zones = zonesRes;
    rigMeta = rigRes;

    baseWalkGrid = new Uint8Array(meta.navW * meta.navH);
    for (let y = 0; y < meta.navH; y++) {
      const row = meta.walkable[y];
      for (let x = 0; x < meta.navW; x++) {
        baseWalkGrid[y * meta.navW + x] = row.charCodeAt(x) === 49 ? 1 : 0;
      }
    }
    rasterizeZonesIntoGroundGrid();
    initGuards();

    hero.x = meta.start.x;
    hero.y = meta.start.y;
    camera.x = hero.x;
    camera.y = hero.y;
    camera.zoom = window.innerWidth < 720 ? 0.85 : 1.1;
    resizeCanvas();
    clampCamera();
    zoomLabelEl.textContent = Math.round(camera.zoom * 100) + "%";
    updateDistrict();

    for (let i = 0; i < 48; i++) {
      const d = meta.districts[i % meta.districts.length];
      fireflies.push({
        x: d.cx + (Math.random() - 0.5) * 760,
        y: d.cy + (Math.random() - 0.5) * 520,
        r: 1.4 + Math.random() * 1.8,
        phase: Math.random() * Math.PI * 2,
        speed: 0.7 + Math.random() * 0.9,
      });
    }

    loadingFill.style.width = "50%";
    loadingText.textContent = "Načítání animovaných částí Goblina a elfských stráží…";

    const [mini, sneakImg, crossedImg] = await Promise.all([
      loadImage("assets/minimap.webp"),
      loadImage("assets/goblin/sneak_front.webp"),
      loadImage("assets/goblin/idle_crossed.webp"),
      loadRigParts("goblin_parts", Object.keys(rigMeta.goblin), goblinParts),
      loadRigParts("guard_parts", Object.keys(rigMeta.guard), guardParts),
    ]);
    minimapImg = mini;
    goblinExtras.sneak_front = sneakImg;
    goblinExtras.idle_crossed = crossedImg;

    loadingFill.style.width = "82%";

    // Preload visible tiles around Goblin
    const vw = window.innerWidth, vh = window.innerHeight;
    const halfW = (vw * 0.5) / camera.zoom, halfH = (vh * 0.5) / camera.zoom;
    const minC = clamp(Math.floor((camera.x - halfW) / meta.tileSize), 0, meta.tileCols - 1);
    const maxC = clamp(Math.floor((camera.x + halfW) / meta.tileSize), 0, meta.tileCols - 1);
    const minR = clamp(Math.floor((camera.y - halfH) / meta.tileSize), 0, meta.tileRows - 1);
    const maxR = clamp(Math.floor((camera.y + halfH) / meta.tileSize), 0, meta.tileRows - 1);
    const tileJobs = [];
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const entry = getTile(c, r);
        if (!entry.loaded) {
          tileJobs.push(new Promise((res) => {
            entry.img.addEventListener("load", res, { once: true });
            entry.img.addEventListener("error", res, { once: true });
          }));
        }
      }
    }
    await Promise.all(tileJobs);

    loadingFill.style.width = "100%";
    loadingOverlay.classList.add("fade-out");
    setTimeout(() => loadingOverlay.remove(), 500);

    window.__TELGARION__ = {
      getState: () => ({
        hero: {
          x: hero.x, y: hero.y, z: hero.z,
          state: hero.state,
          district: hero.districtName,
          onZone: hero.onZone ? { kind: hero.onZone.kind, id: hero.onZone.zone.id } : null,
          pathLen: hero.path.length,
          queueLen: hero.actionQueue.length,
        },
        guards: guards.map((g) => ({ id: g.id, pair: g.pair, x: g.x, y: g.y, state: g.state })),
        camera: { x: camera.x, y: camera.y, zoom: camera.zoom, follow: camera.follow },
        zones: {
          blocked: zones.blocked.length,
          jumpable: zones.jumpable.length,
          climbable: zones.climbable.length,
        },
        debugZones,
        fps: Math.round(fpsAvg),
        tilesLoaded: Array.from(tileCache.values()).filter((t) => t.loaded).length,
      }),
      setZoom: (z) => setZoom(z),
      panTo: (wx, wy) => { camera.follow = false; camera.x = wx; camera.y = wy; clampCamera(); },
      toggleDebugZones: (v) => toggleDebugZones(v),
      commandMove: (wx, wy, mode = "walk") => commandHeroMove(wx, wy, mode),
      worldToScreen,
    };

    let lastTs = performance.now();
    function frame(ts) {
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      update(dt);
      render();
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  init().catch((err) => {
    console.error("Telgarion v2 init failed:", err);
    loadingText.textContent = "Chyba při načítání: " + err.message;
  });
})();
