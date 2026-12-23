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
  const hintPill = document.getElementById("hintPill");
  const btnCloseHint = document.getElementById("btnCloseHint");

  // World & Engine State
  let meta = null;
  let walkGrid = null; // Uint8Array(navW * navH)
  let minimapImg = null;
  const tileCache = new Map(); // "c_r" -> { img, loaded, failed }
  const sprites = {};

  const camera = {
    x: 2000,
    y: 1200,
    zoom: 1.0,
    targetZoom: 1.0,
    minZoom: 0.30,
    maxZoom: 2.15,
    follow: true,
  };

  const hero = {
    x: 2000,
    y: 1200,
    vx: 0,
    vy: 0,
    angle: Math.PI / 2, // facing south initially
    state: "idle", // "idle" | "walk" | "run"
    walkSpeed: 150,
    runSpeed: 325,
    path: [],
    animTime: 0,
    idleTime: 0,
    dustTimer: 0,
    heightWorld: 82, // natural scale relative to isometric doors & market stalls
    districtId: "",
    districtName: "Radniční náměstí",
  };

  const markers = [];   // click/double-click destination rings
  const particles = []; // footstep dust puffs
  const fireflies = []; // ambient warm lantern motes

  // Pointer & Gesture State
  const activePointers = new Map();
  let dragStart = null;
  let isPanning = false;
  let pinchState = null;
  let lastClick = { time: 0, x: 0, y: 0, worldX: 0, worldY: 0 };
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

  // Resize canvas with HiDPI crispness
  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (meta) {
      // Allow zooming out far enough to see the whole city
      const fitZoom = Math.min(w / meta.worldW, h / meta.worldH) * 0.96;
      camera.minZoom = clamp(fitZoom, 0.22, 0.55);
      camera.zoom = clamp(camera.zoom, camera.minZoom, camera.maxZoom);
      camera.targetZoom = clamp(camera.targetZoom, camera.minZoom, camera.maxZoom);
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
    if (vw >= meta.worldW) {
      camera.x = meta.worldW * 0.5;
    } else {
      camera.x = clamp(camera.x, vw * 0.5, meta.worldW - vw * 0.5);
    }
    if (vh >= meta.worldH) {
      camera.y = meta.worldH * 0.5;
    } else {
      camera.y = clamp(camera.y, vh * 0.5, meta.worldH - vh * 0.5);
    }
  }

  function setZoom(newZoom, anchorScreenX, anchorScreenY) {
    const clamped = clamp(newZoom, camera.minZoom, camera.maxZoom);
    const sx = anchorScreenX ?? window.innerWidth * 0.5;
    const sy = anchorScreenY ?? window.innerHeight * 0.5;
    const before = screenToWorld(sx, sy);
    camera.zoom = clamped;
    camera.targetZoom = clamped;
    const after = screenToWorld(sx, sy);
    camera.x += before.x - after.x;
    camera.y += before.y - after.y;
    clampCamera();
    zoomLabelEl.textContent = Math.round(camera.zoom * 100) + "%";
  }

  // --- Navigation (A* + BFS nearest walkable + Line-of-Sight Smoothing) ---
  function isCellWalkable(cx, cy) {
    if (cx < 0 || cy < 0 || cx >= meta.navW || cy >= meta.navH) return false;
    return walkGrid[cy * meta.navW + cx] === 1;
  }

  function worldToCell(wx, wy) {
    return {
      cx: clamp(Math.floor(wx / meta.navCell), 0, meta.navW - 1),
      cy: clamp(Math.floor(wy / meta.navCell), 0, meta.navH - 1),
    };
  }

  function cellToWorld(cx, cy) {
    return {
      x: (cx + 0.5) * meta.navCell,
      y: (cy + 0.5) * meta.navCell,
    };
  }

  function findNearestWalkableCell(cx, cy) {
    if (isCellWalkable(cx, cy)) return { cx, cy };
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
        if (walkGrid[idx] === 1) return { cx: nx, cy: ny };
        visited[idx] = 1;
        qx.push(nx);
        qy.push(ny);
      }
    }
    return { cx: Math.floor(meta.start.x / meta.navCell), cy: Math.floor(meta.start.y / meta.navCell) };
  }

  function hasLineOfSight(ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const dist = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.ceil(dist / (meta.navCell * 0.45)));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const c = worldToCell(ax + dx * t, ay + dy * t);
      if (!isCellWalkable(c.cx, c.cy)) return false;
    }
    return true;
  }

  function findPath(sx, sy, gx, gy) {
    const startC = findNearestWalkableCell(...Object.values(worldToCell(sx, sy)));
    const rawGoal = worldToCell(gx, gy);
    const goalSnapped = !isCellWalkable(rawGoal.cx, rawGoal.cy);
    const goalC = goalSnapped ? findNearestWalkableCell(rawGoal.cx, rawGoal.cy) : rawGoal;

    const finalTarget = goalSnapped ? cellToWorld(goalC.cx, goalC.cy) : { x: gx, y: gy };

    // Fast path: direct line of sight!
    if (hasLineOfSight(sx, sy, finalTarget.x, finalTarget.y)) {
      return [finalTarget];
    }

    // 8-direction A* on 144x96 grid
    const W = meta.navW, H = meta.navH, N = W * H;
    const gScore = new Float32Array(N);
    gScore.fill(1e9);
    const parent = new Int32Array(N);
    parent.fill(-1);
    const closed = new Uint8Array(N);

    const sIdx = startC.cy * W + startC.cx;
    const gIdx = goalC.cy * W + goalC.cx;
    gScore[sIdx] = 0;

    // Simple binary min-heap for fast A*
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
        if (closed[nIdx] || walkGrid[nIdx] === 0) continue;
        // Prevent diagonal corner-cutting through water
        if (d >= 4 && (walkGrid[cy * W + nx] === 0 || walkGrid[ny * W + cx] === 0)) continue;
        const ng = curG + dirs[d][2];
        if (ng < gScore[nIdx]) {
          gScore[nIdx] = ng;
          parent[nIdx] = cur;
          const h = Math.hypot(goalC.cx - nx, goalC.cy - ny);
          heapPush(nIdx, ng + h);
        }
      }
    }

    if (!found) return [finalTarget];

    // Reconstruct raw world points
    const rawPts = [];
    let cur = gIdx;
    while (cur !== -1 && cur !== sIdx) {
      rawPts.push(cellToWorld(cur % W, (cur / W) | 0));
      cur = parent[cur];
    }
    rawPts.reverse();
    if (rawPts.length > 0) rawPts[rawPts.length - 1] = finalTarget;
    else rawPts.push(finalTarget);

    // Line-of-sight string pulling for silky-smooth straight paths
    const smooth = [];
    let anchor = { x: sx, y: sy };
    let i = 0;
    while (i < rawPts.length) {
      let furthest = i;
      for (let j = rawPts.length - 1; j > i; j--) {
        if (hasLineOfSight(anchor.x, anchor.y, rawPts[j].x, rawPts[j].y)) {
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

  function commandHeroMove(worldX, worldY, mode) {
    if (!meta) return;
    const wx = clamp(worldX, 40, meta.worldW - 40);
    const wy = clamp(worldY, 40, meta.worldH - 40);
    const path = findPath(hero.x, hero.y, wx, wy);
    if (!path.length) return;
    const endPt = path[path.length - 1];
    if (Math.hypot(endPt.x - hero.x, endPt.y - hero.y) < 6) return;

    hero.path = path;
    hero.state = mode; // "walk" or "run"
    hero.idleTime = 0;
    camera.follow = true;
    updateHeroStateHud();

    // Destination ring marker
    markers.push({
      x: endPt.x,
      y: endPt.y,
      mode,
      age: 0,
      maxAge: mode === "run" ? 0.95 : 0.80,
    });
  }

  function updateHeroStateHud() {
    heroStateBadge.classList.remove("state-idle", "state-walk", "state-run");
    if (hero.state === "run") {
      heroStateBadge.classList.add("state-run");
      heroStateText.textContent = "Běh";
    } else if (hero.state === "walk") {
      heroStateBadge.classList.add("state-walk");
      heroStateText.textContent = "Chůze";
    } else {
      heroStateBadge.classList.add("state-idle");
      heroStateText.textContent = "Stojí";
    }
  }

  function updateDistrict() {
    if (!meta) return;
    let best = meta.districts[0];
    let bestD = Infinity;
    for (const d of meta.districts) {
      const dist = Math.hypot(hero.x - d.cx, hero.y - d.cy);
      if (dist < bestD) {
        bestD = dist;
        best = d;
      }
    }
    if (best && best.id !== hero.districtId) {
      hero.districtId = best.id;
      hero.districtName = best.name;
      districtNameEl.textContent = best.name;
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

  // --- Goblin Directional Sprite Selection & Procedural Stride Animation ---
  function selectGoblinSprite() {
    // Normalize angle to [-PI, PI], where 0 = East, PI/2 = South, -PI/2 = North, +-PI = West
    const a = hero.angle;
    const deg = ((a * 180) / Math.PI + 360) % 360; // 0=E, 90=S, 180=W, 270=N

    if (hero.state === "run") {
      // Dynamic running poses!
      if (deg >= 235 && deg <= 305) {
        return { img: sprites.stand_back, flipX: false, leanBoost: 1.35 };
      }
      if (deg > 60 && deg < 120) {
        return { img: sprites.lunge_front, flipX: false, leanBoost: 0.7 };
      }
      if (deg <= 60 || deg >= 305) {
        return { img: sprites.run_right, flipX: false, leanBoost: 1.0 };
      }
      return { img: sprites.run_right, flipX: true, leanBoost: 1.0 };
    }

    // Idle flavor: after standing still > 6.5s, cross arms smugly
    if (hero.state === "idle" && hero.idleTime > 6.5 && (deg > 20 && deg < 160)) {
      return { img: sprites.idle_crossed, flipX: deg > 95, leanBoost: 0 };
    }

    // Walk / Idle 8-direction turnaround sprites
    if (deg >= 225 && deg <= 315) {
      return { img: sprites.stand_back, flipX: false, leanBoost: 0.6 };
    }
    if (deg >= 65 && deg <= 115) {
      return { img: sprites.stand_front, flipX: false, leanBoost: 0.5 };
    }
    if (deg > 25 && deg < 65) {
      return { img: sprites.stand_fr, flipX: false, leanBoost: 0.8 };
    }
    if (deg > 115 && deg < 155) {
      return { img: sprites.stand_fr, flipX: true, leanBoost: 0.8 };
    }
    if (deg <= 25 || deg > 315) {
      return { img: sprites.stand_right, flipX: false, leanBoost: 1.0 };
    }
    return { img: sprites.stand_left, flipX: false, leanBoost: 1.0 };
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

  // --- Update Loop ---
  function update(dt) {
    if (!meta) return;

    // Smooth hero movement along A* path
    if (hero.path.length > 0) {
      const target = hero.path[0];
      const dx = target.x - hero.x;
      const dy = target.y - hero.y;
      const dist = Math.hypot(dx, dy);
      const speed = hero.state === "run" ? hero.runSpeed : hero.walkSpeed;
      const step = speed * dt;

      if (dist > 0.01) {
        // Smooth angular turn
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
          hero.vx = 0;
          hero.vy = 0;
          hero.state = "idle";
          updateHeroStateHud();
        }
      } else {
        hero.vx = (dx / dist) * speed;
        hero.vy = (dy / dist) * speed;
        hero.x += hero.vx * dt;
        hero.y += hero.vy * dt;
      }

      hero.animTime += dt * (hero.state === "run" ? 13.5 : 8.2);
      hero.dustTimer -= dt;
      if (hero.dustTimer <= 0) {
        spawnDust(hero.x, hero.y - 2, hero.state === "run");
        hero.dustTimer = hero.state === "run" ? 0.075 : 0.19;
      }
      updateDistrict();
    } else {
      hero.idleTime += dt;
      hero.animTime += dt * 2.4;
    }

    // Smooth camera follow
    if (camera.follow) {
      const lerp = 1 - Math.exp(-dt * 6.5);
      camera.x += (hero.x - camera.x) * lerp;
      camera.y += (hero.y - camera.y) * lerp;
      clampCamera();
    }

    // Update destination markers
    for (let i = markers.length - 1; i >= 0; i--) {
      markers[i].age += dt;
      if (markers[i].age >= markers[i].maxAge) markers.splice(i, 1);
    }

    // Update dust particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.r += dt * (p.isRun ? 11 : 6);
    }

    // Update ambient lantern fireflies
    for (const f of fireflies) {
      f.phase += dt * f.speed;
      f.x += Math.cos(f.phase * 0.7) * 8 * dt;
      f.y += Math.sin(f.phase * 0.5) * 6 * dt;
    }
  }

  // --- Render Loop ---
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

    // 1. Low-res minimap backdrop (guarantees zero blank tiles while streaming)
    if (minimapImg) {
      ctx.drawImage(minimapImg, 0, 0, meta.worldW, meta.worldH);
    }

    // 2. Visible high-res 512x512 WebP tiles (+ 1 tile preload ring)
    const halfW = (vw * 0.5) / camera.zoom;
    const halfH = (vh * 0.5) / camera.zoom;
    const minC = clamp(Math.floor((camera.x - halfW) / meta.tileSize) - 1, 0, meta.tileCols - 1);
    const maxC = clamp(Math.floor((camera.x + halfW) / meta.tileSize) + 1, 0, meta.tileCols - 1);
    const minR = clamp(Math.floor((camera.y - halfH) / meta.tileSize) - 1, 0, meta.tileRows - 1);
    const maxR = clamp(Math.floor((camera.y + halfH) / meta.tileSize) + 1, 0, meta.tileRows - 1);

    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const tile = getTile(c, r);
        if (tile.loaded) {
          ctx.drawImage(tile.img, c * meta.tileSize, r * meta.tileSize, meta.tileSize, meta.tileSize);
        }
      }
    }

    // 3. Subtle active path breadcrumbs (Robin Hood tactical feel)
    if (hero.path.length > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(hero.x, hero.y);
      for (const pt of hero.path) ctx.lineTo(pt.x, pt.y);
      ctx.strokeStyle = hero.state === "run" ? "rgba(251, 191, 36, 0.38)" : "rgba(110, 231, 168, 0.32)";
      ctx.lineWidth = 2.5 / Math.sqrt(camera.zoom);
      ctx.setLineDash([7, 7]);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Destination click / double-click rings
    for (const m of markers) {
      const t = m.age / m.maxAge;
      const alpha = (1 - t) * 0.9;
      const rx = 12 + t * (m.mode === "run" ? 30 : 22);
      const ry = rx * 0.56;
      ctx.save();
      ctx.strokeStyle = m.mode === "run"
        ? "rgba(251, 191, 36, " + alpha.toFixed(3) + ")"
        : "rgba(110, 231, 168, " + alpha.toFixed(3) + ")";
      ctx.lineWidth = m.mode === "run" ? 3 : 2.2;
      ctx.beginPath();
      ctx.ellipse(m.x, m.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (m.mode === "run") {
        // Second inner sprint ring!
        const rx2 = 6 + t * 18;
        ctx.beginPath();
        ctx.ellipse(m.x, m.y, rx2, rx2 * 0.56, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 5. Footstep dust puffs
    for (const p of particles) {
      const t = p.age / p.maxAge;
      const a = (1 - t) * (p.isRun ? 0.42 : 0.28);
      ctx.fillStyle = p.isRun
        ? "rgba(224, 186, 132, " + a.toFixed(3) + ")"
        : "rgba(196, 178, 152, " + a.toFixed(3) + ")";
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.r, p.r * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 6. Goblin Hero with dynamic ground shadow & stride animation
    drawGoblin();

    // 7. Ambient warm lantern motes
    for (const f of fireflies) {
      const glow = 0.25 + 0.35 * Math.sin(f.phase * 1.9);
      ctx.fillStyle = "rgba(255, 214, 132, " + glow.toFixed(3) + ")";
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // 8. Minimap update
    renderMinimap();
  }

  function drawGoblin() {
    const sel = selectGoblinSprite();
    const img = sel.img;
    if (!img || !img.complete) return;

    let bobY = 0;
    let tilt = 0;
    let scaleX = 1;
    let scaleY = 1;

    if (hero.state === "walk") {
      const s = Math.sin(hero.animTime);
      bobY = -Math.abs(s) * 5.2;
      tilt = s * 0.065 * sel.leanBoost;
      scaleY = 1 + Math.abs(s) * 0.035 - 0.015;
      scaleX = 1 / Math.sqrt(scaleY);
    } else if (hero.state === "run") {
      const s = Math.sin(hero.animTime);
      bobY = -Math.abs(s) * 8.8;
      // Forward sprint lean in direction of motion
      const dirSign = Math.cos(hero.angle) >= 0 ? 1 : -1;
      tilt = (dirSign * 0.075 + s * 0.095) * sel.leanBoost;
      scaleY = 1 + Math.abs(s) * 0.055 - 0.025;
      scaleX = 1 / Math.sqrt(scaleY);
    } else {
      // Gentle idle breathing
      const b = Math.sin(hero.animTime);
      scaleY = 1 + b * 0.014;
      scaleX = 1 - b * 0.008;
    }

    const drawH = hero.heightWorld;
    const drawW = drawH * (img.naturalWidth / img.naturalHeight);

    // Dynamic elliptical ground shadow (shrinks slightly at stride peak)
    const shadowScale = 1 + bobY * 0.022;
    ctx.save();
    ctx.fillStyle = "rgba(8, 6, 4, 0.48)";
    ctx.beginPath();
    ctx.ellipse(hero.x, hero.y + 2, 22 * shadowScale, 10.5 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle selection ring under feet (classic Robin Hood / Commandos isometric cue)
    ctx.strokeStyle = hero.state === "run"
      ? "rgba(251, 191, 36, 0.62)"
      : hero.state === "walk"
        ? "rgba(110, 231, 168, 0.55)"
        : "rgba(214, 173, 96, 0.42)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(hero.x, hero.y + 2, 24, 11.5, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Draw Goblin sprite anchored at feet (hero.x, hero.y)
    ctx.translate(hero.x, hero.y + bobY);
    ctx.rotate(tilt);
    ctx.scale((sel.flipX ? -1 : 1) * scaleX, scaleY);
    ctx.drawImage(img, -drawW * 0.5, -drawH + 4, drawW, drawH);
    ctx.restore();
  }

  function renderMinimap() {
    if (!meta || !minimapImg) return;
    const mw = miniCanvas.width;
    const mh = miniCanvas.height;
    miniCtx.clearRect(0, 0, mw, mh);
    miniCtx.drawImage(minimapImg, 0, 0, mw, mh);

    const sx = mw / meta.worldW;
    const sy = mh / meta.worldH;

    // Active path on minimap
    if (hero.path.length > 0) {
      miniCtx.strokeStyle = hero.state === "run" ? "#fbbf24" : "#6ee7a8";
      miniCtx.lineWidth = 1.5;
      miniCtx.beginPath();
      miniCtx.moveTo(hero.x * sx, hero.y * sy);
      for (const pt of hero.path) miniCtx.lineTo(pt.x * sx, pt.y * sy);
      miniCtx.stroke();
    }

    // Camera viewport box
    const vw = (window.innerWidth / camera.zoom) * sx;
    const vh = (window.innerHeight / camera.zoom) * sy;
    const vx = camera.x * sx - vw * 0.5;
    const vy = camera.y * sy - vh * 0.5;
    miniCtx.strokeStyle = "rgba(242, 207, 131, 0.85)";
    miniCtx.lineWidth = 1.4;
    miniCtx.strokeRect(vx, vy, vw, vh);

    // Goblin dot
    const gx = hero.x * sx;
    const gy = hero.y * sy;
    miniCtx.fillStyle = hero.state === "run" ? "#fbbf24" : "#6ee7a8";
    miniCtx.beginPath();
    miniCtx.arc(gx, gy, 3.8, 0, Math.PI * 2);
    miniCtx.fill();
    miniCtx.strokeStyle = "#111";
    miniCtx.lineWidth = 1.2;
    miniCtx.stroke();
  }

  // --- Input Handling (Click = Walk, Double-Click = Run, Drag = Pan, Wheel/Pinch = Zoom) ---
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button });

    if (activePointers.size === 2) {
      // Begin pinch-to-zoom
      const pts = Array.from(activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;
      pinchState = { dist, midX, midY, startZoom: camera.zoom };
      isPanning = true;
      dragStart = null;
      return;
    }

    if (activePointers.size === 1) {
      dragStart = {
        x: e.clientX,
        y: e.clientY,
        camX: camera.x,
        camY: camera.y,
        button: e.button,
        moved: false,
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
      // Pan with midpoint delta
      camera.x -= (midX - pinchState.midX) / camera.zoom;
      camera.y -= (midY - pinchState.midY) / camera.zoom;
      pinchState.midX = midX;
      pinchState.midY = midY;
      if (pinchState.dist > 10) {
        setZoom(pinchState.startZoom * (dist / pinchState.dist), midX, midY);
      }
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

      if (isDouble) {
        lastClick.time = 0; // reset so a 3rd tap starts fresh
      } else {
        lastClick = { time: now, x: e.clientX, y: e.clientY, worldX: world.x, worldY: world.y };
      }
    }
  }

  canvas.addEventListener("pointerup", handlePointerUp);
  canvas.addEventListener("pointercancel", handlePointerUp);

  // Mouse wheel zoom centered on cursor
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    setZoom(camera.zoom * factor, e.clientX, e.clientY);
  }, { passive: false });

  // HUD Buttons
  btnZoomIn.addEventListener("click", () => setZoom(camera.zoom * 1.25));
  btnZoomOut.addEventListener("click", () => setZoom(camera.zoom / 1.25));
  btnCenter.addEventListener("click", () => {
    camera.follow = true;
    camera.x = hero.x;
    camera.y = hero.y;
    clampCamera();
  });
  btnCloseHint.addEventListener("click", () => hintPill.classList.add("hidden"));

  // Keyboard shortcuts
  window.addEventListener("keydown", (e) => {
    if (e.key === "+" || e.key === "=") setZoom(camera.zoom * 1.2);
    else if (e.key === "-" || e.key === "_") setZoom(camera.zoom / 1.2);
    else if (e.key === " " || e.key.toLowerCase() === "c") {
      camera.follow = true;
      camera.x = hero.x;
      camera.y = hero.y;
      clampCamera();
    }
  });

  // Interactive Minimap pan
  function panFromMinimap(e) {
    if (!meta) return;
    const rect = miniCanvas.getBoundingClientRect();
    const nx = clamp((e.clientX - rect.left) / rect.width, 0, 1);
    const ny = clamp((e.clientY - rect.top) / rect.height, 0, 1);
    camera.follow = false;
    camera.x = nx * meta.worldW;
    camera.y = ny * meta.worldH;
    clampCamera();
  }
  miniCanvas.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    miniCanvas.setPointerCapture(e.pointerId);
    miniDragging = true;
    panFromMinimap(e);
  });
  miniCanvas.addEventListener("pointermove", (e) => {
    if (miniDragging) panFromMinimap(e);
  });
  miniCanvas.addEventListener("pointerup", () => { miniDragging = false; });
  miniCanvas.addEventListener("pointercancel", () => { miniDragging = false; });

  window.addEventListener("resize", () => {
    resizeCanvas();
    clampCamera();
  });

  // --- Bootstrap ---
  async function init() {
    resizeCanvas();
    loadingFill.style.width = "20%";
    const resp = await fetch("assets/map_meta.json");
    meta = await resp.json();

    // Unpack walkability grid
    walkGrid = new Uint8Array(meta.navW * meta.navH);
    for (let y = 0; y < meta.navH; y++) {
      const row = meta.walkable[y];
      for (let x = 0; x < meta.navW; x++) {
        walkGrid[y * meta.navW + x] = row.charCodeAt(x) === 49 ? 1 : 0;
      }
    }

    hero.x = meta.start.x;
    hero.y = meta.start.y;
    camera.x = hero.x;
    camera.y = hero.y;
    camera.zoom = window.innerWidth < 720 ? 0.85 : 1.05;
    camera.targetZoom = camera.zoom;
    resizeCanvas();
    clampCamera();
    zoomLabelEl.textContent = Math.round(camera.zoom * 100) + "%";
    updateDistrict();

    // Seed ambient lantern fireflies across city districts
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
    loadingText.textContent = "Příprava Goblina a dlaždic města…";

    const spriteNames = [
      "stand_front", "stand_right", "stand_back", "stand_left", "stand_fr",
      "run_right", "lunge_front", "idle_crossed",
    ];

    const [mini, ...loadedSprites] = await Promise.all([
      loadImage("assets/minimap.webp"),
      ...spriteNames.map((n) => loadImage("assets/goblin/" + n + ".webp")),
    ]);
    minimapImg = mini;
    spriteNames.forEach((n, idx) => { sprites[n] = loadedSprites[idx]; });

    loadingFill.style.width = "80%";

    // Preload initial visible tiles around Goblin before lifting curtain
    const vw = window.innerWidth, vh = window.innerHeight;
    const halfW = (vw * 0.5) / camera.zoom;
    const halfH = (vh * 0.5) / camera.zoom;
    const minC = clamp(Math.floor((camera.x - halfW) / meta.tileSize), 0, meta.tileCols - 1);
    const maxC = clamp(Math.floor((camera.x + halfW) / meta.tileSize), 0, meta.tileCols - 1);
    const minR = clamp(Math.floor((camera.y - halfH) / meta.tileSize), 0, meta.tileRows - 1);
    const maxR = clamp(Math.floor((camera.y + halfH) / meta.tileSize), 0, meta.tileRows - 1);
    const initTilePromises = [];
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const entry = getTile(c, r);
        if (!entry.loaded) {
          initTilePromises.push(new Promise((res) => {
            entry.img.addEventListener("load", res, { once: true });
            entry.img.addEventListener("error", res, { once: true });
          }));
        }
      }
    }
    await Promise.all(initTilePromises);

    loadingFill.style.width = "100%";
    loadingOverlay.classList.add("fade-out");
    setTimeout(() => loadingOverlay.remove(), 500);

    // Expose read-only inspection & helper hook for automated verification
    window.__TELGARION__ = {
      getState: () => ({
        hero: { x: hero.x, y: hero.y, state: hero.state, district: hero.districtName, pathLen: hero.path.length },
        camera: { x: camera.x, y: camera.y, zoom: camera.zoom, follow: camera.follow },
        world: { w: meta.worldW, h: meta.worldH, districts: meta.districts.length },
        tilesLoaded: Array.from(tileCache.values()).filter((t) => t.loaded).length,
      }),
      setZoom: (z) => setZoom(z),
      worldToScreen,
    };

    // Main 60fps loop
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
    console.error("Telgarion init failed:", err);
    loadingText.textContent = "Chyba při načítání: " + err.message;
  });
})();
