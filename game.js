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
  const districtLabelEl = document.getElementById("districtLabel");
  const minimapTitleEl = document.getElementById("minimapTitle");
  const currentMapLabelEl = document.getElementById("currentMapLabel");
  const btnMapPicker = document.getElementById("btnMapPicker");
  const btnCloseMapPicker = document.getElementById("btnCloseMapPicker");
  const mapPickerOverlay = document.getElementById("mapPickerOverlay");

  const MAPS = {
    telgarion: {
      id: "telgarion",
      title: "Telgarion",
      bannerLabel: "MĚSTO TELGARION",
      minimapTitle: "TELGARION",
      metaUrl: "assets/map_meta.json",
      zonesUrl: "assets/zones.json",
      minimapUrl: "assets/minimap.webp",
      tilesDir: "assets/tiles",
      hasKing: true,
    },
    vesnice: {
      id: "vesnice",
      title: "Vesnice",
      bannerLabel: "VESNICE · OKRAJ HVOZDU",
      minimapTitle: "VESNICE",
      metaUrl: "assets/vesnice/map_meta.json",
      zonesUrl: "assets/vesnice/zones.json",
      minimapUrl: "assets/vesnice/minimap.webp",
      tilesDir: "assets/vesnice/tiles",
      hasKing: false,
    },
    sun_city: {
      id: "sun_city",
      title: "Chrám Slunce",
      bannerLabel: "SLUNEČNÍ MĚSTO",
      minimapTitle: "CHRÁM SLUNCE",
      metaUrl: "assets/sun_city/map_meta.json",
      zonesUrl: "assets/sun_city/zones.json",
      minimapUrl: "assets/sun_city/minimap.webp",
      tilesDir: "assets/sun_city/tiles",
      hasKing: false,
    },
    krcma: {
      id: "krcma",
      title: "Krčma",
      bannerLabel: "KRČMA U MEDVĚDA",
      minimapTitle: "KRČMA",
      metaUrl: "assets/krcma/map_meta.json",
      zonesUrl: "assets/krcma/zones.json",
      minimapUrl: "assets/krcma/minimap.webp",
      tilesDir: "assets/krcma/tiles",
      hasKing: false,
      interior: true,
    },
  };
  let currentMapId = "telgarion";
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
  // v15: per-map character scale (map meta "charScale"), e.g. the tavern interior is drawn larger
  let charScale = 1;
  function applyMapCharScale() {
    charScale = (meta && Number(meta.charScale) > 0) ? Number(meta.charScale) : 1;
    const def = HERO_CATALOG.find((h) => h.id === currentHeroId);
    if (def) hero.heightWorld = def.height * charScale;
    hero.walkSpeed = 150 * charScale;
    hero.runSpeed = 325 * charScale;
  }
  // larger bodies, but capped so narrow gaps between tavern tables stay open
  function heroCollideR() { return 6 * Math.min(charScale, 1.5); }
  let minimapImg = null;
  let debugZones = false;

  const tileCache = new Map();
  const HERO_CATALOG = [
    { id: "goblin",    name: "Goblin",              sub: "Zvěd · boj, skok, šplhání",     height: 80,  canCombat: true,  canTraverse: true,  portrait: "assets/heroes/portraits/goblin.webp" },
    { id: "snekryt",   name: "Šnekryt – Rytíř vlastní důležitosti", sub: "Mluvící šnek v ukradené rytířské zbroji · palcát, krytí ulitou", height: 104, canCombat: true, canTraverse: false, portrait: "assets/heroes/portraits/snekryt.webp" },
    { id: "orc",       name: "Bílý ork",            sub: "Válečník · sekera, široký sek", height: 112, canCombat: true,  canTraverse: false, portrait: "assets/heroes/portraits/orc.webp" },
    { id: "tavern",    name: "Šenkýřka",            sub: "Hospodská · chůze a běh",       height: 96,  canCombat: false, canTraverse: false, dressSway: true, portrait: "assets/heroes/portraits/tavern.webp" },
    { id: "elf",       name: "Elfí střelec",        sub: "Lovec s kuší · chůze a běh",    height: 98,  canCombat: false, canTraverse: false, portrait: "assets/heroes/portraits/elf.webp" },
    { id: "minotaur",  name: "Minotaur",            sub: "Rudý kolos · chůze a běh",      height: 116, canCombat: false, canTraverse: false, portrait: "assets/heroes/portraits/minotaur.webp" },
    { id: "dwarf",     name: "Trpaslík s vlkem",    sub: "Průvodce + vlk · chůze a běh",  height: 78,  canCombat: false, canTraverse: false, hasWolf: true, portrait: "assets/heroes/portraits/dwarf.webp" },
    { id: "sorceress", name: "Čarodějka z džungle", sub: "Mágyně s holí · chůze a běh",   height: 96,  canCombat: false, canTraverse: false, portrait: "assets/heroes/portraits/sorceress.webp" },
    { id: "mole",      name: "Krtek horník",        sub: "Kutil s lucernou · chůze a běh",height: 76,  canCombat: false, canTraverse: false, lanternGlow: true, portrait: "assets/heroes/portraits/mole.webp" },
    { id: "pirate",    name: "Pirátka",             sub: "Korzárka · chůze a běh",        height: 96,  canCombat: false, canTraverse: false, portrait: "assets/heroes/portraits/pirate.webp" },
    { id: "wolfman",   name: "Vlčí válečník",       sub: "Vlkodlak · chůze a běh",        height: 114, canCombat: false, canTraverse: false, portrait: "assets/heroes/portraits/wolfman.webp" },
    { id: "winged",    name: "Okřídlený slepec",    sub: "Poutník · chůze a běh",         height: 104, canCombat: false, canTraverse: false, wingSway: true, portrait: "assets/heroes/portraits/winged.webp" },
    { id: "scribe",    name: "Písař",               sub: "Půlčík s brkem · chůze a běh",  height: 74,  canCombat: false, canTraverse: false, portrait: "assets/heroes/portraits/scribe.webp" },
    { id: "scholar",   name: "Učenec s ocasem",     sub: "Knihomol · chůze a běh",        height: 98,  canCombat: false, canTraverse: false, tailSway: true, portrait: "assets/heroes/portraits/scholar.webp" },
    { id: "bard",      name: "Bard",                sub: "Pěvec s loutnou · chůze a běh", height: 98,  canCombat: false, canTraverse: false, capeSway: true, portrait: "assets/heroes/portraits/bard.webp" },
  ];
  let currentHeroId = "goblin";
  let carouselIdx = 0;
  const heroRosterParts = {};
  let wolfImg = null;
  const wolfCompanion = { x: 0, y: 0, angle: 0, animTime: 0, moving: false };
  function currentHeroDef() { return HERO_CATALOG.find((h) => h.id === currentHeroId) || HERO_CATALOG[0]; }
  const goblinParts = {}; // pose -> { torso, legL, legR }
  const guardParts = {};  // pose -> { torso, legL, legR }
  const skretParts = {};
  const trollParts = {};
  const trollCombatImgs = {};  // pose -> { torso, legL, legR }
  const kingParts = {};   // pose -> { torso, legL, legR }
  const skretCombatImgs = {};
  const SKRET_COMBAT_FILES = [
    "skret_ready","skret_overhead","skret_side","skret_block","skret_planted",
    "skret_thrust","skret_charge","skret_lunge","skret_cry",
    "death_00","death_01","death_02","death_03","death_04","death_05"
  ];
  const goblinExtras = { climb: [] }; // sneak_front, idle_crossed, climb cycle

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
  let king = null;      // zmatený Král Telgarionu
  let timeScale = 1;    // debug / test zrychlení času
  let hoverKing = false;
  const mouseWorld = { x: -9999, y: -9999, inside: false };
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

  let allGroundObstaclePolys = [];

  function isPointInGroundObstacle(wx, wy, r = 0) {
    for (let k = 0; k < allGroundObstaclePolys.length; k++) {
      const poly = allGroundObstaclePolys[k];
      if (pointInPoly(wx, wy, poly)) return true;
      if (r > 0) {
        if (
          pointInPoly(wx + r, wy, poly) ||
          pointInPoly(wx - r, wy, poly) ||
          pointInPoly(wx, wy + r, poly) ||
          pointInPoly(wx, wy - r, poly)
        ) return true;
      }
    }
    return false;
  }

  function isPointBlockedOnGround(wx, wy, r = 6) {
    if (!meta || !groundWalkGrid) return false;
    const c = worldToCell(wx, wy);
    if (!isCellWalkable(c.cx, c.cy, groundWalkGrid)) return true;
    return isPointInGroundObstacle(wx, wy, r);
  }

  function rasterizeZonesIntoGroundGrid() {
    groundWalkGrid = new Uint8Array(baseWalkGrid);
    const W = meta.navW, H = meta.navH, CELL = meta.navCell;
    allGroundObstaclePolys = [
      ...zones.blocked.map((z) => z.poly),
      ...zones.jumpable.map((z) => z.poly),
      ...zones.climbable.map((z) => z.poly),
    ];
    const inset = CELL * 0.35;
    for (let cy = 0; cy < H; cy++) {
      const wy = (cy + 0.5) * CELL;
      for (let cx = 0; cx < W; cx++) {
        if (groundWalkGrid[cy * W + cx] === 0) continue;
        const wx = (cx + 0.5) * CELL;
        if (isPointInGroundObstacle(wx, wy, inset)) {
          groundWalkGrid[cy * W + cx] = 0;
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
    const steps = Math.max(2, Math.ceil(dist / 8));
    const checkObs = (grid === groundWalkGrid);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const px = ax + dx * t, py = ay + dy * t;
      const c = worldToCell(px, py);
      if (!isCellWalkable(c.cx, c.cy, grid)) return false;
      if (checkObs && i < steps && isPointInGroundObstacle(px, py, 6 * Math.min(charScale, 1.5))) return false;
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

    if (!found) return [];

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

    const canTrav = currentHeroDef().canTraverse;
    // Case C: Target is a JUMPABLE low object (Goblin only)
    if (canTrav && hit && hit.kind === "jumpable") {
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

    // Case D: Target is a CLIMBABLE city wall (hradby, Goblin only)
    if (canTrav && hit && hit.kind === "climbable") {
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
        name: g.name || g.npcLabel || zones.npcLabel || "Elfský strážný",
        npcKind: g.npcKind || zones.npcKind || "guard",
        pair: g.pair,
        patrolPath: null,
        patrolIdx: 0,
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
        isBoss: Boolean(g.isBoss),
        heightWorld: g.heightWorld || 104,
        hp: g.maxHp || 5,
        maxHp: g.maxHp || 5,
        stompPhase: 0,
        bossAtkCount: 0,
        dead: false,
        dying: false,
        deathT: 0,
        deathFrame: 0,
        combat: false,
        blockT: 0,
        atkCd: 0.6 + (idx % 3) * 0.2,
        alertT: 0,
        pose: null,
        poseT: 0,
        combo: 0,
        comboT: 0,
        incoming: 0,
        hurtFlash: 0,
      });
    });
  }

  function updateGuards(dt) {
    for (const g of guards) {
      if (g.dead || g.dying || g.combat) continue;
      if (g.state === "idle") {
        g.pauseTimer -= dt;
        g.animTime += dt * 2.0;
        if (g.pauseTimer <= 0) {
          g.state = "walk";
        }
        continue;
      }

      const wp = g.waypoints[g.wpIdx];
      if (!g.patrolPath) {
        if (hasLineOfSight(g.x, g.y, wp.x, wp.y, groundWalkGrid)) {
          g.patrolPath = [wp];
        } else {
          const p = findPath(g.x, g.y, wp.x, wp.y, groundWalkGrid);
          g.patrolPath = p.length ? p : [wp];
        }
        g.patrolIdx = 0;
      }
      const tgt = g.patrolPath[g.patrolIdx] || wp;
      const dx = tgt.x - g.x;
      const dy = tgt.y - g.y;
      const dist = Math.hypot(dx, dy);
      const step = g.speed * dt;

      if (dist > 0.01) {
        const desired = Math.atan2(dy, dx);
        let diff = desired - g.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        g.angle += diff * Math.min(1, dt * 14);
      }

      if (dist <= step) {
        if (!isPointBlockedOnGround(tgt.x, tgt.y, 4)) {
          g.x = tgt.x;
          g.y = tgt.y;
        }
        g.patrolIdx++;
        if (g.patrolIdx >= g.patrolPath.length) {
          g.patrolPath = null;
          if (g.loop) {
            g.wpIdx = (g.wpIdx + 1) % g.waypoints.length;
          } else {
            if (g.wpIdx === g.waypoints.length - 1) g.dir = -1;
            else if (g.wpIdx === 0) g.dir = 1;
            g.wpIdx += g.dir;
          }
          g.state = "idle";
          g.pauseTimer = g.pauseDur;
        }
      } else {
        const nx = g.x + (dx / dist) * step;
        const ny = g.y + (dy / dist) * step;
        if (!isPointBlockedOnGround(nx, ny, 4)) {
          g.x = nx; g.y = ny;
        } else if (!isPointBlockedOnGround(nx, g.y, 4)) {
          g.x = nx;
        } else if (!isPointBlockedOnGround(g.x, ny, 4)) {
          g.y = ny;
        } else {
          g.patrolPath = null;
        }
        g.animTime += dt * (g.isBoss ? 5.2 : 6.8);
        if (g.isBoss) {
          const prevBeat = Math.floor((g.stompPhase || 0) / Math.PI);
          g.stompPhase = (g.stompPhase || 0) + dt * 5.2;
          if (Math.floor(g.stompPhase / Math.PI) > prevBeat) {
            const distH = Math.hypot(hero.x - g.x, hero.y - g.y);
            if (distH < 440) {
              spawnDust(g.x, g.y + 2, true);
              if (distH < 280) combat.shake = Math.max(combat.shake, 0.07);
            }
          }
        }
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
      entry.img.src = MAPS[currentMapId].tilesDir + "/t_" + c + "_" + r + ".webp";
      tileCache.set(key, entry);
    }
    return entry;
  }


  // ===== v9 frame cycles (video walk), configured per hero and direction in assets/anim_meta.json =====
  // anim_meta.json: { heroes: { <heroId>: { <cycleName>: { src, frames, fw, fh, anchorX, anchorY, contentTop, dirs:[...], states:[...], mirror?, cycleMul? } } } }
  // dirs use 8 names: right, down-right, down, down-left, left, up-left, up, up-right (screen directions).
  const frameCycles = {};
  const frameCycleImgs = {};
  const orcCombatImgs = {};
  let orcCombatMeta = null;
  let animClock = 0;
  let lastFrameCycle = null;
  let lastGuardCycle = null;
  let lastGuardAttack = null;
  const DIR8 = ["right", "down-right", "down", "down-left", "left", "up-left", "up", "up-right"];
  function dirNameFromAngle(angle) {
    const deg = ((angle * 180) / Math.PI + 360) % 360; // 0=E, 90=S (toward camera)
    return DIR8[Math.round(deg / 45) % 8];
  }
  function frameCycleFor(kind, angle, state) {
    const bank = frameCycles[kind];
    if (!bank) return null;
    const dir = dirNameFromAngle(angle);
    for (const [name, def] of Object.entries(bank)) {
      const states = def.states || ["walk", "run"];
      if (!states.includes(state)) continue;
      if (!def.dirs || !def.dirs.includes(dir)) continue;
      const img = frameCycleImgs[kind + ":" + name];
      if (img && img.complete && img.naturalWidth) return { img, def, name, dir };
    }
    return null;
  }
  function drawFrameCycle(fc, x, y, z, heightWorld, state, angle) {
    const { img, def } = fc;
    const n = def.frames;
    const mul = def.cycleMul || 1;
    const phase = ((((animClock * mul) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2);
    const still = state !== "walk" && state !== "run";
    const fi = still ? (def.idleFrame || 0) : Math.floor(phase * n) % n;
    lastFrameCycle = { hero: fc.hero, cycle: fc.name, dir: fc.dir, frame: fi, state };
    const contentH = Math.max(1, def.anchorY - def.contentTop);
    const scale = heightWorld / contentH;
    const dw = def.fw * scale;
    const dh = def.fh * scale;
    ctx.save();
    ctx.translate(x, y - z);
    if (def.mirror) ctx.scale(-1, 1);
    if (still && def.breathe) {
      const b = Math.sin(animClock * 1.1);
      ctx.translate(0, 0);
      ctx.scale(1 - b * 0.006, 1 + b * 0.014);
    }
    if (state === "run") {
      // faster playback comes from animTime; add forward lean toward movement and a stronger bob
      const side = Math.cos(angle);
      if (def.runWaddle) {
        const w = Math.sin(animClock);
        ctx.translate(w * heightWorld * 0.025, 0);
        ctx.rotate(w * 0.06);
      }
      const bob = Math.abs(Math.sin(animClock)) * heightWorld * 0.03;
      const stride = Math.sin(animClock * 2);
      ctx.translate(0, -bob);
      ctx.rotate(side * 0.075);
      ctx.scale(1.0 - stride * 0.012, 1.0 + stride * 0.018);
    }
    ctx.drawImage(img, fi * def.fw, 0, def.fw, def.fh, -def.anchorX * scale, -def.anchorY * scale, dw, dh);
    ctx.restore();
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
      return { pose: "stand_right", flipX: true };
    } else if (kind === "king") {
      // King poses: stand_front, stand_fr (3/4 right), stand_back, stand_left (profile facing left)
      if (deg >= 225 && deg <= 315) return { pose: "stand_back", flipX: false };
      if (deg >= 65 && deg <= 115)  return { pose: "stand_front", flipX: false };
      if (deg > 25 && deg < 65)     return { pose: "stand_fr", flipX: false };
      if (deg > 115 && deg < 155)   return { pose: "stand_fr", flipX: true };
      if (deg <= 25 || deg > 315)   return { pose: "stand_left", flipX: true };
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
    let { kind, x, y, z, angle, state, animTime, idleTime, heightWorld, isHero, jumpProgress } = opts;
    const isCustomHero = (kind !== "goblin" && kind !== "guard" && kind !== "skret" && kind !== "king" && kind !== "troll");
    const partsMap = kind === "goblin" ? goblinParts : kind === "skret" ? skretParts : kind === "troll" ? trollParts : isCustomHero ? (heroRosterParts[kind] || goblinParts) : guardParts;
    const metaMap  = kind === "goblin" ? rigMeta.goblin : kind === "skret" ? rigMeta.skret : kind === "troll" ? rigMeta.troll : isCustomHero ? ((rigMeta.heroes && rigMeta.heroes[kind]) || rigMeta.goblin) : rigMeta.guard;

    // Ground shadow stays on ground (or object top) while character elevates by z!
    const shadowScale = clamp(1.0 - z * 0.005, 0.58, 1.0);
    ctx.save();
    ctx.fillStyle = isHero ? "rgba(8, 6, 4, 0.48)" : "rgba(8, 6, 4, 0.42)";
    ctx.beginPath();
    const shMul = (kind === "troll" ? 1.85 : ((heightWorld / charScale) > 108 ? 1.22 : 1.0)) * charScale;
    ctx.ellipse(x, y + 2, (isHero ? 21 : 23) * shMul * shadowScale, (isHero ? 10 : 10.5) * shMul * shadowScale, 0, 0, Math.PI * 2);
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
      ctx.ellipse(x, y - z + 2, 23 * charScale, 11 * charScale, 0, 0, Math.PI * 2);
      ctx.lineWidth = 1.8 * charScale;
      ctx.stroke();
    }

    // Optional frame-by-frame cycles (video walk), per hero and direction.
    const fcKind = isHero ? kind : (kind === "guard" ? "guard" : null);
    let fc = fcKind ? frameCycleFor(fcKind, angle, state) : null;
    if (!fc && isHero && frameCycles[kind] && !(rigMeta.heroes && rigMeta.heroes[kind])) {
      fc = frameCycleFor(kind, angle, "walk") || frameCycleFor(kind, angle, "idle");
      if (fc && state !== "walk" && state !== "run") state = "idle";
    }
    if (isHero && !fc) lastFrameCycle = null;
    if (!isHero && kind === "guard") lastGuardCycle = fc ? { cycle: fc.name, dir: fc.dir, frame: Math.floor(((((animTime * (fc.def.cycleMul || 1)) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) /(Math.PI * 2) * fc.def.frames) } : null;
    if (fc) {
      animClock = animTime;
      fc.hero = kind;
      drawFrameCycle(fc, x, y, z, heightWorld, state, angle);
      ctx.restore();
      return;
    }

    // Special Goblin poses: Climb / Jump / Long-Idle Crossed Arms
    if (kind === "goblin" && state === "climb") {
      const frames = goblinExtras.climb || [];
      const n = frames.length;
      let img = null;
      if (n) {
        const dir = (hero.activeAction && hero.activeAction.type === "climb" && hero.activeAction.toZ < hero.activeAction.fromZ) ? -1 : 1;
        let fi = Math.floor(animTime * 1.55) % n;
        if (fi < 0) fi += n;
        if (dir < 0) fi = (n - 1 - fi) % n;
        img = frames[fi];
      }
      if (img && img.complete && img.naturalHeight) {
        // Same world scale as the standing Goblin sprite (source art normalized to 192 px).
        const scale = heightWorld / 192;
        const drawW = img.naturalWidth * scale;
        const drawH = img.naturalHeight * scale;
        ctx.translate(x, y - z);
        ctx.drawImage(img, -drawW * 0.5, -drawH + 4, drawW, drawH);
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
      const s2 = Math.sin(animTime * 2);
      const lag = Math.sin(animTime - 0.55); // natural secondary follow-through
      const isHeavy = kind === "troll";
      // Elastic step bounce + subtle footstrike squash/stretch
      const stepPulse = Math.abs(c);
      bobY = -stepPulse * (isRun ? 6.2 : isHeavy ? 4.4 : 3.4);
      const sqAmp = isRun ? 0.052 : isHeavy ? 0.048 : 0.028;
      squashY = 1 + (stepPulse - 0.45) * sqAmp;
      squashX = 1 - (stepPulse - 0.45) * (sqAmp * 0.72);
      if (pm.isSide) {
        const amp = isRun ? 0.62 : isHeavy ? 0.42 : 0.48;
        angL = -s * amp;
        angR =  s * amp;
        liftL = Math.max(0,  c) * (isRun ? 10.5 : isHeavy ? 7.2 : 6.0);
        liftR = Math.max(0, -c) * (isRun ? 10.5 : isHeavy ? 7.2 : 6.0);
        dxL =  s * (isRun ? 7.8 : isHeavy ? 4.8 : 4.2);
        dxR = -s * (isRun ? 7.8 : isHeavy ? 4.8 : 4.2);
        // Knee-bend shortening on forward swing
        syL = 1 - Math.max(0,  c) * (isRun ? 0.17 : 0.11);
        syR = 1 - Math.max(0, -c) * (isRun ? 0.17 : 0.11);
        torsoLean = (isRun ? 0.16 : isHeavy ? 0.07 : 0.05) + lag * (isRun ? 0.045 : 0.025);
      } else {
        const amp = isRun ? 0.44 : isHeavy ? 0.30 : 0.31;
        angL =  s * amp;
        angR = -s * amp;
        liftL = Math.max(0,  s) * (isRun ? 12.0 : isHeavy ? 8.0 : 7.4);
        liftR = Math.max(0, -s) * (isRun ? 12.0 : isHeavy ? 8.0 : 7.4);
        syL = 1 - Math.max(0,  s) * (isRun ? 0.17 : 0.11);
        syR = 1 - Math.max(0, -s) * (isRun ? 0.17 : 0.11);
        // Subtle hip-sway counter-rotation in front/back views
        torsoLean = -s * (isHeavy ? 0.055 : isRun ? 0.048 : 0.032) + s2 * 0.008;
      }
      if (isCustomHero) {
        const hd = currentHeroDef();
        if (hd.dressSway || hd.wingSway || hd.tailSway || hd.capeSway) {
          torsoLean += lag * (hd.wingSway ? 0.068 : 0.045);
        }
      }
    } else if (isJump) {
      const p = jumpProgress || 0.5;
      angL = -0.38; angR = 0.44;
      liftL = 8; liftR = 10;
      syL = 0.85; syR = 0.83;
      torsoLean = 0.14;
      if (p < 0.16 || p > 0.84) { squashX = 1.11; squashY = 0.89; }
      else { squashX = 0.94; squashY = 1.07; }
    } else {
      // Alive idle breathing + subtle weight shift
      const b = Math.sin(animTime);
      squashY = 1 + b * 0.018;
      squashX = 1 - b * 0.010;
      torsoLean = Math.sin(animTime * 0.5) * 0.016;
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


  // --- Zmatený král: rig (plášť v trupu, boty pod lemem) ---
  function drawKing() {
    if (!king || king.alpha <= 0.01 || !rigMeta.king) return;
    const k = king;
    const { pose, flipX } = choosePose("king", k.angle, k.state === "walk" ? "walk" : "idle");
    const parts = kingParts[pose];
    const pm = rigMeta.king[pose];
    if (!parts || !pm) return;

    const heightWorld = k.heightWorld;
    const scale = heightWorld / pm.h;
    const drawW = pm.w * scale;
    const drawH = heightWorld;
    const moving = k.state === "walk" || k.phase === "enter" || k.phase === "exit";

    ctx.save();
    ctx.globalAlpha = k.alpha;

    // shadow
    ctx.fillStyle = "rgba(8, 6, 4, 0.42)";
    ctx.beginPath();
    ctx.ellipse(k.x, k.y + 2, 22 * k.scaleVis, 10 * k.scaleVis, 0, 0, Math.PI * 2);
    ctx.fill();


    const s = Math.sin(k.animTime);
    const c = Math.cos(k.animTime);
    let bobY = 0;
    let angL = 0, angR = 0, liftL = 0, liftR = 0, dxL = 0, dxR = 0;
    let cloakSway = 0;
    let tilt = 0;

    if (moving && k.alpha > 0.05) {
      bobY = -Math.abs(c) * 2.0;
      if (pm.isSide) {
        // profile faces left: forward is -x in sprite space
        const amp = 0.62;
        angL =  s * amp;
        angR = -s * amp;
        dxL = -s * 18;
        dxR =  s * 18;
        liftL = Math.max(0,  c) * 10;
        liftR = Math.max(0, -c) * 10;
      } else {
        const amp = 0.40;
        angL =  s * amp;
        angR = -s * amp;
        liftL = Math.max(0,  s) * 15;
        liftR = Math.max(0, -s) * 15;
      }
      cloakSway = Math.sin(k.animTime) * 0.028;
    } else {
      const b = Math.sin(k.animTime * 0.9);
      bobY = b * 0.6;
      tilt = k.confusedTilt;
      cloakSway = Math.sin(k.animTime * 0.7) * 0.012;
    }

    ctx.translate(k.x, k.y + bobY);
    ctx.scale((flipX ? -1 : 1) * k.scaleVis, k.scaleVis);
    if (tilt) ctx.rotate(tilt);

    const ox = -drawW * 0.5;
    const oy = -drawH + 4;
    const hemY = pm.hipY * scale;

    function drawBoot(img, hipX, ang, dx, lift) {
      const px = ox + hipX * scale;
      const py = oy + hemY;
      ctx.save();
      ctx.translate(px + dx * scale, py - lift * scale);
      ctx.rotate(ang);
      ctx.drawImage(img, -hipX * scale, -hemY, drawW, drawH);
      ctx.restore();
    }

    drawBoot(parts.legL, pm.hipXL, angL, dxL, liftL);
    drawBoot(parts.legR, pm.hipXR, angR, dxR, liftR);

    // cloak stays intact; gentle sway pivoted at the shoulders
    ctx.save();
    const shY = oy + drawH * 0.22;
    ctx.translate(0, shY);
    ctx.rotate(cloakSway);
    ctx.drawImage(parts.torso, ox, oy - shY, drawW, drawH);
    ctx.restore();

    ctx.restore();
  }


  function drawGateOcclusion() {
    if (!king || !king.clipGate || !zones.king || !zones.king.gateMask) return;
    const m = zones.king.gateMask;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(m[0][0], m[0][1]);
    for (let i = 1; i < m.length; i++) ctx.lineTo(m[i][0], m[i][1]);
    ctx.closePath();
    ctx.clip();
    const ts = meta.tileSize;
    const minC = clamp(Math.floor(Math.min(...m.map(p => p[0])) / ts), 0, meta.tileCols - 1);
    const maxC = clamp(Math.floor(Math.max(...m.map(p => p[0])) / ts), 0, meta.tileCols - 1);
    const minR = clamp(Math.floor(Math.min(...m.map(p => p[1])) / ts), 0, meta.tileRows - 1);
    const maxR = clamp(Math.floor(Math.max(...m.map(p => p[1])) / ts), 0, meta.tileRows - 1);
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const tile = getTile(c, r);
        if (tile.loaded) ctx.drawImage(tile.img, c * ts, r * ts, ts, ts);
      }
    }
    ctx.restore();
  }

  function drawKingLabels() {
    if (!king || king.alpha <= 0.05) return;
    const k = king;
    const near = Math.hypot(hero.x - k.x, hero.y - k.y) < ((zones.king && zones.king.labelDistance) || 240);
    const showName = near || hoverKing;
    const topY = k.y - k.heightWorld * k.scaleVis - 10;

    if (showName) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, k.alpha + 0.15);
      ctx.font = "700 15px Cinzel, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const label = k.name;
      const tw = ctx.measureText(label).width;
      const bw = tw + 18, bh = 22;
      const bx = k.x - bw / 2, by = topY - bh - (k.speech ? 34 : 0);
      ctx.fillStyle = "rgba(28, 20, 12, 0.82)";
      ctx.strokeStyle = "rgba(232, 196, 110, 0.9)";
      ctx.lineWidth = 1.4;
      roundRect(bx, by, bw, bh, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#f6e2a8";
      ctx.fillText(label, k.x, by + bh / 2 + 1);
      ctx.restore();
    }

    if (k.speech && k.speechT > 0) {
      const dur = k.speechDur || 2.5;
      const fadeIn = Math.min(1, (dur - k.speechT) / 0.18);
      const fadeOut = Math.min(1, k.speechT / 0.25);
      const a = Math.max(0, Math.min(fadeIn, fadeOut)) * k.alpha;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = "600 16px 'Crimson Pro', Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const tw = ctx.measureText(k.speech).width;
      const bw = tw + 22, bh = 28;
      const bx = k.x - bw / 2;
      const by = topY - bh - 8;
      ctx.fillStyle = "rgba(248, 236, 206, 0.95)";
      ctx.strokeStyle = "rgba(120, 82, 32, 0.95)";
      ctx.lineWidth = 1.6;
      roundRect(bx, by, bw, bh, 9);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(k.x - 6, by + bh - 1);
      ctx.lineTo(k.x + 6, by + bh - 1);
      ctx.lineTo(k.x, by + bh + 8);
      ctx.closePath();
      ctx.fillStyle = "rgba(248, 236, 206, 0.95)";
      ctx.fill();
      ctx.fillStyle = "#3a2410";
      ctx.fillText(k.speech, k.x, by + bh / 2 + 1);
      ctx.restore();
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function randRange(a, b) { return a + Math.random() * (b - a); }

  function kingCfg() { return zones.king; }

  function kingPointWalkable(x, y) {
    const c = worldToCell(x, y);
    return isCellWalkable(c.cx, c.cy, groundWalkGrid);
  }

  function kingInWander(x, y) {
    return pointInPoly(x, y, kingCfg().wander);
  }

  function pickKingWanderTarget() {
    const poly = kingCfg().wander;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of poly) {
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
      minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
    }
    for (let i = 0; i < 40; i++) {
      const x = randRange(minX, maxX);
      const y = randRange(minY, maxY);
      if (!kingInWander(x, y) || !kingPointWalkable(x, y)) continue;
      const d = Math.hypot(x - king.x, y - king.y);
      if (d < 45 || d > 230) continue;
      if (!hasLineOfSight(king.x, king.y, x, y, groundWalkGrid)) continue;
      return { x, y };
    }
    return { x: kingCfg().gate[0], y: kingCfg().gate[1] + 40 };
  }

  function kingSetWalkTarget(tx, ty) {
    king.tx = tx;
    king.ty = ty;
    king.state = "walk";
    king.path = null;
    if (!hasLineOfSight(king.x, king.y, tx, ty, groundWalkGrid)) {
      king.path = findPath(king.x, king.y, tx, ty, groundWalkGrid);
      king.pathIdx = 0;
    }
  }

  function kingSay(text) {
    const cfg = kingCfg();
    const lines = cfg.speech || [];
    king.speech = text || lines[Math.floor(Math.random() * lines.length)] || "Hmm…";
    king.speechDur = cfg.speechDuration || 2.5;
    king.speechT = king.speechDur;
  }

  function initKing() {
    if (!zones.king) { king = null; return; }
    const cfg = zones.king;
    const st = cfg.start || cfg.gate;
    king = {
      name: cfg.name || "Král Telgarionu",
      x: st[0], y: st[1],
      tx: st[0], ty: st[1],
      angle: Math.PI / 2,
      state: "idle",
      phase: "wander", // wander | pause | look | to_gate | enter | inside | exit
      animTime: 0,
      heightWorld: cfg.heightWorld || 118,
      speed: cfg.speed || 58,
      alpha: 1,
      scaleVis: 1,
      clipGate: false,
      pauseT: 0.6,
      visitT: randRange((cfg.firstVisit || [14, 22])[0], (cfg.firstVisit || [14, 22])[1]),
      insideT: 0,
      enterP: 0,
      speech: null,
      speechT: 0,
      speechDur: cfg.speechDuration || 2.5,
      speechCd: randRange(4, 8),
      confusedTilt: 0,
      lookT: 0,
      lookDir: 1,
      path: null,
      pathIdx: 0,
      trips: 0,
      entered: false,
      reappeared: false,
      walked: 0,
    };
  }

  function kingMoveToward(dt, tx, ty, speed) {
    const dx = tx - king.x, dy = ty - king.y;
    const dist = Math.hypot(dx, dy);
    const step = speed * dt;
    if (dist > 0.5) {
      const desired = Math.atan2(dy, dx);
      let diff = desired - king.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      king.angle += diff * Math.min(1, dt * 8);
    }
    if (dist <= step) {
      king.walked += dist;
      king.x = tx; king.y = ty;
      return true;
    }
    king.x += (dx / dist) * step;
    king.y += (dy / dist) * step;
    king.walked += step;
    king.animTime += dt * 7.2;
    king.state = "walk";
    return false;
  }

  function kingFollowPathOrTarget(dt, speed) {
    if (king.path && king.pathIdx < king.path.length) {
      const p = king.path[king.pathIdx];
      if (kingMoveToward(dt, p.x, p.y, speed)) king.pathIdx++;
      return king.pathIdx >= king.path.length && Math.hypot(king.tx - king.x, king.ty - king.y) < 4;
    }
    return kingMoveToward(dt, king.tx, king.ty, speed);
  }

  function startKingPause(confused) {
    king.state = "idle";
    king.phase = confused ? "look" : "pause";
    king.pauseT = confused ? randRange(1.1, 2.4) : randRange(0.5, 1.6);
    king.lookT = 0;
    king.lookDir = Math.random() < 0.5 ? -1 : 1;
  }

  function updateKing(dt) {
    if (!king || !zones.king) return;
    const cfg = zones.king;
    const speed = king.speed;

    if (king.speechT > 0) {
      king.speechT -= dt;
      if (king.speechT <= 0) { king.speech = null; king.speechT = 0; }
    } else if (king.phase !== "inside" && king.alpha > 0.5) {
      king.speechCd -= dt;
      if (king.speechCd <= 0) {
        kingSay();
        const se = cfg.speechEvery || [10, 18];
        king.speechCd = randRange(se[0], se[1]);
      }
    }

    if (king.phase === "inside") {
      king.insideT -= dt;
      king.alpha = 0;
      king.state = "idle";
      if (king.insideT <= 0) {
        king.phase = "exit";
        king.enterP = 0;
        king.x = cfg.gateInside[0];
        king.y = cfg.gateInside[1];
        king.angle = Math.PI / 2;
        king.clipGate = true;
        king.alpha = 0;
        king.scaleVis = 0.7;
      }
      return;
    }

    if (king.phase === "enter") {
      const dur = cfg.enterDuration || 1.6;
      king.enterP += dt / dur;
      const p = Math.min(1, king.enterP);
      const g0 = cfg.gate, g1 = cfg.gateInside;
      king.x = g0[0] + (g1[0] - g0[0]) * p;
      king.y = g0[1] + (g1[1] - g0[1]) * p;
      king.angle = -Math.PI / 2;
      king.state = "walk";
      king.animTime += dt * 7.2;
      king.alpha = p < 0.35 ? 1 : Math.max(0, 1 - (p - 0.35) / 0.65);
      king.scaleVis = 1 - 0.28 * p;
      king.clipGate = p > 0.12;
      if (p >= 1) {
        king.phase = "inside";
        king.alpha = 0;
        king.clipGate = false;
        king.entered = true;
        king.trips++;
        const ins = cfg.insideFor || [5, 12];
        king.insideT = randRange(ins[0], ins[1]);
        king.speech = null;
      }
      return;
    }

    if (king.phase === "exit") {
      const dur = cfg.enterDuration || 1.6;
      king.enterP += dt / dur;
      const p = Math.min(1, king.enterP);
      const g0 = cfg.gateInside, g1 = cfg.gate;
      king.x = g0[0] + (g1[0] - g0[0]) * p;
      king.y = g0[1] + (g1[1] - g0[1]) * p;
      king.angle = Math.PI / 2;
      king.state = "walk";
      king.animTime += dt * 7.2;
      king.alpha = Math.min(1, p / 0.7);
      king.scaleVis = 0.72 + 0.28 * p;
      king.clipGate = p < 0.85;
      if (p >= 1) {
        king.phase = "wander";
        king.alpha = 1;
        king.scaleVis = 1;
        king.clipGate = false;
        king.reappeared = true;
        const ve = cfg.visitEvery || [20, 40];
        king.visitT = randRange(ve[0], ve[1]);
        startKingPause(true);
        if (Math.random() < 0.7) kingSay("Hmm… šel jsem ven, nebo dovnitř?");
      }
      return;
    }

    // visit timer only while outside
    king.visitT -= dt;
    if (king.visitT <= 0 && king.phase !== "to_gate") {
      king.phase = "to_gate";
      kingSetWalkTarget(cfg.gate[0], cfg.gate[1]);
    }

    if (king.phase === "to_gate") {
      const arrived = kingFollowPathOrTarget(dt, speed * 1.05);
      if (arrived || Math.hypot(king.x - cfg.gate[0], king.y - cfg.gate[1]) < 6) {
        king.x = cfg.gate[0];
        king.y = cfg.gate[1];
        king.phase = "enter";
        king.enterP = 0;
        king.angle = -Math.PI / 2;
      }
      return;
    }

    if (king.phase === "pause" || king.phase === "look") {
      king.state = "idle";
      king.pauseT -= dt;
      king.animTime += dt * 2.2;
      if (king.phase === "look") {
        // confused looking left / right
        king.lookT += dt;
        const period = 0.7;
        if (king.lookT > period) {
          king.lookT = 0;
          king.lookDir *= -1;
        }
        const targetAng = king.lookDir < 0 ? Math.PI : 0;
        let diff = targetAng - king.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        king.angle += diff * Math.min(1, dt * 6);
        king.confusedTilt = Math.sin(king.animTime * 1.7) * 0.07;
      } else {
        king.confusedTilt *= Math.max(0, 1 - dt * 3);
      }
      if (king.pauseT <= 0) {
        king.confusedTilt = 0;
        const t = pickKingWanderTarget();
        king.phase = "wander";
        kingSetWalkTarget(t.x, t.y);
        // occasional mid-plan reversal: walk a bit then turn back
        king.maybeReverse = Math.random() < 0.28;
        king.reverseAt = randRange(0.35, 0.7);
        king.segStartX = king.x;
        king.segStartY = king.y;
        king.segLen = Math.hypot(t.x - king.x, t.y - king.y);
      }
      return;
    }

    // wander walk
    if (king.maybeReverse && king.segLen > 1) {
      const done = Math.hypot(king.x - king.segStartX, king.y - king.segStartY) / king.segLen;
      if (done >= king.reverseAt) {
        king.maybeReverse = false;
        // turn around and go back toward start, then pause confused
        kingSetWalkTarget(king.segStartX, king.segStartY);
        king.phase = "wander";
        king.afterReversePause = true;
      }
    }
    const arrived = kingFollowPathOrTarget(dt, speed);
    if (arrived) {
      if (king.afterReversePause) {
        king.afterReversePause = false;
        startKingPause(true);
      } else {
        startKingPause(Math.random() < 0.55);
      }
    }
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


  // ===== v4 COMBAT =====
  const combatImgs = {};
  const COMBAT_FILES = [
    "gob_crouch","gob_leap","gob_throw","gob_stance","gob_spin","gob_dash","gob_sweep","gob_taunt","gob_stab",
    "guard_idle","guard_ready","guard_lunge","guard_overhead","guard_block","guard_spark","guard_charge",
    "guard_side","guard_high","guard_planted","guard_thrust","guard_cry",
    "death_00","death_01","death_02","death_03","death_04","death_05","death_06","death_07","death_08","death_09","death_10","death_11"
  ];
  const TILE = 32;
  const THROW_RANGE = TILE * 6.8;
  const MELEE_RANGE = 58;
  const ORC_MELEE_RANGE = 80;     // sekera dosáhne dál
  const ORC_MELEE_CD = 1.08;      // pomalejší než Goblin (0.62)
  const ORC_SWING_DUR = 0.92;
  const ORC_IMPACT_AT = 0.46;     // podíl animace, kdy čepel dopadne
  const ORC_CLEAVE_DMG = 2;
  // v13 Šnekryt – palcát
  const SNEK_MELEE_RANGE = 74;
  const SNEK_MELEE_CD = 1.5;       // pomalejší než Bílý ork (1.08)
  const SNEK_SWING_DUR = 1.22;
  const SNEK_IMPACT_AT = 0.56;
  const SNEK_MACE_DMG = 3;
  const SNEK_MAX_HP = 14;
  const SNEK_BLOCK_CHANCE = 0.35;
  const SNEK_POUND_CHANCE = 0.25;  // šance na úder do země: malá plošná rána + omráčení
  const SNEK_LINES = ["Ve jménu… mě!", "Pokloň se, chátro!", "Tohle bude bolet. Mě ne.", "Za Šnekryta!"];
  const snekImgs = {};
  let snekMeta = null;
  const GUARD_REACH = 70;
  const HELP_RADIUS = 280;
  const combat = {
    targetId: null,
    intent: null, // throw | melee
    throwCd: 0,
    throwCdMax: 2.5,
    meleeCd: 0,
    meleeCdMax: 0.62,
    pose: null,
    poseT: 0,
    knives: [],
    fx: [],
    combo: 0,
    comboShow: 0,
    shake: 0,
    hp: 10,
    maxHp: 10,
    dead: false,
    hurtT: 0,
    calmT: 99,
    repathT: 0,
    attackIndex: 0,
    blocks: 0,
    hitsLanded: 0,
    guardHitsOnGoblin: 0,
    kills: 0,
    hitStop: 0,
    orcSwing: null,   // { t, dur, hit, cleave }
    orcBlockT: 0,
    orcBlockCd: 0,
    orcBlocks: 0,
    snekSwing: null,  // { t, dur, hit, targetId, pound }
    snekShellT: 0,    // krytí ulitou
    snekShellCd: 0,
    snekShells: 0,
    snekImpact: null, // { t, x, y, pound }
    snekPlumeT: 0,    // dokmit chocholu
    snekDeathT: 0,
    snekLineIdx: 0,
  };
  const MELEE_POSES = ["gob_leap", "gob_sweep", "gob_spin", "gob_stab", "gob_dash"];
  const GUARD_ATTACKS = ["guard_thrust", "guard_lunge", "guard_overhead", "guard_side", "guard_spark", "guard_charge"];

  function combatTarget() {
    if (!combat.targetId) return null;
    const g = guards.find((x) => x.id === combat.targetId);
    if (!g || g.dead) return null;
    return g;
  }

  function livingGuardAt(wx, wy) {
    let best = null, bestD = 48;
    for (const g of guards) {
      if (g.dead) continue;
      const cx = g.x;
      const cy = g.y - g.heightWorld * 0.42;
      const d = Math.hypot(wx - cx, (wy - cy) * 0.85);
      if (d < bestD) { bestD = d; best = g; }
    }
    return best;
  }

  function selectGuard(g) {
    combat.targetId = g ? g.id : null;
  }

  function nearestLivingGuard() {
    let best = null, bd = Infinity;
    for (const g of guards) {
      if (g.dead || g.dying) continue;
      const d = Math.hypot(g.x - hero.x, g.y - hero.y);
      if (d < bd) { bd = d; best = g; }
    }
    return best;
  }

  function alertGuard(g, reason) {
    if (!g || g.dead || g.dying) return;
    g.combat = true;
    g.alertT = Math.max(g.alertT || 0, 1.6);
    g.chase = true;
    if (reason === "knife") g.fromKnife = true;
  }

  function callHelp(origin) {
    for (const g of guards) {
      if (g.dead || g.dying || g === origin) continue;
      const near = Math.hypot(g.x - origin.x, g.y - origin.y) < HELP_RADIUS;
      const pair = origin.pair && g.pair && origin.pair === g.pair;
      if (near || pair) alertGuard(g, "help");
    }
  }

  function addFx(kind, x, y, text, color) {
    combat.fx.push({ kind, x, y, text, color, age: 0, maxAge: kind === "num" || kind === "text" ? 0.9 : 0.32 });
  }

  function faceToward(ent, tx, ty) {
    ent.angle = Math.atan2(ty - ent.y, tx - ent.x);
  }

  function startThrow() {
    if (currentHeroId === "orc" || currentHeroId === "snekryt") return false; // Bílý ork ani Šnekryt nemají vrhací nůž
    if (!currentHeroDef().canCombat || combat.dead || combat.throwCd > 0) return false;
    let t = combatTarget();
    if (!t) { t = nearestLivingGuard(); if (t) selectGuard(t); }
    if (!t) return false;
    combat.intent = "throw";
    combat.repathT = 0;
    return true;
  }

  function startMelee() {
    if (!currentHeroDef().canCombat || combat.dead) return false;
    let t = combatTarget();
    if (!t) { t = nearestLivingGuard(); if (t) selectGuard(t); }
    if (!t) return false;
    combat.intent = "melee";
    combat.repathT = 0;
    return true;
  }

  function cancelCombatIntent() {
    combat.intent = null;
  }

  function releaseKnife(target) {
    combat.throwCd = combat.throwCdMax;
    combat.pose = "gob_throw";
    combat.poseT = 0.42;
    faceToward(hero, target.x, target.y);
    const ang = Math.atan2((target.y - 36) - (hero.y - 40), target.x - hero.x);
    combat.knives.push({
      x: hero.x + Math.cos(ang) * 18,
      y: hero.y - 42 + Math.sin(ang) * 10,
      tx: target.x,
      ty: target.y - 40,
      targetId: target.id,
      ang,
      spin: 0,
      speed: 540,
    });
    hero.state = "idle";
  }

  function damageGuard(g, amount, fromMelee) {
    if (!g || g.dead || g.dying) return;
    // block chance: every 3rd incoming hit, unless already staggered by combo
    g.incoming = (g.incoming || 0) + 1;
    if (g.isBoss ? (g.incoming % 6 === 5) : (g.incoming % 3 === 2)) {
      g.blockT = 0.55;
      g.pose = g.incoming % 2 === 0 ? "guard_planted" : "guard_block";
      g.poseT = 0.55;
      addFx("text", g.x, g.y - g.heightWorld - 8, "Blok!", "#f6e7b0");
      addFx("spark", g.x, g.y - 48, null, "#ffe08a");
      combat.blocks++;
      alertGuard(g, "hit");
      callHelp(g);
      return;
    }
    if (fromMelee) {
      g.comboT = 1.7;
      g.combo = (g.combo || 0) + 1;
      combat.combo = g.combo;
      combat.comboShow = 1.4;
      if (g.combo >= 3) amount += 1;
    } else {
      g.combo = 0;
      combat.combo = 0;
    }
    g.hp -= amount;
    combat.hitsLanded++;
    addFx("num", g.x + 8, g.y - g.heightWorld + 6, String(amount) + (fromMelee && g.combo >= 3 ? "!" : ""), "#ffd36a");
    addFx("spark", g.x, g.y - 46, null, "#fff1b0");
    combat.shake = Math.max(combat.shake, 0.18);
    g.hurtFlash = 0.18;
    alertGuard(g, fromMelee ? "melee" : "knife");
    callHelp(g);
    if (g.hp <= 0) {
      g.hp = 0;
      g.dying = true;
      g.deathT = 0;
      g.combat = false;
      g.chase = false;
      combat.kills++;
      if (combat.targetId === g.id) combat.targetId = null;
      if (combat.intent && !combatTarget()) combat.intent = null;
    }
  }

  function hurtGoblin(amount) {
    if (combat.dead) return;
    // Bílý ork občas vykryje ránu sekerou (póza krytí)
    if (currentHeroId === "orc" && combat.orcBlockCd <= 0 && combat.hurtT <= 0 && Math.random() < 0.3) {
      combat.orcBlockT = 0.5;
      combat.orcBlockCd = 2.4;
      combat.orcBlocks++;
      combat.calmT = 0;
      addFx("text", hero.x, hero.y - hero.heightWorld - 8, "Kryt!", "#f6e7b0");
      addFx("spark", hero.x, hero.y - hero.heightWorld * 0.55, null, "#ffe08a");
      return;
    }
    // Šnekryt se občas schová do ulity (krytí „Ulita“)
    if (currentHeroId === "snekryt" && combat.snekShellCd <= 0 && combat.snekShellT <= 0 && Math.random() < SNEK_BLOCK_CHANCE) {
      combat.snekShellT = 0.85;
      combat.snekShellCd = 2.2;
      combat.snekShells++;
      combat.calmT = 0;
      const chip = Math.random() < 0.5 ? 1 : 0;
      addFx("text", hero.x, hero.y - hero.heightWorld - 8, chip ? "Ulita! (-1)" : "Ulita! Tuk!", "#f6e7b0");
      addFx("spark", hero.x, hero.y - hero.heightWorld * 0.45, null, "#ffe08a");
      combat.snekImpact = { t: 0, x: hero.x, y: hero.y, pound: false, tuk: true };
      if (chip > 0) {
        combat.hp = Math.max(0, combat.hp - chip);
        combat.guardHitsOnGoblin++;
        if (combat.hp <= 0) snekDie();
        updateGoblinHpBar();
      }
      return;
    }
    combat.hp = Math.max(0, combat.hp - amount);
    combat.hurtT = 0.7;
    if (currentHeroId === "snekryt") combat.snekPlumeT = 0.8;
    combat.calmT = 0;
    combat.guardHitsOnGoblin++;
    addFx("num", hero.x, hero.y - hero.heightWorld - hero.z, "-" + amount, "#ff6b6b");
    combat.shake = Math.max(combat.shake, 0.22);
    const card = document.getElementById("heroHud");
    if (card) {
      card.classList.remove("hit-flash");
      void card.offsetWidth;
      card.classList.add("hit-flash");
    }
    if (combat.hp <= 0) {
      combat.dead = true;
      combat.intent = null;
      hero.state = "idle";
      hero.path = [];
      hero.actionQueue = [];
      hero.activeAction = null;
      if (currentHeroId === "snekryt") { combat.snekDeathT = 0; combat.snekSwing = null; addFx("text", hero.x, hero.y - hero.heightWorld - 10, "Šnek ustupuje… do ulity!", "#f6e7b0"); }
      const ov = document.getElementById("fallenOverlay");
      if (ov && currentHeroId !== "snekryt") {
        const h2 = ov.querySelector("h2");
        if (h2) h2.textContent = currentHeroDef().name + " padl";
        ov.classList.remove("hidden");
      }
    }
    updateGoblinHpBar();
  }

  function updateGoblinHpBar() {
    const fill = document.getElementById("goblinHpFill");
    const txt = document.getElementById("goblinHpText");
    if (fill) fill.style.width = Math.round((combat.hp / combat.maxHp) * 100) + "%";
    if (txt) txt.textContent = Math.ceil(combat.hp) + "/" + combat.maxHp;
  }

  function updateCooldownUi() {
    const thr = document.getElementById("btnThrow");
    const mel = document.getElementById("btnMelee");
    if (thr) thr.style.setProperty("--cd", String(clamp(combat.throwCd / combat.throwCdMax, 0, 1)));
    if (mel) mel.style.setProperty("--cd", String(clamp(combat.meleeCd / combat.meleeCdMax, 0, 1)));
  }

  function moveHeroToward(tx, ty, dt, run) {
    const path = findPath(hero.x, hero.y, tx, ty, groundWalkGrid);
    hero.actionQueue = [];
    hero.activeAction = null;
    if (path.length) {
      hero.path = path;
      hero.activeAction = { type: "path", path, mode: run ? "run" : "walk" };
      hero.state = run ? "run" : "walk";
    }
  }

  function guardStepToward(g, tx, ty, dt, speed) {
    if (!g.chasePath || g.repathT <= 0 || Math.hypot((g.chaseGoalX || 0) - tx, (g.chaseGoalY || 0) - ty) > 40) {
      g.chasePath = findPath(g.x, g.y, tx, ty, groundWalkGrid);
      g.chaseIdx = 0;
      g.repathT = 0.55;
      g.chaseGoalX = tx;
      g.chaseGoalY = ty;
    }
    g.repathT -= dt;
    if (!g.chasePath || g.chaseIdx >= g.chasePath.length) {
      const dx = tx - g.x, dy = ty - g.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 2) { g.state = "idle"; return; }
      const step = speed * dt;
      g.angle = Math.atan2(dy, dx);
      const nx = g.x + (dx / dist) * Math.min(step, dist);
      const ny = g.y + (dy / dist) * Math.min(step, dist);
      if (!isPointBlockedOnGround(nx, ny, 4)) { g.x = nx; g.y = ny; }
      g.state = "walk";
      g.animTime += dt * 8;
      return;
    }
    const p = g.chasePath[g.chaseIdx];
    const dx = p.x - g.x, dy = p.y - g.y;
    const dist = Math.hypot(dx, dy);
    const step = speed * dt;
    if (dist > 0.4) g.angle = Math.atan2(dy, dx);
    if (dist <= step) {
      g.x = p.x; g.y = p.y;
      g.chaseIdx++;
    } else {
      const nx = g.x + (dx / dist) * step;
      const ny = g.y + (dy / dist) * step;
      if (!isPointBlockedOnGround(nx, ny, 4)) { g.x = nx; g.y = ny; }
      else if (!isPointBlockedOnGround(nx, g.y, 4)) { g.x = nx; }
      else if (!isPointBlockedOnGround(g.x, ny, 4)) { g.y = ny; }
    }
    g.state = "walk";
    g.animTime += dt * 8.2;
  }

  function orcCleave(targetId) {
    const primary = guards.find((g) => g.id === targetId);
    const hits = [];
    const inReach = (g) => Math.hypot(g.x - hero.x, g.y - hero.y) <= ORC_MELEE_RANGE + 26;
    if (primary && !primary.dead && !primary.dying && inReach(primary)) hits.push(primary);
    // wide arc: one more enemy in front of the orc, near the main target
    let second = null, best = Infinity;
    for (const g of guards) {
      if (g.dead || g.dying || g === primary) continue;
      const d = Math.hypot(g.x - hero.x, g.y - hero.y);
      if (d > ORC_MELEE_RANGE + 34) continue;
      let diff = Math.atan2(g.y - hero.y, g.x - hero.x) - hero.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) > 1.85) continue;
      if (primary && Math.hypot(g.x - primary.x, g.y - primary.y) > 120) continue;
      if (d < best) { best = d; second = g; }
    }
    if (second) hits.push(second);
    if (!hits.length && primary && !primary.dead && !primary.dying && Math.hypot(primary.x - hero.x, primary.y - hero.y) <= ORC_MELEE_RANGE + 40) hits.push(primary);
    let landed = false;
    for (const g of hits) {
      const before = combat.blocks;
      damageGuard(g, ORC_CLEAVE_DMG, true);
      if (combat.blocks === before) landed = true;
    }
    if (hits.length) {
      combat.shake = Math.max(combat.shake, landed ? 0.46 : 0.24);
      if (landed) combat.hitStop = 0.11;
      const fx = hits[0];
      spawnDust(fx.x, fx.y + 4, true);
      if (hits.length > 1) addFx("text", hero.x, hero.y - hero.heightWorld - 26, "Široký sek!", "#ffd36a");
    }
    combat.orcImpact = { t: 0, x: hero.x, y: hero.y, angle: hero.angle };
  }

  function snekDie() {
    if (combat.dead) return;
    combat.dead = true;
    combat.intent = null;
    combat.snekSwing = null;
    combat.snekDeathT = 0;
    hero.state = "idle";
    hero.path = [];
    hero.actionQueue = [];
    hero.activeAction = null;
    addFx("text", hero.x, hero.y - hero.heightWorld - 10, "Šnek ustupuje… do ulity!", "#f6e7b0");
    combat.snekDeathT = 0; // overlay až po pádu do ulity
  }

  function snekStagger(g, secs, knock) {
    if (g.isBoss) secs *= 0.3; // troll je těžký, omráčení ho jen krátce zpomalí
    g.staggerT = Math.max(g.staggerT || 0, secs);
    g.atkCd = Math.max(g.atkCd || 0, secs);
    if (knock > 0 && !g.isBoss) {
      const ka = Math.atan2(g.y - hero.y, g.x - hero.x);
      const kx = g.x + Math.cos(ka) * knock, ky = g.y + Math.sin(ka) * knock * 0.7;
      if (!isPointBlockedOnGround(kx, ky, 6)) { g.x = kx; g.y = ky; }
    }
  }

  function snekBash(sw) {
    const primary = guards.find((g) => g.id === sw.targetId);
    const pound = sw.pound;
    let landed = false;
    const hitOne = (g, dmg, stag, knock) => {
      const before = combat.blocks;
      damageGuard(g, dmg, true);
      if (combat.blocks === before) { landed = true; if (!g.dead && !g.dying) snekStagger(g, stag, knock); return true; }
      return false;
    };
    let ix = hero.x + Math.cos(hero.angle) * 46, iy = hero.y + Math.sin(hero.angle) * 30;
    if (primary && !primary.dead && !primary.dying && Math.hypot(primary.x - hero.x, primary.y - hero.y) <= SNEK_MELEE_RANGE + 40) {
      hitOne(primary, SNEK_MACE_DMG, pound ? 1.6 : 0.85, pound ? 34 : 26);
      ix = primary.x; iy = primary.y;
    }
    if (pound) {
      for (const g of guards) {
        if (g === primary || g.dead || g.dying) continue;
        if (Math.hypot(g.x - hero.x, g.y - hero.y) <= 112) hitOne(g, 1, 1.5, 18);
      }
      addFx("shock", ix, iy + 4, null, "#e8c27a");
      addFx("text", hero.x, hero.y - hero.heightWorld - 26, "Úder do země!", "#ffd36a");
    }
    combat.shake = Math.max(combat.shake, landed ? (pound ? 0.62 : 0.5) : 0.22);
    if (landed) combat.hitStop = pound ? 0.16 : 0.13;
    combat.snekPlumeT = 0.9;
    spawnDust(ix, iy + 4, true);
    spawnDust(ix + 6, iy + 2, true);
    combat.snekImpact = { t: 0, x: ix, y: iy, pound, tuk: false };
    if (landed && Math.random() < 0.45) {
      addFx("text", hero.x, hero.y - hero.heightWorld - 10, SNEK_LINES[combat.snekLineIdx % SNEK_LINES.length], "#ffe08a");
      combat.snekLineIdx++;
    }
  }

  function updateCombat(dt) {
    const bossBar = document.getElementById("bossBar");
    if (bossBar) {
      const boss = guards.find((x) => x.isBoss);
      if (boss && !boss.dead) {
        bossBar.classList.remove("hidden");
        const bn = document.getElementById("bossBarName");
        const bt = document.getElementById("bossBarHpText");
        const bf = document.getElementById("bossBarFill");
        if (bn) bn.textContent = (boss.name || "LESNÍ TROLL").toUpperCase();
        if (bt) bt.textContent = Math.max(0, boss.hp) + "/" + boss.maxHp;
        if (bf) bf.style.width = Math.round((Math.max(0, boss.hp) / boss.maxHp) * 100) + "%";
      } else {
        bossBar.classList.add("hidden");
      }
    }
    if (combat.throwCd > 0) combat.throwCd = Math.max(0, combat.throwCd - dt);
    if (combat.meleeCd > 0) combat.meleeCd = Math.max(0, combat.meleeCd - dt);
    if (combat.poseT > 0) {
      combat.poseT -= dt;
      if (combat.poseT <= 0) combat.pose = null;
    }
    if (combat.hurtT > 0) combat.hurtT -= dt;
    if (combat.orcBlockT > 0) combat.orcBlockT -= dt;
    if (combat.orcBlockCd > 0) combat.orcBlockCd -= dt;
    if (combat.snekShellT > 0) combat.snekShellT -= dt;
    if (combat.snekShellCd > 0) combat.snekShellCd -= dt;
    if (combat.snekPlumeT > 0) combat.snekPlumeT -= dt;
    if (combat.snekImpact) { combat.snekImpact.t += dt; if (combat.snekImpact.t > 0.6) combat.snekImpact = null; }
    if (combat.dead && currentHeroId === "snekryt") {
      combat.snekDeathT += dt;
      if (combat.snekDeathT > 1.9) {
        const ov = document.getElementById("fallenOverlay");
        if (ov && ov.classList.contains("hidden")) {
          const h2 = ov.querySelector("h2");
          if (h2) h2.textContent = currentHeroDef().name + " padl";
          ov.classList.remove("hidden");
        }
      }
    }
    if (combat.snekSwing) {
      const sw = combat.snekSwing;
      sw.t += dt;
      if (!sw.hit && sw.t >= sw.dur * SNEK_IMPACT_AT) {
        sw.hit = true;
        snekBash(sw);
      }
      if (sw.t >= sw.dur || combat.dead || currentHeroId !== "snekryt") combat.snekSwing = null;
    }
    if (combat.orcSwing) {
      const sw = combat.orcSwing;
      sw.t += dt;
      if (!sw.hit && sw.t >= sw.dur * ORC_IMPACT_AT) {
        sw.hit = true;
        orcCleave(sw.targetId);
      }
      if (sw.t >= sw.dur || combat.dead || currentHeroId !== "orc") combat.orcSwing = null;
    }
    if (combat.comboShow > 0) combat.comboShow -= dt;
    if (combat.shake > 0) combat.shake = Math.max(0, combat.shake - dt);
    combat.calmT += dt;
    if (!combat.dead && combat.calmT > 3.2 && combat.hp < combat.maxHp) {
      combat.hp = Math.min(combat.maxHp, combat.hp + dt * 0.45);
      updateGoblinHpBar();
    }

    // knives
    for (let i = combat.knives.length - 1; i >= 0; i--) {
      const k = combat.knives[i];
      const g = guards.find((x) => x.id === k.targetId);
      if (g && !g.dead) { k.tx = g.x; k.ty = g.y - 42; }
      const dx = k.tx - k.x, dy = k.ty - k.y;
      const dist = Math.hypot(dx, dy);
      const step = k.speed * dt;
      k.ang = Math.atan2(dy, dx);
      k.spin += dt * 18;
      if (dist <= step + 8) {
        if (g && !g.dead && !g.dying) damageGuard(g, 1, false);
        combat.knives.splice(i, 1);
      } else {
        k.x += (dx / dist) * step;
        k.y += (dy / dist) * step;
      }
    }

    for (let i = combat.fx.length - 1; i >= 0; i--) {
      combat.fx[i].age += dt;
      if (combat.fx[i].age >= combat.fx[i].maxAge) combat.fx.splice(i, 1);
    }

    // death anim + corpses
    for (const g of guards) {
      if (g.hurtFlash > 0) g.hurtFlash -= dt;
      if (g.alertT > 0) g.alertT -= dt;
      if (g.blockT > 0) g.blockT -= dt;
      if (g.poseT > 0) {
        g.poseT -= dt;
        if (g.poseT <= 0 && !g.dying && !g.dead) g.pose = null;
      }
      if (g.comboT > 0) {
        g.comboT -= dt;
        if (g.comboT <= 0) g.combo = 0;
      }
      if (g.dying) {
        g.deathT += dt;
        if (g.npcKind === "troll") {
          if (g.deathT >= 1.15) {
            g.dying = false; g.dead = true;
            combat.shake = Math.max(combat.shake, 0.28);
            spawnDust(g.x, g.y + 6, true);
          }
          continue;
        }
        const isSkret = g.npcKind === "skret";
        const maxIdx = isSkret ? 5 : 11;
        const dur = isSkret ? 1.25 : 1.7;
        if (g.deathT >= dur) {
          g.dying = false;
          g.dead = true;
          g.deathFrame = maxIdx;
        } else {
          g.deathFrame = Math.min(maxIdx, Math.floor((g.deathT / dur) * (maxIdx + 1)));
        }
      }
    }

    if (combat.dead) {
      updateCooldownUi();
    const bossBar = document.getElementById("bossBar");
    if (bossBar) {
      const boss = guards.find((x) => x.isBoss);
      if (boss && !boss.dead) {
        bossBar.classList.remove("hidden");
        const bn = document.getElementById("bossBarName");
        const bt = document.getElementById("bossBarHpText");
        const bf = document.getElementById("bossBarFill");
        if (bn) bn.textContent = (boss.name || "LESNÍ TROLL").toUpperCase();
        if (bt) bt.textContent = Math.max(0, boss.hp) + "/" + boss.maxHp;
        if (bf) bf.style.width = Math.round((Math.max(0, boss.hp) / boss.maxHp) * 100) + "%";
      } else {
        bossBar.classList.add("hidden");
      }
    }
      updateCombatHud();
      return;
    }

    const target = combatTarget();
    const elevated = hero.z > 18 || Boolean(hero.onZone);

    if (combat.intent && target) {
      const dist = Math.hypot(target.x - hero.x, target.y - hero.y);
      if (combat.intent === "throw") {
        if (dist <= THROW_RANGE && combat.throwCd <= 0 && hero.state !== "jump" && hero.state !== "climb") {
          releaseKnife(target);
          combat.intent = null;
        } else if (dist > THROW_RANGE) {
          combat.repathT -= dt;
          if (combat.repathT <= 0) {
            moveHeroToward(target.x, target.y, dt, true);
            combat.repathT = 0.4;
          }
        }
      } else if (combat.intent === "melee") {
        const orcFighter = currentHeroId === "orc";
        const snekFighter = currentHeroId === "snekryt";
        const reach = orcFighter ? ORC_MELEE_RANGE : snekFighter ? SNEK_MELEE_RANGE : MELEE_RANGE;
        if (dist <= reach && !elevated) {
          hero.path = [];
          hero.activeAction = null;
          hero.actionQueue = [];
          faceToward(hero, target.x, target.y);
          if (orcFighter) {
            if (combat.meleeCd <= 0 && !combat.orcSwing) {
              combat.meleeCd = ORC_MELEE_CD;
              combat.attackIndex++;
              combat.orcSwing = { t: 0, dur: ORC_SWING_DUR, hit: false, targetId: target.id };
            }
          } else if (snekFighter) {
            if (combat.meleeCd <= 0 && !combat.snekSwing) {
              combat.meleeCd = SNEK_MELEE_CD;
              combat.attackIndex++;
              combat.snekSwing = { t: 0, dur: SNEK_SWING_DUR, hit: false, targetId: target.id, pound: combat.forcePound == null ? Math.random() < SNEK_POUND_CHANCE : Boolean(combat.forcePound) };
            }
          } else if (combat.meleeCd <= 0 && combat.poseT <= 0.05) {
            combat.meleeCd = combat.meleeCdMax;
            const pose = MELEE_POSES[combat.attackIndex % MELEE_POSES.length];
            combat.attackIndex++;
            combat.pose = pose;
            combat.poseT = 0.38;
            damageGuard(target, 1, true);
          }
        } else if (!elevated) {
          combat.repathT -= dt;
          if (combat.repathT <= 0) {
            moveHeroToward(target.x, target.y, dt, true);
            combat.repathT = 0.35;
          }
        }
      }
    } else if (combat.intent && !target) {
      combat.intent = null;
    }

    // guards fight back
    const goblinSafe = elevated || combat.dead;
    for (const g of guards) {
      if (g.dead || g.dying || !g.combat) continue;
      combat.calmT = 0;
      const dist = Math.hypot(g.x - hero.x, g.y - hero.y);
      if (goblinSafe) {
        // wait below, face goblin
        faceToward(g, hero.x, hero.y);
        g.state = "idle";
        if (!g.pose || g.poseT <= 0) { g.pose = "guard_ready"; g.poseT = 0.4; }
        continue;
      }
      if (g.staggerT > 0) {
        g.staggerT -= dt;
        g.state = "idle";
        continue; // omráčený / odhozený palcátem
      }
      if (dist > GUARD_REACH) {
        guardStepToward(g, hero.x, hero.y, dt, Math.max(96, g.speed * 1.45));
        if (g.alertT > 0.8 && (!g.pose || g.pose === "guard_cry")) {
          g.pose = "guard_cry";
          g.poseT = 0.3;
        }
      } else {
        faceToward(g, hero.x, hero.y);
        g.state = "idle";
        g.atkCd = (g.atkCd || 0) - dt;
        if (g.blockT > 0) continue;
        if (g.atkCd <= 0) {
          if (g.isBoss) {
            g.bossAtkCount = (g.bossAtkCount || 0) + 1;
            const isSmash = (g.bossAtkCount % 2 === 0);
            g.pose = isSmash ? "troll_smash" : "troll_swing";
            g.poseT = isSmash ? 0.65 : 0.50;
            g.atkCd = isSmash ? 1.85 : 1.45;
            combat.shake = Math.max(combat.shake, isSmash ? 0.36 : 0.22);
            if (isSmash) {
              addFx("shock", g.x, g.y + 2, null, "#e8a958");
              spawnDust(g.x, g.y + 4, true);
              if (hero.z < 18) {
                hurtGoblin(3);
                const ka = Math.atan2(hero.y - g.y, hero.x - g.x);
                const kx = hero.x + Math.cos(ka) * 44, ky = hero.y + Math.sin(ka) * 30;
                if (!isPointBlockedOnGround(kx, ky, heroCollideR())) { hero.x = kx; hero.y = ky; }
              }
            } else {
              hurtGoblin(2);
            }
          } else {
            g.atkCd = 1.35 + Math.random() * 0.45;
            g.atkIndex = (g.atkIndex || 0) + 1;
            g.pose = GUARD_ATTACKS[g.atkIndex % GUARD_ATTACKS.length];
            g.poseT = 0.42;
            hurtGoblin(1);
          }
        } else if (!g.pose) {
          g.pose = "guard_ready";
          g.poseT = 0.2;
        }
      }
    }

    // disengage guards that are far and goblin not fighting
    if (!combat.intent && combat.calmT > 6) {
      for (const g of guards) {
        if (g.combat && Math.hypot(g.x - hero.x, g.y - hero.y) > 420) {
          g.combat = false;
          g.chase = false;
          g.pose = null;
        }
      }
    }

    updateKingPanic();
    updateCooldownUi();
    updateCombatHud();
  }

  function updateKingPanic() {
    if (!king || !zones.king) return;
    let fightNear = false;
    for (const g of guards) {
      if ((g.combat || g.dying) && Math.hypot(g.x - king.x, g.y - king.y) < 340) { fightNear = true; break; }
    }
    if (!fightNear && Math.hypot(hero.x - king.x, hero.y - king.y) < 260 && guards.some((g) => g.combat)) fightNear = true;
    if (!fightNear) { king.panic = false; return; }
    if (king.phase === "inside" || king.phase === "enter") return;
    if (!king.panic) {
      king.panic = true;
      kingSay("Stráže! …Stráže?!");
    }
    if (king.phase !== "to_gate" && king.phase !== "exit") {
      king.phase = "to_gate";
      kingSetWalkTarget(zones.king.gate[0], zones.king.gate[1]);
    }
  }

  function updateCombatHud() {
    const fighting = combat.intent === "melee" || guards.some((g) => g.combat && !g.dead);
    let label = null, cls = null;
    if (combat.dead || combat.hurtT > 0) { label = "Zraněn"; cls = "state-hurt"; }
    else if (combat.pose === "gob_throw" || combat.intent === "throw") { label = "Vrh"; cls = "state-throw"; }
    else if (combat.intent === "melee" || (fighting && combat.pose)) { label = "Boj"; cls = "state-fight"; }
    if (!label) { updateHeroStateHud(); return; }
    heroStateBadge.classList.remove("state-idle", "state-walk", "state-run", "state-jump", "state-climb", "state-fight", "state-throw", "state-hurt");
    heroStateBadge.classList.add(cls);
    heroStateText.textContent = label;
  }

  function drawCombatSprite(img, x, y, drawH, flip) {
    if (!img || !img.complete) return;
    const scale = drawH / img.height;
    const w = img.width * scale;
    const h = img.height * scale;
    ctx.save();
    ctx.translate(x, y);
    if (flip) ctx.scale(-1, 1);
    ctx.drawImage(img, -w / 2, -h, w, h);
    ctx.restore();
  }

  function facingLeft(angle) {
    const c = Math.cos(angle);
    return c < 0;
  }

  function drawCorpses() {
    for (const g of guards) {
      if (!g.dead && !g.dying) continue;
      if (g.npcKind === "troll") {
        const p = g.dead ? 1.0 : clamp((g.deathT || 0) / 1.15, 0, 1);
        const img = trollCombatImgs.kneel || trollCombatImgs.smash;
        if (img && img.complete) {
          const scale = (g.heightWorld * 0.92) / img.height;
          const w = img.width * scale, h = img.height * scale;
          const topple = p < 0.35 ? 0 : Math.pow((p - 0.35) / 0.65, 1.6);
          const rot = topple * (Math.PI * 0.48);
          ctx.save();
          ctx.fillStyle = "rgba(8,6,4,0.34)";
          ctx.beginPath();
          ctx.ellipse(g.x + topple * 28, g.y + 4, 48 + topple * 26, 18, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.translate(g.x, g.y + 4);
          if (facingLeft(g.angle)) ctx.scale(-1, 1);
          ctx.rotate(rot);
          ctx.drawImage(img, -w * 0.5, -h + 10, w, h);
          ctx.restore();
        }
        continue;
      }
      const isSkret = g.npcKind === "skret";
      const maxIdx = isSkret ? 5 : 11;
      const idx = g.dead ? maxIdx : (g.deathFrame || 0);
      const bank = isSkret ? skretCombatImgs : combatImgs;
      const img = bank["death_" + String(idx).padStart(2, "0")];
      const standH = g.heightWorld;
      const scaleBase = isSkret ? (standH / 216) : (combatImgs.death_00 ? standH / combatImgs.death_00.height : 1);
      ctx.save();
      ctx.fillStyle = "rgba(8,6,4,0.28)";
      ctx.beginPath();
      ctx.ellipse(g.x, g.y + 2, 28, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      if (img) {
        const h = img.height * scaleBase;
        drawCombatSprite(img, g.x, g.y + 4, h, facingLeft(g.angle));
      }
    }
  }

  // v11: elf guard spear attack from video, only when the guard faces toward the camera.
  const GUARD_VIDEO_ATTACK_POSES = new Set(["guard_thrust", "guard_lunge", "guard_overhead", "guard_side", "guard_spark", "guard_charge"]);
  function guardVideoAttack(g, pose) {
    if ((g.npcKind || "guard") !== "guard" || g.isBoss || g.dying || g.dead) return null;
    const bank = frameCycles.guard;
    if (!bank || !bank.attack) return null;
    const img = frameCycleImgs["guard:attack"];
    if (!img || !img.complete || !img.naturalWidth) return null;
    const dir = dirNameFromAngle(g.angle);
    if (!bank.attack.dirs.includes(dir)) return null;
    const n = bank.attack.frames;
    let fi;
    if (GUARD_VIDEO_ATTACK_POSES.has(pose)) {
      const prog = clamp(1 - (g.poseT || 0) / 0.42, 0, 1);
      fi = Math.min(n - 1, Math.floor(prog * n));
    } else if (pose === "guard_ready") {
      fi = n - 1; // hold the lowered-spear stance between strikes
    } else return null;
    return { img, def: bank.attack, fi, dir, pose };
  }
  function drawGuardVideoAttack(g, va) {
    const { img, def, fi } = va;
    const contentH = Math.max(1, def.anchorY - def.contentTop);
    const scale = g.heightWorld / contentH;
    lastGuardAttack = { frame: fi, dir: va.dir, pose: va.pose, id: g.id };
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.drawImage(img, fi * def.fw, 0, def.fw, def.fh, -def.anchorX * scale, -def.anchorY * scale, def.fw * scale, def.fh * scale);
    ctx.restore();
  }

  function drawGuardCombat(g) {
    const isSkret = g.npcKind === "skret";
    let pose = g.pose || (g.combat ? "guard_ready" : null);
    let img = null;
    if (pose) {
      if (g.npcKind === "troll") {
        if (pose === "troll_smash") img = trollCombatImgs.smash;
        else if (pose === "troll_swing") img = trollCombatImgs.swing;
        else if (pose === "guard_block") img = trollCombatImgs.kneel;
        else img = trollCombatImgs.charge || trollCombatImgs.swing;
      } else if (isSkret) {
        const sp = pose.replace(/^guard_/, "skret_").replace("skret_spark", "skret_thrust");
        img = skretCombatImgs[sp] || skretCombatImgs.skret_ready;
      } else {
        img = combatImgs[pose];
      }
    }
    ctx.save();
    ctx.fillStyle = "rgba(8, 6, 4, 0.42)";
    ctx.beginPath();
    ctx.ellipse(g.x, g.y + 2, 23, 10.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    if (combat.targetId === g.id) {
      ctx.save();
      ctx.strokeStyle = "rgba(220, 48, 48, 0.95)";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(g.x, g.y + 3, 26, 12, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    const vidAtk = img ? guardVideoAttack(g, pose) : null;
    if (vidAtk) drawGuardVideoAttack(g, vidAtk);
    else if (img) drawCombatSprite(img, g.x, g.y, g.heightWorld * (pose === "guard_cry" ? 1.02 : 1), facingLeft(g.angle));
    else drawArticulatedCharacter({
      kind: g.npcKind || "guard", x: g.x, y: g.y, z: 0, angle: g.angle, state: g.state,
      animTime: g.animTime, idleTime: 0, heightWorld: g.heightWorld, isHero: false,
    });
    if (g.hurtFlash > 0) {
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = "#ff4040";
      ctx.beginPath();
      ctx.ellipse(g.x, g.y - 40, 22, 36, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // hp bar if targeted or in combat
    if (combat.targetId === g.id || g.combat) {
      const w = 36, h = 5;
      const x = g.x - w / 2, y = g.y - g.heightWorld - 12;
      ctx.fillStyle = "rgba(10,8,6,0.75)";
      ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
      ctx.fillStyle = "#3a2018";
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = g.hp > 2 ? "#d6453d" : "#ff8a3d";
      ctx.fillRect(x, y, w * clamp(g.hp / g.maxHp, 0, 1), h);
    }
    if (g.alertT > 0) {
      ctx.save();
      ctx.font = "bold 22px Cinzel, serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffe08a";
      ctx.strokeStyle = "#3a2208";
      ctx.lineWidth = 3;
      const yy = g.y - g.heightWorld - 22 + Math.sin(g.alertT * 10) * 2;
      ctx.strokeText("!", g.x, yy);
      ctx.fillText("!", g.x, yy);
      ctx.restore();
    }
  }

  function drawOrcPose(name, opt) {
    const img = orcCombatImgs[name];
    const m = orcCombatMeta;
    if (!img || !img.complete || !m) return false;
    const o = opt || {};
    const scale = (hero.heightWorld / m.stanceH) * (o.scale || 1);
    ctx.save();
    ctx.translate(hero.x + (o.dx || 0), hero.y - hero.z + (o.dy || 0));
    if (o.flip) ctx.scale(-1, 1);
    ctx.rotate(o.rot || 0);
    ctx.scale(o.sx || 1, o.sy || 1);
    if (o.alpha != null) ctx.globalAlpha = o.alpha;
    ctx.drawImage(img, -m.anchorX * scale, -m.anchorY * scale, m[name].w * scale, m[name].h * scale);
    ctx.restore();
    return true;
  }

  function drawOrcShadow() {
    ctx.save();
    ctx.fillStyle = "rgba(8, 6, 4, 0.48)";
    ctx.beginPath();
    ctx.ellipse(hero.x, hero.y + 2, 21 * 1.22, 10 * 1.22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawOrcAxeTrail(p, flip) {
    // crescent trail following the blade from overhead down across the front
    if (p < 0.30 || p > 0.70) return;
    const t = clamp((p - 0.30) / 0.30, 0, 1);
    const fade = p < 0.56 ? 1 : 1 - (p - 0.56) / 0.14;
    const R = hero.heightWorld * 0.95;
    const a1 = -2.25 + t * 2.55;      // leading edge
    const a0 = a1 - (0.55 + t * 0.9); // trailing edge
    ctx.save();
    ctx.translate(hero.x, hero.y - hero.z - hero.heightWorld * 0.42);
    if (flip) ctx.scale(-1, 1);
    for (let k = 0; k < 3; k++) {
      ctx.globalAlpha = Math.max(0, fade) * (0.62 - k * 0.14);
      ctx.strokeStyle = k === 0 ? "#ffffff" : "#d5e2f0";
      ctx.lineWidth = 18 - k * 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(0, 0, R - k * 5, a0 + k * 0.12, a1);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawOrcCombat() {
    const flip = facingLeft(hero.angle);
    const side = flip ? -1 : 1;
    if (combat.dead) {
      drawOrcShadow();
      ctx.save();
      ctx.translate(hero.x, hero.y);
      ctx.rotate(1.3 * side);
      ctx.translate(-hero.x, -hero.y);
      drawOrcPose("crouch", { flip });
      ctx.restore();
      return true;
    }
    const sw = combat.orcSwing;
    if (sw) {
      const p = clamp(sw.t / sw.dur, 0, 1);
      drawOrcShadow();
      let name = "stance", rot = 0, sx = 1, sy = 1, dx = 0, dy = 0;
      if (p < 0.30) {
        // wind-up: rise, lean back, stretch
        const u = p / 0.30;
        const e = 1 - Math.pow(1 - u, 2);
        name = u < 0.35 ? "stance" : "overhead";
        rot = -0.16 * e;
        sy = 1 + 0.06 * e; sx = 1 - 0.04 * e;
        dx = -side * 5 * e; dy = -3 * e;
      } else if (p < 0.46) {
        // swing accelerates down
        const u = (p - 0.30) / 0.16;
        name = u < 0.45 ? "overhead" : "swing";
        rot = -0.16 + 0.40 * u * u;
        sy = 1.06 - 0.10 * u; sx = 0.96 + 0.08 * u;
        dx = -side * 5 + side * 12 * u;
      } else if (p < 0.74) {
        // impact + follow-through, squash on landing
        const u = (p - 0.46) / 0.28;
        name = u < 0.55 ? "swing" : "crouch";
        const q = Math.sin(Math.min(1, u * 1.6) * Math.PI);
        rot = 0.24 - 0.10 * u;
        sy = 1 - 0.09 * q; sx = 1 + 0.08 * q;
        dx = side * (7 - 4 * u); dy = 2 * q;
      } else {
        // recover
        const u = (p - 0.74) / 0.26;
        name = u < 0.5 ? "crouch" : "stance";
        rot = 0.14 * (1 - u);
        sy = 0.97 + 0.03 * u; sx = 1.02 - 0.02 * u;
      }
      // trail behind the body during the downswing
      drawOrcAxeTrail(p, flip);
      drawOrcPose(name, { flip, rot: rot * side, sx, sy, dx, dy });
      return true;
    }
    if (combat.orcBlockT > 0) {
      drawOrcShadow();
      const u = combat.orcBlockT / 0.5;
      drawOrcPose("roar", { flip, rot: -0.06 * side, sy: 1.02, sx: 0.99, dx: -side * 3 * u });
      return true;
    }
    if (combat.hurtT > 0.25) {
      drawOrcShadow();
      const u = (combat.hurtT - 0.25) / 0.45;
      const wob = Math.sin(u * Math.PI);
      drawOrcPose("stance", { flip, rot: -0.20 * side * wob, dx: -side * 7 * wob, sx: 1 + 0.05 * wob, sy: 1 - 0.05 * wob });
      ctx.save();
      ctx.globalAlpha = 0.28 * wob;
      ctx.fillStyle = "#ff4040";
      ctx.beginPath();
      ctx.ellipse(hero.x, hero.y - hero.heightWorld * 0.5, 30, 50, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return true;
    }
    return false;
  }

  // ===== v13 Šnekryt: boj palcátem (palcát vyříznutý z video snímku jako samostatná vrstva) =====
  function snekView() {
    const dir = dirNameFromAngle(hero.angle);
    const back = dir === "up" || dir === "up-left" || dir === "up-right";
    const mirror = dir === "down-right" || dir === "right" || dir === "up-right";
    return { key: back ? "back" : "front", mirror, back };
  }

  function snekMaceAngle(p, back, pound) {
    // úhel palcátu v lokálních (nezrcadlených) souřadnicích, stupně; 0 = klidová poloha z videa
    const D = Math.PI / 180;
    const wind = back ? -34 : 62;          // nápřah: palcát zvednutý dozadu nad rameno
    const strike = back ? 176 : -236;    // dopad: palcát dole vpředu
    const ease = (u) => u * u * (3 - 2 * u);
    if (p < 0.36) return wind * ease(p / 0.36) * D;                 // pomalý nápřah
    if (p < SNEK_IMPACT_AT) {
      const u = (p - 0.36) / (SNEK_IMPACT_AT - 0.36);
      return (wind + (strike - wind) * u * u) * D;                  // zrychlující švih
    }
    if (p < 0.76) {
      const u = (p - SNEK_IMPACT_AT) / (0.76 - SNEK_IMPACT_AT);
      const bounce = Math.sin(u * Math.PI) * (pound ? 9 : 6);       // odraz po dopadu
      return (strike + bounce) * D;
    }
    const u = ease((p - 0.76) / 0.24);
    return (strike + (0 - strike) * u) * D;                          // návrat
  }

  function drawSnekLayers(view, o) {
    const m = snekMeta[view.key];
    const body = snekImgs[view.key + "_body"];
    const mace = snekImgs[view.key + "_mace"];
    if (!body || !mace || !m) return false;
    const scale = hero.heightWorld / Math.max(1, m.anchorY - m.contentTop);
    const side = view.mirror ? -1 : 1;
    ctx.save();
    ctx.translate(hero.x + (o.dx || 0), hero.y - hero.z + (o.dy || 0));
    if (view.mirror) ctx.scale(-1, 1);
    // otáčení celého těla kolem chodidel
    ctx.rotate(o.rot || 0);
    ctx.scale(o.sx || 1, o.sy || 1);
    if (o.shear) ctx.transform(1, 0, o.shear, 1, 0, 0);
    const ox = -m.anchorX * scale, oy = -m.anchorY * scale;
    const dw = m.fw * scale, dh = m.fh * scale;
    const drawMace = () => {
      if (o.hideMace) return;
      const px = (m.pivot[0] - m.anchorX) * scale;
      const py = (m.pivot[1] - m.anchorY) * scale;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(o.maceAng || 0);
      ctx.translate(-px, -py);
      ctx.drawImage(mace, ox, oy, dw, dh);
      ctx.restore();
    };
    // zezadu je palcát za tělem, zepředu před tělem
    ctx.drawImage(body, ox, oy, dw, dh);
    drawMace();
    // dokmit chocholu: horní část (chochol) se posune proti pohybu
    if (o.plume) {
      ctx.save();
      const cut = oy + dh * 0.30;
      ctx.beginPath();
      ctx.rect(ox - dw, oy - dh * 0.6, dw * 3, cut - (oy - dh * 0.6));
      ctx.clip();
      ctx.transform(1, 0, o.plume, 1, 0, 0);
      ctx.drawImage(body, ox, oy, dw, dh);
      ctx.restore();
    }
    ctx.restore();
    return true;
  }

  function drawSnekShadow(sx) {
    ctx.save();
    ctx.fillStyle = "rgba(8, 6, 4, 0.48)";
    ctx.beginPath();
    ctx.ellipse(hero.x, hero.y + 2, 24 * (sx || 1), 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function snekMaceHeadWorld(view, ang, bodyRot) {
    const m = snekMeta[view.key];
    const scale = hero.heightWorld / Math.max(1, m.anchorY - m.contentTop);
    const side = view.mirror ? -1 : 1;
    let hx = (m.head[0] - m.pivot[0]) * scale, hy = (m.head[1] - m.pivot[1]) * scale;
    const c = Math.cos(ang), s = Math.sin(ang);
    let rx = hx * c - hy * s, ry = hx * s + hy * c;
    let px = (m.pivot[0] - m.anchorX) * scale + rx, py = (m.pivot[1] - m.anchorY) * scale + ry;
    const cb = Math.cos(bodyRot || 0), sb = Math.sin(bodyRot || 0);
    const bx = px * cb - py * sb, by = px * sb + py * cb;
    return { x: hero.x + side * bx, y: hero.y - hero.z + by };
  }

  function drawSnekTrail(view, p, back, pound, bodyRot) {
    if (p < 0.37 || p > 0.72) return;
    const fade = p < 0.58 ? 1 : 1 - (p - 0.58) / 0.14;
    ctx.save();
    ctx.lineCap = "round";
    const N = 9;
    const pts = [];
    for (let k = 0; k <= N; k++) {
      const pp = Math.max(0.36, p - k * 0.022);
      pts.push(snekMaceHeadWorld(view, snekMaceAngle(pp, back, pound), bodyRot));
    }
    for (let k = 0; k < N; k++) {
      const a = Math.max(0, fade) * (1 - k / N);
      ctx.globalAlpha = a * 0.75;
      ctx.strokeStyle = k < 3 ? "#fffbe8" : "#e9d7a6";
      ctx.lineWidth = (pound ? 16 : 12) * (1 - k / N) + 1.5;
      ctx.beginPath();
      ctx.moveTo(pts[k].x, pts[k].y);
      ctx.lineTo(pts[k + 1].x, pts[k + 1].y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSnekImpact() {
    const im = combat.snekImpact;
    if (!im) return;
    const t = clamp(im.t / 0.5, 0, 1);
    ctx.save();
    if (im.tuk) {
      // „tuk“ – kroužek od ulity
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = "#f6e7b0";
      ctx.lineWidth = 3 * (1 - t) + 1;
      ctx.beginPath();
      ctx.ellipse(im.x, im.y - hero.heightWorld * 0.45, 18 + t * 30, 12 + t * 20, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }
    // prach
    for (let i = 0; i < 7; i++) {
      const a = Math.PI + (i / 6) * Math.PI;
      const r = 8 + t * (im.pound ? 58 : 38);
      ctx.globalAlpha = (1 - t) * 0.55;
      ctx.fillStyle = "#cdb892";
      ctx.beginPath();
      ctx.ellipse(im.x + Math.cos(a) * r, im.y + 2 + Math.sin(a) * r * 0.35 - t * 10, 7 + t * 9, 4 + t * 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // jiskry
    ctx.strokeStyle = "#fff1b0";
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 8; i++) {
      const a = -Math.PI + (i / 7) * Math.PI + (i % 2) * 0.2;
      const r0 = 6 + t * 22, r1 = r0 + 8 + (1 - t) * 8;
      ctx.globalAlpha = 1 - t;
      ctx.beginPath();
      ctx.moveTo(im.x + Math.cos(a) * r0, im.y - 6 + Math.sin(a) * r0 * 0.8);
      ctx.lineTo(im.x + Math.cos(a) * r1, im.y - 6 + Math.sin(a) * r1 * 0.8);
      ctx.stroke();
    }
    if (im.pound) {
      ctx.globalAlpha = (1 - t) * 0.8;
      ctx.strokeStyle = "#f3d28a";
      ctx.lineWidth = 4 * (1 - t) + 1;
      ctx.beginPath();
      ctx.ellipse(im.x, im.y + 3, 20 + t * 100, 10 + t * 50, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSnekCombat() {
    if (!snekMeta) return false;
    const view = snekView();
    const side = view.mirror ? -1 : 1;
    const plumeWob = combat.snekPlumeT > 0 ? Math.sin((0.9 - combat.snekPlumeT) * 22) * 0.22 * (combat.snekPlumeT / 0.9) * side : 0;

    if (combat.dead) {
      // pád na bok do ulity a dokmit
      const t = combat.snekDeathT;
      const fall = clamp(t / 0.55, 0, 1);
      const e = fall * fall;
      const wob = t > 0.55 ? Math.sin((t - 0.55) * 11) * Math.exp(-(t - 0.55) * 2.2) * 0.22 : 0;
      drawSnekShadow(1 + e * 0.5);
      const backView = { key: "back", mirror: view.mirror, back: true };
      drawSnekLayers(backView, { rot: side * (1.42 * e + wob), dy: -6 * e, sx: 1 + 0.04 * e, sy: 1 - 0.06 * e, maceAng: 0.5 * e, plume: wob * 0.8 });
      return true;
    }

    const sw = combat.snekSwing;
    if (sw) {
      const p = clamp(sw.t / sw.dur, 0, 1);
      const pound = sw.pound;
      let rot = 0, sx = 1, sy = 1, dx = 0, dy = 0;
      if (p < 0.36) {
        const u = p / 0.36;
        const e = 1 - Math.pow(1 - u, 2);
        rot = -0.17 * e;                 // záklon
        sy = 1 + 0.05 * e; sx = 1 - 0.03 * e;
        dx = -side * 4 * e;
      } else if (p < SNEK_IMPACT_AT) {
        const u = (p - 0.36) / (SNEK_IMPACT_AT - 0.36);
        rot = -0.17 + 0.40 * u * u;      // předklon do úderu
        sy = 1.05 - 0.07 * u; sx = 0.97 + 0.05 * u;
        dx = -side * 4 + side * 11 * u * u;
      } else if (p < 0.78) {
        const u = (p - SNEK_IMPACT_AT) / (0.78 - SNEK_IMPACT_AT);
        const q = Math.sin(Math.min(1, u * 1.5) * Math.PI);
        rot = 0.23 - 0.08 * u;
        sy = 1 - (pound ? 0.16 : 0.11) * q; sx = 1 + (pound ? 0.13 : 0.09) * q;   // squash při dopadu
        dx = side * (7 - 4 * u); dy = 3 * q;
      } else {
        const u = (p - 0.78) / 0.22;
        rot = 0.15 * (1 - u);
        sy = 0.97 + 0.03 * u; sx = 1.02 - 0.02 * u;
      }
      const localRot = rot * side;
      const ang = snekMaceAngle(p, view.back, pound);
      drawSnekShadow(1);
      drawSnekTrail(view, p, view.back, pound, localRot);
      drawSnekLayers(view, { rot: localRot, sx, sy, dx, dy, maceAng: ang, plume: plumeWob });
      drawSnekImpact();
      return true;
    }

    if (combat.snekShellT > 0) {
      // Ulita: přikrčí se, tělo se schová za ulitu
      const u = combat.snekShellT / 0.85;
      const k = Math.sin(Math.min(1, (1 - u) * 4) * Math.PI * 0.5) * Math.min(1, u * 3);
      const tuk = Math.sin((1 - u) * 26) * 0.03 * u;
      drawSnekShadow(1 + 0.25 * k);
      const shellView = { key: "back", mirror: view.mirror, back: true };
      drawSnekLayers(shellView, { sx: 1 + 0.16 * k + tuk, sy: 1 - 0.34 * k, dy: 2 * k, rot: side * 0.05 * k, hideMace: k > 0.35, maceAng: 0 });
      drawSnekImpact();
      return true;
    }

    if (combat.hurtT > 0.25) {
      const u = (combat.hurtT - 0.25) / 0.45;
      const wob = Math.sin(u * Math.PI);
      drawSnekShadow(1);
      drawSnekLayers(view, { rot: -0.18 * side * wob, dx: -side * 7 * wob, sx: 1 + 0.05 * wob, sy: 1 - 0.06 * wob, plume: -side * 0.25 * wob + plumeWob });
      ctx.save();
      ctx.globalAlpha = 0.26 * wob;
      ctx.fillStyle = "#ff4040";
      ctx.beginPath();
      ctx.ellipse(hero.x, hero.y - hero.heightWorld * 0.5, 32, 48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return true;
    }
    drawSnekImpact();
    return false;
  }

  function drawHeroCombat() {
    if (currentHeroId === "orc" && drawOrcCombat()) return;
    if (currentHeroId === "snekryt" && drawSnekCombat()) return;
    if (combat.dead) {
      const img = combatImgs.gob_crouch;
      ctx.save();
      ctx.translate(hero.x, hero.y);
      ctx.rotate(1.25);
      if (img) {
        const h = hero.heightWorld * 0.9;
        const scale = h / img.height;
        ctx.drawImage(img, -img.width * scale / 2, -h, img.width * scale, h);
      }
      ctx.restore();
      return;
    }
    if (combat.pose && combatImgs[combat.pose]) {
      ctx.save();
      ctx.fillStyle = "rgba(8, 6, 4, 0.45)";
      ctx.beginPath();
      ctx.ellipse(hero.x, hero.y + 2, 21, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      drawCombatSprite(combatImgs[combat.pose], hero.x, hero.y - hero.z, hero.heightWorld * 1.05, facingLeft(hero.angle));
      return;
    }
    const hdef = currentHeroDef();
    if (hdef.lanternGlow) {
      ctx.save();
      const pulse = 0.24 + 0.06 * Math.sin(hero.animTime * 2.2);
      const grad = ctx.createRadialGradient(hero.x + 12, hero.y - 24, 2, hero.x + 12, hero.y - 24, 58);
      grad.addColorStop(0, "rgba(255, 205, 95, " + pulse.toFixed(3) + ")");
      grad.addColorStop(1, "rgba(255, 170, 50, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(hero.x + 12, hero.y - 24, 58, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    drawArticulatedCharacter({
      kind: currentHeroId, x: hero.x, y: hero.y, z: hero.z, angle: hero.angle, state: hero.state,
      animTime: hero.animTime, idleTime: hero.idleTime, heightWorld: hero.heightWorld, isHero: true,
      jumpProgress: hero.activeAction && hero.activeAction.type === "jump" ? hero.activeAction.t : 0.5,
    });
  }

  function drawCombatFx() {
    for (const k of combat.knives) {
      ctx.save();
      ctx.strokeStyle = "rgba(230, 230, 220, 0.45)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(k.x - Math.cos(k.ang) * 22, k.y - Math.sin(k.ang) * 22);
      ctx.lineTo(k.x, k.y);
      ctx.stroke();
      ctx.translate(k.x, k.y);
      ctx.rotate(k.ang + k.spin);
      ctx.fillStyle = "#d9dde3";
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(-6, -3.2);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-6, 3.2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#6b4a28";
      ctx.fillRect(-12, -1.6, 7, 3.2);
      ctx.restore();
    }
    for (const f of combat.fx) {
      const t = f.age / f.maxAge;
      ctx.save();
      ctx.globalAlpha = 1 - t;
      if (f.kind === "shock") {
        const r = 20 + t * 135;
        ctx.strokeStyle = f.color || "#e8a958";
        ctx.lineWidth = 5 * (1 - t);
        ctx.beginPath();
        ctx.ellipse(f.x, f.y, r, r * 0.52, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (f.kind === "spark") {
        ctx.strokeStyle = f.color || "#ffe08a";
        ctx.lineWidth = 2;
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + t;
          const r0 = 4 + t * 6, r1 = 12 + t * 16;
          ctx.beginPath();
          ctx.moveTo(f.x + Math.cos(a) * r0, f.y + Math.sin(a) * r0);
          ctx.lineTo(f.x + Math.cos(a) * r1, f.y + Math.sin(a) * r1);
          ctx.stroke();
        }
      } else {
        ctx.font = f.kind === "text" ? "bold 16px Cinzel, serif" : "bold 18px Cinzel, serif";
        ctx.textAlign = "center";
        ctx.lineWidth = 3;
        ctx.strokeStyle = "rgba(20,10,6,0.85)";
        ctx.fillStyle = f.color || "#fff";
        const yy = f.y - t * 26;
        ctx.strokeText(f.text, f.x, yy);
        ctx.fillText(f.text, f.x, yy);
      }
      ctx.restore();
    }
    if (combat.comboShow > 0 && combat.combo >= 2) {
      ctx.save();
      ctx.font = "bold 16px Cinzel, serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffd36a";
      ctx.strokeStyle = "#2a1608";
      ctx.lineWidth = 3;
      const txt = "Kombo ×" + combat.combo;
      ctx.strokeText(txt, hero.x, hero.y - hero.heightWorld - 18);
      ctx.fillText(txt, hero.x, hero.y - hero.heightWorld - 18);
      ctx.restore();
    }
  }

  function resetCombatWorld() {
    combat.hp = combat.maxHp;
    combat.dead = false;
    combat.intent = null;
    combat.targetId = null;
    combat.throwCd = 0;
    combat.meleeCd = 0;
    combat.pose = null;
    combat.knives.length = 0;
    combat.fx.length = 0;
    combat.combo = 0;
    combat.hurtT = 0;
    combat.orcSwing = null;
    combat.orcBlockT = 0;
    combat.snekSwing = null;
    combat.snekShellT = 0;
    combat.snekImpact = null;
    combat.snekDeathT = 0;
    combat.maxHp = currentHeroId === "snekryt" ? SNEK_MAX_HP : 10;
    combat.hp = combat.maxHp;
    combat.hitStop = 0;
    const ov = document.getElementById("fallenOverlay");
    if (ov) ov.classList.add("hidden");
    hero.x = meta.start.x;
    hero.y = meta.start.y;
    hero.z = 0;
    hero.onZone = null;
    hero.state = "idle";
    hero.path = [];
    hero.actionQueue = [];
    hero.activeAction = null;
    camera.follow = true;
    camera.x = hero.x;
    camera.y = hero.y;
    initGuards();
    initKing();
    updateGoblinHpBar();
    updateHeroStateHud();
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
      const heavy = currentHeroId === "snekryt" ? 0.62 : 1; // Šnekryt je pomalý a těžký
      const speed = (hero.state === "run" ? hero.runSpeed : hero.walkSpeed) * heavy;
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
        const nx = hero.x + hero.vx * dt;
        const ny = hero.y + hero.vy * dt;
        if (act.type === "path" && isPointBlockedOnGround(nx, ny, heroCollideR())) {
          // v15: a slide along an axis only counts if it actually moves (axis-aligned steps otherwise froze here)
          if (Math.abs(nx - hero.x) > 0.01 && !isPointBlockedOnGround(nx, hero.y, heroCollideR())) {
            hero.x = nx;
          } else if (Math.abs(ny - hero.y) > 0.01 && !isPointBlockedOnGround(hero.x, ny, heroCollideR())) {
            hero.y = ny;
          } else {
            hero.vx = 0; hero.vy = 0;
            hero.path = [];
            hero.activeAction = null;
            advanceHeroQueue();
            return;
          }
        } else {
          hero.x = nx;
          hero.y = ny;
        }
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
    dt *= timeScale;
    if (combat.hitStop > 0) {
      combat.hitStop = Math.max(0, combat.hitStop - dt);
      dt *= 0.06; // hit-stop: krátké zastavení při zásahu sekerou
    }
    if (dt > 0.001) fpsAvg = fpsAvg * 0.92 + (1 / (dt / timeScale)) * 0.08;

    updateHero(dt);
    updateTavern(dt);
    if (currentHeroDef().hasWolf) {
      const wantX = hero.x - Math.cos(hero.angle) * 44 + Math.sin(hero.angle) * 18;
      const wantY = hero.y - Math.sin(hero.angle) * 34 + 10;
      const dx = wantX - wolfCompanion.x, dy = wantY - wolfCompanion.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 360) {
        wolfCompanion.x = wantX; wolfCompanion.y = wantY;
      } else if (dist > 10) {
        const spd = Math.min(hero.runSpeed * 0.98, dist * 3.8 + 45);
        wolfCompanion.x += (dx / dist) * Math.min(dist, spd * dt);
        wolfCompanion.y += (dy / dist) * Math.min(dist, spd * dt);
        wolfCompanion.angle = Math.atan2(dy, dx);
        wolfCompanion.animTime += dt * (dist > 60 ? 12 : 8);
        wolfCompanion.moving = true;
      } else {
        wolfCompanion.moving = false;
        wolfCompanion.animTime += dt * 2.5;
      }
    }
    updateGuards(dt);
    updateCombat(dt);
    updateKing(dt);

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

    if (zones.king) {
      const p = zones.king.wander;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(p[0][0], p[0][1]);
      for (let i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]);
      ctx.closePath();
      ctx.fillStyle = "rgba(245, 197, 66, 0.18)";
      ctx.fill();
      ctx.strokeStyle = "rgba(245, 197, 66, 0.95)";
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.font = "bold 13px sans-serif";
      ctx.fillText("👑 Král – bloudění", p[0][0] + 8, p[0][1] + 18);
      const g = zones.king.gate;
      ctx.fillStyle = "#f5c542";
      ctx.beginPath();
      ctx.arc(g[0], g[1], 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // --- Main Render Loop ---
  function render() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    ctx.fillStyle = "#0e120f";
    ctx.fillRect(0, 0, vw, vh);
    if (!meta) return;

    ctx.save();
    if (combat.shake > 0) {
      const sh = combat.shake * 10;
      ctx.translate((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh);
    }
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

    drawTavernDoorMarker();
    drawKrcmaExitMarker();

    // 7. Y-SORTED CHARACTERS (Goblin + 10 Elf Guards + corpses underneath)
    drawCorpses();
    const drawList = [];
    drawList.push({
      sortY: hero.y + (hero.z > 0 ? 12 : 0),
      draw: () => drawHeroCombat(),
    });
    if (currentHeroDef().hasWolf && wolfImg && wolfImg.complete) {
      drawList.push({
        sortY: wolfCompanion.y,
        draw: () => {
          const w = wolfCompanion;
          const phase = Math.sin(w.animTime);
          const bob = w.moving ? Math.abs(phase) * 7.0 : Math.sin(w.animTime) * 1.1;
          const tilt = w.moving ? Math.cos(w.animTime) * 0.11 : Math.sin(w.animTime * 0.6) * 0.015;
          const wSqX = w.moving ? (1 + Math.abs(phase) * 0.08 - 0.03) : (1 - Math.sin(w.animTime) * 0.012);
          const wSqY = w.moving ? (1 - Math.abs(phase) * 0.06 + 0.03) : (1 + Math.sin(w.animTime) * 0.018);
          const drawH = 60;
          const drawW = drawH * (wolfImg.naturalWidth / Math.max(1, wolfImg.naturalHeight));
          ctx.save();
          ctx.fillStyle = "rgba(8,6,4,0.38)";
          ctx.beginPath();
          ctx.ellipse(w.x, w.y + 2, 22, 8.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.translate(w.x, w.y - bob);
          ctx.scale((Math.cos(w.angle) < 0 ? -1 : 1) * wSqX, wSqY);
          ctx.rotate(tilt);
          ctx.drawImage(wolfImg, -drawW * 0.5, -drawH + 4, drawW, drawH);
          ctx.restore();
        },
      });
    }

    if (king && king.alpha > 0.01) {
      drawList.push({
        sortY: king.y,
        draw: () => drawKing(),
      });
    }

    for (const g of guards) {
      // Frustum cull offscreen guards for high FPS
      if (Math.abs(g.x - camera.x) > halfW + 140 || Math.abs(g.y - camera.y) > halfH + 160) continue;
      if (g.dead || g.dying) continue;
      drawList.push({
        sortY: g.y,
        draw: () => drawGuardCombat(g),
      });
    }
    drawMissionNpcs(drawList);
    if (isInsideTavern()) {
      if (tavern.keeperId) {
        drawList.push({ sortY: tavern.keeper.y, draw: () => drawKeeper() });
      }
      for (const oc of KRCMA_OCCLUDERS) {
        drawList.push({ sortY: oc.sortY, draw: () => drawOccluder(oc) });
      }
    }
    drawList.sort((a, b) => a.sortY - b.sortY);
    for (const item of drawList) item.draw();
    drawGateOcclusion();
    drawKingLabels();
    drawCombatFx();
    drawKrcmaLights();
    drawKeeperBubble();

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

    // King as a gold dot (hidden while inside the castle)
    if (king && king.phase !== "inside") {
      miniCtx.fillStyle = "#f5c542";
      miniCtx.beginPath();
      miniCtx.arc(king.x * sx, king.y * sy, 3.4, 0, Math.PI * 2);
      miniCtx.fill();
      miniCtx.strokeStyle = "#5a3b08";
      miniCtx.lineWidth = 1;
      miniCtx.stroke();
    }

    // Elf Guards as crisp small red dots on minimap
    for (const g of guards) {
      miniCtx.fillStyle = (g.dead || g.dying) ? "#8a8a8a" : "#ef4444";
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
    mouseWorld.x = w.x; mouseWorld.y = w.y; mouseWorld.inside = true;
    hoverKing = Boolean(king && king.alpha > 0.2 && Math.hypot(w.x - king.x, (w.y - king.y) + king.heightWorld * 0.45) < 46);
    const hit = findZoneAt(w.x, w.y);
    const hoverNpc = livingGuardAt(w.x, w.y);
    if (hoverNpc) {
      hoverHint.textContent = "⚔ " + hoverNpc.name;
      hoverHint.classList.remove("hidden", "hint-climb");
      hoverHint.style.left = e.clientX + "px";
      hoverHint.style.top = e.clientY + "px";
    } else if (hit && hit.kind === "jumpable") {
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
      if (tavernClickHandled(world.x, world.y, mode)) {
        if (isDouble) lastClick.time = 0;
        else lastClick = { time: now, x: e.clientX, y: e.clientY };
        return;
      }
      const picked = livingGuardAt(world.x, world.y);
      if (picked && !isDouble) {
        selectGuard(picked);
      } else {
        if (!picked) selectGuard(null);
        cancelCombatIntent();
        commandHeroMove(world.x, world.y, mode);
      }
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

  const btnThrow = document.getElementById("btnThrow");
  const btnMelee = document.getElementById("btnMelee");
  const btnRespawn = document.getElementById("btnRespawn");
  if (btnThrow) btnThrow.addEventListener("click", (e) => { e.stopPropagation(); if (!isInsideTavern()) startThrow(); });
  if (btnMelee) btnMelee.addEventListener("click", (e) => { e.stopPropagation(); if (!isInsideTavern()) startMelee(); });
  if (btnRespawn) btnRespawn.addEventListener("click", () => resetCombatWorld());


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


  // ===== v7 NPC catalog, mission spawn, Galerie NPC =====
  const NPC_CATALOG = [
    { id: "goblin_thief", name: "Goblin zloděj", desc: "Malý zloděj s dýkou a pytlem lupu. Plíží se, běží s kořistí na zádech.", height: 62, speed: 78, runSpeed: 132, gait: "biped", quad: false, scaleNote: "small" },
    { id: "old_warrior", name: "Starý válečník", desc: "Šedovousý veterán v rezavé plátové zbroji s mečem. Těžký, rozvážný krok.", height: 86, speed: 62, runSpeed: 104, gait: "biped", quad: false },
    { id: "raven_elf", name: "Havraní elf", desc: "Temný elf se dvěma havrany na ramenou, zářícím runovým mečem a dlouhým pláštěm.", height: 104, speed: 70, runSpeed: 118, gait: "biped", quad: false, cape: true, ravens: true },
    { id: "war_boar", name: "Válečný kanec", desc: "Velký černý válečný kanec s rudýma očima, kly a sedlem. Chůze po čtyřech, v běhu útočný cval.", height: 92, speed: 74, runSpeed: 150, gait: "quad", quad: true },
    { id: "cerberus", name: "Trojhlavý vlk", desc: "Obří trojhlavý černý vlk se zeleně zářícíma očima. Klus a výpadový běh, hlavy se pohupují.", height: 118, speed: 80, runSpeed: 156, gait: "quad", quad: true, heads: true },
  ];
  const npcRig = {};
  const npcParts = {};
  const missionNpcs = [];
  let missionNpcSeq = 1;

  function npcDef(kind) { return NPC_CATALOG.find((n) => n.id === kind) || null; }

  function chooseNpcPose(angle) {
    const deg = ((angle * 180) / Math.PI + 360) % 360;
    if (deg >= 225 && deg <= 315) return { pose: "stand_back", flipX: false };
    if (deg >= 65 && deg <= 115) return { pose: "stand_front", flipX: false };
    if (deg > 25 && deg < 65) return { pose: "stand_fr", flipX: false };
    if (deg > 115 && deg < 155) return { pose: "stand_fr", flipX: true };
    if (deg <= 25 || deg > 315) return { pose: "stand_right", flipX: false };
    return { pose: "stand_right", flipX: true };
  }

  async function loadNpcAssets() {
    const rig = await fetch("assets/npc_rig.json").then((r) => r.json());
    for (const def of NPC_CATALOG) {
      npcRig[def.id] = rig[def.id];
      npcParts[def.id] = {};
      const poses = Object.keys(rig[def.id] || {});
      await Promise.all(poses.map(async (pose) => {
        const pm = rig[def.id][pose];
        const bag = {};
        if (pm.quad) {
          bag.body = await loadImage("assets/npc_parts/" + def.id + "_" + pose + "_body.webp");
          bag.legs = [];
          for (let i = 0; i < pm.legs; i++) {
            bag.legs.push(await loadImage("assets/npc_parts/" + def.id + "_" + pose + "_leg" + i + ".webp"));
          }
        } else {
          for (const part of ["torso", "legL", "legR"]) {
            bag[part] = await loadImage("assets/npc_parts/" + def.id + "_" + pose + "_" + part + ".webp");
          }
        }
        npcParts[def.id][pose] = bag;
      }));
    }
  }

  function drawNpcCharacter(ctx2, opts) {
    const { kind, x, y, angle, state, animTime, heightWorld, shadow } = opts;
    const def = npcDef(kind);
    const { pose, flipX } = chooseNpcPose(angle);
    const parts = npcParts[kind] && npcParts[kind][pose];
    const pm = npcRig[kind] && npcRig[kind][pose];
    if (!def || !parts || !pm) return { pose, flipX, drawn: false };
    const scale = heightWorld / pm.h;
    const drawW = pm.w * scale;
    const drawH = heightWorld;
    const moving = state === "walk" || state === "run";
    const isRun = state === "run";
    const t = animTime;

    if (shadow !== false) {
      ctx2.save();
      ctx2.fillStyle = "rgba(8,6,4,0.40)";
      ctx2.beginPath();
      const sw = def.quad ? drawW * 0.38 : 22;
      ctx2.ellipse(x, y + 2, sw, def.quad ? 12 : 9, 0, 0, Math.PI * 2);
      ctx2.fill();
      ctx2.restore();
    }

    ctx2.save();
    if (pm.quad) {
      const s = Math.sin(t);
      const c = Math.cos(t);
      const bob = moving ? -Math.abs(Math.sin(t * (isRun ? 1 : 1))) * (isRun ? 7 : 3.6) : Math.sin(t * 0.7) * 1.2;
      const squashY = moving ? 1 + (Math.abs(c) - 0.45) * (isRun ? 0.05 : 0.03) : 1 + Math.sin(t * 0.8) * 0.016;
      const squashX = moving ? 1 - (Math.abs(c) - 0.45) * (isRun ? 0.035 : 0.02) : 1 - Math.sin(t * 0.8) * 0.01;
      const bodyRot = moving ? Math.sin(t - 0.6) * (isRun ? 0.05 : 0.028) + (isRun ? 0.04 : 0) : Math.sin(t * 0.45) * 0.012;
      ctx2.translate(x, y + bob);
      ctx2.scale((flipX ? -1 : 1) * squashX, squashY);
      const ox = -drawW * 0.5;
      const oy = -drawH + 4;
      const belly = pm.bellyY * scale;

      function drawQuadLeg(img, pivotX, phase, idx) {
        if (!img) return;
        const px = ox + pivotX * scale;
        const py = oy + belly;
        let ang = 0, lift = 0, dx = 0, sy = 1;
        if (moving) {
          const ph = t + phase;
          const ss = Math.sin(ph);
          const cc = Math.cos(ph);
          if (pm.isSide) {
            ang = -ss * (isRun ? 0.55 : 0.38);
            lift = Math.max(0, cc) * (isRun ? 12 : 6.5);
            dx = ss * (isRun ? 9 : 5);
            sy = 1 - Math.max(0, cc) * (isRun ? 0.16 : 0.1);
          } else {
            lift = Math.max(0, ss) * (isRun ? 9 : 5);
            dx = ss * (isRun ? 3.2 : 1.8);
            sy = 1 - Math.max(0, ss) * 0.08;
            ang = ss * 0.08;
          }
        }
        ctx2.save();
        ctx2.translate(px + dx * scale, py - lift * scale);
        ctx2.rotate(ang);
        ctx2.scale(1, sy);
        ctx2.drawImage(img, -pivotX * scale, -belly, drawW, drawH);
        ctx2.restore();
      }

      const n = pm.legs;
      const phases = [];
      if (pm.isSide && n === 4) phases.push(0, Math.PI, Math.PI, 0); // diagonal pairs
      else if (n === 3) phases.push(0, Math.PI, Math.PI * 0.5);
      else phases.push(0, Math.PI);
      for (let i = 0; i < n; i++) drawQuadLeg(parts.legs[i], pm.pivots[i], phases[i] || 0, i);

      ctx2.save();
      const cx = 0;
      const cy = oy + belly;
      ctx2.translate(cx, cy);
      ctx2.rotate(bodyRot);
      // heads bob slightly out of sync via a small extra vertical shift already in bob; add shear-like offset
      const headBob = def.heads ? Math.sin(t * (moving ? 1.7 : 0.9) + 0.8) * (moving ? 1.6 : 0.8) : 0;
      ctx2.drawImage(parts.body, ox - cx, oy - cy + headBob * 0.15, drawW, drawH);
      ctx2.restore();
    } else {
      let bobY = 0, angL = 0, angR = 0, liftL = 0, liftR = 0, dxL = 0, dxR = 0, syL = 1, syR = 1;
      let torsoLean = 0, squashX = 1, squashY = 1;
      if (moving) {
        const s = Math.sin(t);
        const c = Math.cos(t);
        const lag = Math.sin(t - 0.55);
        const stepPulse = Math.abs(c);
        bobY = -stepPulse * (isRun ? 5.6 : 3.2);
        const sqAmp = isRun ? 0.05 : 0.028;
        squashY = 1 + (stepPulse - 0.45) * sqAmp;
        squashX = 1 - (stepPulse - 0.45) * sqAmp * 0.72;
        if (pm.isSide) {
          const amp = isRun ? 0.6 : 0.46;
          angL = -s * amp; angR = s * amp;
          liftL = Math.max(0, c) * (isRun ? 10 : 6);
          liftR = Math.max(0, -c) * (isRun ? 10 : 6);
          dxL = s * (isRun ? 7.2 : 4);
          dxR = -s * (isRun ? 7.2 : 4);
          syL = 1 - Math.max(0, c) * (isRun ? 0.16 : 0.11);
          syR = 1 - Math.max(0, -c) * (isRun ? 0.16 : 0.11);
          torsoLean = (isRun ? 0.15 : 0.05) + lag * (isRun ? 0.04 : 0.024);
        } else {
          const amp = isRun ? 0.42 : 0.3;
          angL = s * amp; angR = -s * amp;
          liftL = Math.max(0, s) * (isRun ? 11 : 7);
          liftR = Math.max(0, -s) * (isRun ? 11 : 7);
          syL = 1 - Math.max(0, s) * (isRun ? 0.16 : 0.11);
          syR = 1 - Math.max(0, -s) * (isRun ? 0.16 : 0.11);
          torsoLean = -s * (isRun ? 0.046 : 0.03);
        }
        if (def.cape) torsoLean += lag * 0.05;
        if (def.ravens) torsoLean += Math.sin(t * 1.3 + 0.4) * 0.012;
      } else {
        const b = Math.sin(t);
        squashY = 1 + b * 0.018;
        squashX = 1 - b * 0.01;
        torsoLean = Math.sin(t * 0.5) * 0.016;
        if (def.ravens) torsoLean += Math.sin(t * 1.6) * 0.01;
        if (def.cape) torsoLean += Math.sin(t * 0.7 - 0.4) * 0.012;
      }
      ctx2.translate(x, y + bobY);
      ctx2.scale((flipX ? -1 : 1) * squashX, squashY);
      const ox = -drawW * 0.5;
      const oy = -drawH + 4;
      const hipY = pm.hipY * scale;
      function drawLeg(legImg, hipX, ang, dx, lift, sy) {
        const px = ox + hipX * scale;
        const py = oy + hipY;
        ctx2.save();
        ctx2.translate(px + dx * scale, py - lift * scale);
        ctx2.rotate(ang);
        ctx2.scale(1, sy);
        ctx2.drawImage(legImg, -hipX * scale, -hipY, drawW, drawH);
        ctx2.restore();
      }
      drawLeg(parts.legL, pm.hipXL, angL, dxL, liftL, syL);
      drawLeg(parts.legR, pm.hipXR, angR, dxR, liftR, syR);
      ctx2.save();
      if (torsoLean !== 0) {
        const tpy = oy + hipY;
        ctx2.translate(0, tpy);
        ctx2.rotate(torsoLean);
        ctx2.drawImage(parts.torso, ox, oy - tpy, drawW, drawH);
      } else {
        ctx2.drawImage(parts.torso, ox, oy, drawW, drawH);
      }
      ctx2.restore();
      if (kind === "raven_elf") {
        const pulse = 0.18 + 0.12 * Math.sin(t * 2.2);
        ctx2.save();
        ctx2.globalCompositeOperation = "lighter";
        ctx2.fillStyle = "rgba(80, 255, 140," + pulse.toFixed(3) + ")";
        ctx2.beginPath();
        ctx2.ellipse(ox + drawW * 0.22, oy + drawH * 0.78, drawW * 0.16, drawH * 0.05, -0.7, 0, Math.PI * 2);
        ctx2.fill();
        ctx2.restore();
      }
    }
    ctx2.restore();
    return { pose, flipX, drawn: true };
  }

  function spawnNpc(kind, x, y, opts) {
    opts = opts || {};
    const def = npcDef(kind);
    if (!def) return null;
    const npc = {
      id: "npc_" + (missionNpcSeq++),
      kind,
      name: opts.name || def.name,
      x: Number(x) || 0,
      y: Number(y) || 0,
      angle: opts.angle == null ? Math.PI / 2 : Number(opts.angle),
      state: opts.state || "idle",
      animTime: Math.random() * 4,
      heightWorld: (opts.height || def.height) * (opts.scale || 1),
      speed: opts.speed || def.speed,
      runSpeed: opts.runSpeed || def.runSpeed,
      target: null,
      wander: !!opts.wander,
      hp: opts.hp == null ? 10 : opts.hp,
      maxHp: opts.hp == null ? 10 : opts.hp,
      combatReady: false,
      mapId: currentMapId,
    };
    if (opts.tx != null && opts.ty != null) {
      npc.target = { x: opts.tx, y: opts.ty };
      npc.state = opts.run ? "run" : "walk";
    }
    missionNpcs.push(npc);
    return npc.id;
  }

  function clearMissionNpcs() { missionNpcs.length = 0; }

  function updateMissionNpcs(dt) {
    for (const n of missionNpcs) {
      const def = npcDef(n.kind);
      n.animTime += dt * (n.state === "run" ? 11 : n.state === "walk" ? 7.2 : 2.2);
      if (n.target) {
        const dx = n.target.x - n.x, dy = n.target.y - n.y;
        const dist = Math.hypot(dx, dy);
        const spd = (n.state === "run" ? n.runSpeed : n.speed);
        if (dist < 4) {
          n.target = null;
          n.state = "idle";
        } else {
          n.angle = Math.atan2(dy, dx);
          const step = Math.min(dist, spd * dt);
          n.x += Math.cos(n.angle) * step;
          n.y += Math.sin(n.angle) * step;
        }
      }
    }
  }

  function drawMissionNpcs(drawList) {
    for (const n of missionNpcs) {
      if (n.mapId && n.mapId !== currentMapId) continue;
      drawList.push({
        sortY: n.y,
        draw: () => drawNpcCharacter(ctx, {
          kind: n.kind, x: n.x, y: n.y, angle: n.angle, state: n.state,
          animTime: n.animTime, heightWorld: n.heightWorld,
        }),
      });
    }
  }

  // --- Galerie NPC ---
  const gallery = {
    open: false,
    idx: 0,
    dir: 2, // 0 E ... clockwise? we'll map
    state: "walk",
    anim: 0,
    last: 0,
  };
  const DIR_ANGLES = [
    0, Math.PI / 4, Math.PI / 2, 3 * Math.PI / 4, Math.PI, -3 * Math.PI / 4, -Math.PI / 2, -Math.PI / 4,
  ];
  const DIR_NAMES = ["Východ", "Jihovýchod", "Jih", "Jihozápad", "Západ", "Severozápad", "Sever", "Severovýchod"];

  function galleryAngle() { return DIR_ANGLES[gallery.dir]; }

  function openNpcGallery() {
    const ov = document.getElementById("npcGalleryOverlay");
    if (!ov) return;
    ov.classList.remove("hidden");
    gallery.open = true;
    gallery.last = performance.now();
    syncGalleryUi();
    if (mapPickerOverlay) mapPickerOverlay.classList.add("hidden");
  }
  function closeNpcGallery() {
    const ov = document.getElementById("npcGalleryOverlay");
    if (ov) ov.classList.add("hidden");
    gallery.open = false;
  }
  function syncGalleryUi() {
    const def = NPC_CATALOG[gallery.idx];
    const nameEl = document.getElementById("npcGalleryName");
    const descEl = document.getElementById("npcGalleryDesc");
    const dirEl = document.getElementById("npcGalleryDir");
    if (nameEl) nameEl.textContent = def.name;
    if (descEl) descEl.textContent = def.desc;
    if (dirEl) dirEl.textContent = DIR_NAMES[gallery.dir];
    document.querySelectorAll("[data-npc-state]").forEach((b) => b.classList.toggle("active", b.dataset.npcState === gallery.state));
    document.querySelectorAll("[data-npc-idx]").forEach((b) => b.classList.toggle("active", Number(b.dataset.npcIdx) === gallery.idx));
  }

  function drawGalleryFrame(ts) {
    if (!gallery.open) return;
    const canvas = document.getElementById("npcGalleryCanvas");
    if (!canvas) return;
    const dt = Math.min(0.05, (ts - (gallery.last || ts)) / 1000);
    gallery.last = ts;
    const rate = gallery.state === "run" ? 11 : gallery.state === "walk" ? 7.2 : 2.2;
    gallery.anim += dt * rate;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = canvas.clientWidth || 640;
    const cssH = canvas.clientHeight || 420;
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }
    const g = canvas.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const grd = g.createLinearGradient(0, 0, 0, cssH);
    grd.addColorStop(0, "#2a241c");
    grd.addColorStop(1, "#14110e");
    g.fillStyle = grd;
    g.fillRect(0, 0, cssW, cssH);
    g.fillStyle = "rgba(214,173,96,0.08)";
    g.beginPath();
    g.ellipse(cssW * 0.5, cssH * 0.78, cssW * 0.32, cssH * 0.08, 0, 0, Math.PI * 2);
    g.fill();
    const def = NPC_CATALOG[gallery.idx];
    const h = Math.min(cssH * 0.72, def.quad ? 250 : 280);
    // walk in place: slight horizontal sway so motion reads, but stay centered
    drawNpcCharacter(g, {
      kind: def.id,
      x: cssW * 0.5,
      y: cssH * 0.82,
      angle: galleryAngle(),
      state: gallery.state,
      animTime: gallery.anim,
      heightWorld: h,
    });
  }

  function bindNpcGallery() {
    const list = document.getElementById("npcGalleryList");
    if (list) {
      list.innerHTML = NPC_CATALOG.map((n, i) => '<button type="button" class="npc-gal-item" data-npc-idx="' + i + '">' + n.name + "</button>").join("");
      list.addEventListener("click", (e) => {
        const b = e.target.closest("[data-npc-idx]");
        if (!b) return;
        gallery.idx = Number(b.dataset.npcIdx);
        syncGalleryUi();
      });
    }
    const openers = ["btnNpcGallery", "btnNpcGalleryFromMaps"];
    for (const id of openers) {
      const el = document.getElementById(id);
      if (el) el.addEventListener("click", (e) => { e.preventDefault(); openNpcGallery(); });
    }
    const closeBtn = document.getElementById("btnCloseNpcGallery");
    if (closeBtn) closeBtn.addEventListener("click", closeNpcGallery);
    const ov = document.getElementById("npcGalleryOverlay");
    if (ov) ov.addEventListener("click", (e) => { if (e.target === ov) closeNpcGallery(); });
    document.querySelectorAll("[data-npc-state]").forEach((b) => {
      b.addEventListener("click", () => { gallery.state = b.dataset.npcState; syncGalleryUi(); });
    });
    const prev = document.getElementById("btnNpcDirPrev");
    const next = document.getElementById("btnNpcDirNext");
    if (prev) prev.addEventListener("click", () => { gallery.dir = (gallery.dir + 7) % 8; syncGalleryUi(); });
    if (next) next.addEventListener("click", () => { gallery.dir = (gallery.dir + 1) % 8; syncGalleryUi(); });
    const stage = document.getElementById("npcGalleryCanvas");
    if (stage) {
      let drag = null;
      stage.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, dir: gallery.dir }; stage.setPointerCapture(e.pointerId); });
      stage.addEventListener("pointermove", (e) => {
        if (!drag) return;
        const dx = e.clientX - drag.x;
        const steps = Math.round(dx / 46);
        gallery.dir = ((drag.dir + steps) % 8 + 8) % 8;
        syncGalleryUi();
      });
      const end = () => { drag = null; };
      stage.addEventListener("pointerup", end);
      stage.addEventListener("pointercancel", end);
    }
    window.addEventListener("keydown", (e) => {
      if (!gallery.open) return;
      if (e.key === "Escape") closeNpcGallery();
      if (e.key === "ArrowLeft") { gallery.dir = (gallery.dir + 7) % 8; syncGalleryUi(); }
      if (e.key === "ArrowRight") { gallery.dir = (gallery.dir + 1) % 8; syncGalleryUi(); }
    });
    function galLoop(ts) {
      drawGalleryFrame(ts);
      requestAnimationFrame(galLoop);
    }
    requestAnimationFrame(galLoop);
  }


  // ===== v14: Krčma U Medvěda – vstup z Telgarionu do interiéru =====
  const TAVERN_DOOR = { x: 3786, y: 1200, r: 52, click: { x0: 3712, y0: 1078, x1: 3852, y1: 1226 }, approach: { x: 3786, y: 1200 } };
  const TAVERN_SPAWN = { x: 2330, y: 1410 };
  const TAVERN_EXIT = { x: 2450, y: 1670, r: 62, click: { x0: 2250, y0: 1530, x1: 2620, y1: 1790 }, inside: { x: 2330, y: 1410 } };
  const TAVERN_RETURN = { x: 3786, y: 1200 };
  // Occluders: silhouette polygons (world px) + sortY = front ground contact
  const KRCMA_OCCLUDERS = [
    { id: "bar", sortY: 905, poly: [[1560, 640],[1660, 600],[2230, 640],[2260, 700],[2250, 880],[2160, 905],[1660, 890],[1570, 850]] },
    { id: "stairs", sortY: 960, poly: [[1000, 420],[1430, 420],[1440, 900],[1360, 960],[1060, 930],[1000, 860]] },
    { id: "tBack", sortY: 1135, poly: [[1120, 880],[1180, 830],[1400, 800],[1660, 840],[1690, 900],[1680, 1060],[1560, 1130],[1400, 1140],[1200, 1100],[1120, 1020]] },
    { id: "tLeft", sortY: 1460, poly: [[690, 1160],[740, 1090],[1000, 1060],[1290, 1110],[1330, 1180],[1320, 1360],[1200, 1450],[1000, 1465],[800, 1420],[690, 1320]] },
    { id: "tMid", sortY: 1470, poly: [[1490, 1170],[1540, 1100],[1780, 1065],[2060, 1110],[2100, 1190],[2080, 1370],[1960, 1460],[1770, 1475],[1560, 1430],[1490, 1330]] },
    { id: "tRight", sortY: 1355, poly: [[2110, 1090],[2160, 1020],[2410, 985],[2680, 1030],[2710, 1100],[2690, 1270],[2560, 1350],[2400, 1360],[2200, 1320],[2110, 1230]] },
    { id: "tFront", sortY: 1740, poly: [[1070, 1470],[1120, 1390],[1390, 1355],[1670, 1400],[1720, 1470],[1710, 1640],[1600, 1730],[1380, 1745],[1160, 1690],[1070, 1600]] },
    { id: "barrelF", sortY: 1700, poly: [[1720, 1500],[1970, 1500],[1980, 1690],[1900, 1710],[1740, 1700]] },
    { id: "barrelsOut", sortY: 1900, poly: [[280, 1400],[760, 1400],[800, 1720],[740, 1880],[300, 1880],[260, 1600]] },
    { id: "railLeft", sortY: 2000, poly: [[0, 1080],[300, 1240],[760, 1560],[1500, 1880],[1560, 2048],[1280, 2048],[560, 1740],[80, 1460],[0, 1400]] },
    { id: "railRight", sortY: 2000, poly: [[1500, 1880],[2080, 1560],[2260, 1500],[2270, 1760],[1900, 2048],[1500, 2048]] },
    { id: "postDoor", sortY: 1560, poly: [[2080, 1290],[2260, 1290],[2260, 1560],[2080, 1560]] },
    { id: "railFarRight", sortY: 1520, poly: [[2540, 1240],[2920, 1080],[2980, 1300],[2700, 1480],[2540, 1430]] },
  ];
  const KRCMA_LIGHTS = [
    { x: 660, y: 940, r: 260, fire: true },
    { x: 1620, y: 600, r: 300 },
    { x: 1300, y: 880, r: 150 },
    { x: 940, y: 1160, r: 150 },
    { x: 1730, y: 1160, r: 150 },
    { x: 2380, y: 1080, r: 150 },
    { x: 1340, y: 1420, r: 150 },
    { x: 300, y: 640, r: 110 },
    { x: 700, y: 520, r: 110 },
    { x: 2160, y: 720, r: 110 },
  ];
  const tavern = {
    busy: false,
    fade: 0,
    pendingEnter: false,
    armed: true,
    returnPos: null,
    keeperId: null,
    keeperSpoke: false,
    bubbleT: 0,
    clock: 0,
  };
  function isInsideTavern() { return currentMapId === "krcma"; }

  function ensureFadeEl() {
    let el = document.getElementById("sceneFade");
    if (!el) {
      el = document.createElement("div");
      el.id = "sceneFade";
      el.style.cssText = "position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity 380ms ease;z-index:60;";
      document.body.appendChild(el);
    }
    return el;
  }
  function fadeTo(opacity) {
    const el = ensureFadeEl();
    el.style.opacity = String(opacity);
    return new Promise((res) => setTimeout(res, 400));
  }

  function syncTavernUi() {
    const dock = document.getElementById("combatDock");
    if (dock) dock.classList.toggle("hidden-in-tavern", isInsideTavern());
    document.body.classList.toggle("in-tavern", isInsideTavern());
  }

  async function enterTavern() {
    if (tavern.busy || isInsideTavern()) return;
    tavern.busy = true;
    tavern.pendingEnter = false;
    tavern.returnPos = { x: hero.x, y: hero.y, map: currentMapId };
    if (currentMapId !== "telgarion") tavern.returnPos = { x: TAVERN_RETURN.x, y: TAVERN_RETURN.y, map: "telgarion" };
    await fadeTo(1);
    await window.__telgarionSwitchMap("krcma");
    hero.x = TAVERN_SPAWN.x; hero.y = TAVERN_SPAWN.y;
    hero.angle = -Math.PI * 0.75; // šikmo dozadu do místnosti
    tavern.exteriorZoom = tavern.exteriorZoom || camera.zoom;
    camera.zoom = clamp(Math.min(window.innerWidth / meta.worldW, window.innerHeight / meta.worldH) * 1.25, camera.minZoom, 0.8);
    if (zoomLabelEl) zoomLabelEl.textContent = Math.round(camera.zoom * 100) + "%";
    camera.x = hero.x; camera.y = hero.y; camera.follow = true;
    clampCamera();
    try { await window.__telgarionLoadHeroParts("tavern"); } catch (e) { /* šenkýřka optional */ }
    clearMissionNpcs();
    tavern.keeperId = "keeper";
    tavern.keeper = { x: 1900, y: 600, angle: Math.PI / 2, heightWorld: 96 * charScale, name: "Šenkýřka" };
    tavern.keeperSpoke = false;
    tavern.bubbleT = 0;
    tavern.armed = false;
    syncTavernUi();
    await fadeTo(0);
    tavern.busy = false;
  }

  async function exitTavern() {
    if (tavern.busy || !isInsideTavern()) return;
    tavern.busy = true;
    await fadeTo(1);
    const back = tavern.returnPos || { x: TAVERN_RETURN.x, y: TAVERN_RETURN.y, map: "telgarion" };
    clearMissionNpcs();
    tavern.keeperId = null;
    await window.__telgarionSwitchMap(back.map || "telgarion");
    hero.x = back.x; hero.y = back.y;
    if (isPointBlockedOnGround(hero.x, hero.y, 6)) { hero.x = TAVERN_RETURN.x; hero.y = TAVERN_RETURN.y; }
    hero.angle = Math.PI / 2;
    if (tavern.exteriorZoom) { camera.zoom = clamp(tavern.exteriorZoom, camera.minZoom, camera.maxZoom); tavern.exteriorZoom = null; }
    if (zoomLabelEl) zoomLabelEl.textContent = Math.round(camera.zoom * 100) + "%";
    camera.x = hero.x; camera.y = hero.y; camera.follow = true;
    clampCamera();
    tavern.armed = false;
    syncTavernUi();
    await fadeTo(0);
    tavern.busy = false;
  }

  function tavernClickHandled(wx, wy, mode) {
    if (tavern.busy) return true;
    if (currentMapId === "telgarion") {
      const c = TAVERN_DOOR.click;
      const near = Math.hypot(wx - TAVERN_DOOR.x, wy - TAVERN_DOOR.y) <= TAVERN_DOOR.r + 10;
      if (near || (wx >= c.x0 && wx <= c.x1 && wy >= c.y0 && wy <= c.y1)) {
        if (Math.hypot(hero.x - TAVERN_DOOR.x, hero.y - TAVERN_DOOR.y) <= TAVERN_DOOR.r + 14 && !hero.onZone) {
          enterTavern();
          return true;
        }
        commandHeroMove(TAVERN_DOOR.approach.x, TAVERN_DOOR.approach.y, mode);
        tavern.pendingEnter = true;
        return true;
      }
      tavern.pendingEnter = false;
      return false;
    }
    if (isInsideTavern()) {
      const c = TAVERN_EXIT.click;
      const near = Math.hypot(wx - TAVERN_EXIT.x, wy - TAVERN_EXIT.y) <= TAVERN_EXIT.r + 10;
      if (near || (wx >= c.x0 && wx <= c.x1 && wy >= c.y0 && wy <= c.y1)) {
        commandHeroMove(TAVERN_EXIT.x, TAVERN_EXIT.y, mode);
        return true;
      }
    }
    return false;
  }

  function updateTavern(dt) {
    tavern.clock += dt;
    if (tavern.busy) return;
    if (currentMapId === "telgarion") {
      const d = Math.hypot(hero.x - TAVERN_DOOR.x, hero.y - TAVERN_DOOR.y);
      if (!tavern.armed) { if (d > TAVERN_DOOR.r + 30) tavern.armed = true; return; }
      if (tavern.pendingEnter && !hero.activeAction && hero.actionQueue.length === 0) {
        tavern.pendingEnter = false;
        if (d <= TAVERN_DOOR.r + 40 && !hero.onZone) enterTavern();
      } else if (d <= TAVERN_DOOR.r && !hero.onZone && (hero.state === "walk" || hero.state === "run")) {
        enterTavern();
      }
    } else if (isInsideTavern()) {
      const d = Math.hypot(hero.x - TAVERN_EXIT.x, hero.y - TAVERN_EXIT.y);
      if (!tavern.armed) { if (d > TAVERN_EXIT.r + 40) tavern.armed = true; }
      else if (d <= TAVERN_EXIT.r) { exitTavern(); return; }
      const keeper = tavern.keeper;
      if (keeper) {
        keeper.animTime += 0; // updated by updateMissionNpcs
        const dk = Math.hypot(hero.x - keeper.x, hero.y - keeper.y);
        if (dk < 520 && !tavern.keeperSpoke) { tavern.keeperSpoke = true; tavern.bubbleT = 5.5; }
        if (dk > 760) tavern.keeperSpoke = false;
        if (tavern.bubbleT > 0) tavern.bubbleT -= dt;
      }
    }
  }

  function drawTavernDoorMarker() {
    if (currentMapId !== "telgarion" || !meta) return;
    const d = Math.hypot(hero.x - TAVERN_DOOR.x, hero.y - TAVERN_DOOR.y);
    const near = clamp(1 - (d - 160) / 260, 0, 1);
    const pulse = 0.5 + 0.5 * Math.sin(tavern.clock * 3.2);
    ctx.save();
    // subtle glow on the doorstep
    const glowA = 0.18 + 0.32 * near + 0.08 * pulse;
    const grd = ctx.createRadialGradient(TAVERN_DOOR.x, TAVERN_DOOR.y, 4, TAVERN_DOOR.x, TAVERN_DOOR.y, 62);
    grd.addColorStop(0, "rgba(255,206,110," + glowA.toFixed(3) + ")");
    grd.addColorStop(1, "rgba(255,180,60,0)");
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.ellipse(TAVERN_DOOR.x, TAVERN_DOOR.y, 62, 34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,214,130," + (0.25 + 0.55 * near).toFixed(3) + ")";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(TAVERN_DOOR.x, TAVERN_DOOR.y, 40 + pulse * 4, 21 + pulse * 2, 0, 0, Math.PI * 2);
    ctx.stroke();
    if (near > 0.02) {
      const label = "🍺 Krčma";
      ctx.globalAlpha = near;
      ctx.font = "bold 22px Georgia, serif";
      const tw = ctx.measureText(label).width;
      const bx = TAVERN_DOOR.x - tw / 2 - 12;
      const by = TAVERN_DOOR.y - 215 - pulse * 4;
      ctx.fillStyle = "rgba(24,16,10,0.86)";
      ctx.strokeStyle = "rgba(226,184,104,0.9)";
      ctx.lineWidth = 2;
      roundRect(bx, by, tw + 24, 34, 10);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#f6dfae";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, TAVERN_DOOR.x, by + 18);
    }
    ctx.restore();
  }

  function drawKrcmaExitMarker() {
    if (!isInsideTavern()) return;
    const pulse = 0.5 + 0.5 * Math.sin(tavern.clock * 3.2);
    ctx.save();
    const grd = ctx.createRadialGradient(TAVERN_EXIT.x, TAVERN_EXIT.y, 4, TAVERN_EXIT.x, TAVERN_EXIT.y, 80);
    grd.addColorStop(0, "rgba(160,220,255,0.34)");
    grd.addColorStop(1, "rgba(160,220,255,0)");
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.ellipse(TAVERN_EXIT.x, TAVERN_EXIT.y, 80, 42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(190,230,255,0.7)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(TAVERN_EXIT.x, TAVERN_EXIT.y, 48 + pulse * 4, 25 + pulse * 2, 0, 0, Math.PI * 2);
    ctx.stroke();
    const label = "🚪 Ven";
    ctx.font = "bold 24px Georgia, serif";
    const tw = ctx.measureText(label).width;
    const bx = TAVERN_EXIT.x - tw / 2 - 12;
    const by = TAVERN_EXIT.y + 40;
    ctx.fillStyle = "rgba(16,18,24,0.84)";
    ctx.strokeStyle = "rgba(170,210,240,0.85)";
    roundRect(bx, by, tw + 24, 36, 10);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#e6f3ff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, TAVERN_EXIT.x, by + 19);
    ctx.restore();
  }

  function drawOccluder(oc) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(oc.poly[0][0], oc.poly[0][1]);
    for (let i = 1; i < oc.poly.length; i++) ctx.lineTo(oc.poly[i][0], oc.poly[i][1]);
    ctx.closePath();
    ctx.clip();
    const ts = meta.tileSize;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of oc.poly) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    const minC = clamp(Math.floor(x0 / ts), 0, meta.tileCols - 1);
    const maxC = clamp(Math.floor(x1 / ts), 0, meta.tileCols - 1);
    const minR = clamp(Math.floor(y0 / ts), 0, meta.tileRows - 1);
    const maxR = clamp(Math.floor(y1 / ts), 0, meta.tileRows - 1);
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const tile = getTile(c, r);
        if (tile.loaded) ctx.drawImage(tile.img, c * ts, r * ts, ts, ts);
      }
    }
    ctx.restore();
  }

  function drawKrcmaLights() {
    if (!isInsideTavern()) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const t = tavern.clock;
    for (let i = 0; i < KRCMA_LIGHTS.length; i++) {
      const L = KRCMA_LIGHTS[i];
      const fl = L.fire
        ? 0.82 + 0.12 * Math.sin(t * 9.1 + i) + 0.06 * Math.sin(t * 17.3 + i * 2)
        : 0.9 + 0.07 * Math.sin(t * 6.3 + i * 1.7) + 0.03 * Math.sin(t * 13.7 + i);
      const a = (L.fire ? 0.20 : 0.13) * fl;
      const r = L.r * (0.96 + 0.04 * fl);
      const g = ctx.createRadialGradient(L.x, L.y, 2, L.x, L.y, r);
      g.addColorStop(0, "rgba(255,176,80," + a.toFixed(3) + ")");
      g.addColorStop(0.45, "rgba(255,140,50," + (a * 0.45).toFixed(3) + ")");
      g.addColorStop(1, "rgba(255,120,40,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(L.x, L.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  
  function drawKeeper() {
    const k = tavern.keeper;
    if (!k) return;
    const parts = heroRosterParts.tavern;
    if (!parts) return;
    drawArticulatedCharacter({
      kind: "tavern", x: k.x, y: k.y, z: 0, angle: k.angle, state: "idle",
      animTime: tavern.clock * 2.2, idleTime: tavern.clock, heightWorld: 96 * charScale, isHero: false,
    });
  }

  function drawKeeperBubble() {
    if (!isInsideTavern() || tavern.bubbleT <= 0) return;
    const keeper = tavern.keeper;
    if (!keeper) return;
    const alpha = clamp(tavern.bubbleT / 0.6, 0, 1);
    const text = "Vítej v krčmě, poutníku! Co to bude?";
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = "bold 22px Georgia, serif";
    const tw = ctx.measureText(text).width;
    const bx = keeper.x - tw / 2 - 16;
    const by = keeper.y - keeper.heightWorld - 70 * charScale;
    ctx.fillStyle = "rgba(255,248,232,0.95)";
    ctx.strokeStyle = "rgba(90,58,26,0.9)";
    ctx.lineWidth = 2.5;
    roundRect(bx, by, tw + 32, 42, 14);
    ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(keeper.x - 10, by + 42);
    ctx.lineTo(keeper.x + 10, by + 42);
    ctx.lineTo(keeper.x, by + 58);
    ctx.closePath();
    ctx.fillStyle = "rgba(255,248,232,0.95)";
    ctx.fill();
    ctx.fillStyle = "#3a2412";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, keeper.x, by + 22);
    ctx.restore();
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
    applyMapCharScale();
    initGuards();
    initKing();
    try { await loadNpcAssets(); } catch (e) { console.error("NPC assets", e); }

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
      rigMeta.king ? loadRigParts("king_parts", Object.keys(rigMeta.king), kingParts) : Promise.resolve(),
      rigMeta.skret ? loadRigParts("skret_parts", Object.keys(rigMeta.skret), skretParts) : Promise.resolve(),
      (async () => {
        if (rigMeta.troll) {
          await Promise.all(Object.keys(rigMeta.troll).map(async (pose) => {
            trollParts[pose] = {};
            for (const part of ["torso", "legL", "legR"]) {
              trollParts[pose][part] = await loadImage("assets/troll_parts/troll_" + pose + "_" + part + ".webp");
            }
          }));
        }
        await Promise.all(["smash", "swing", "charge", "kneel"].map(async (k) => {
          trollCombatImgs[k] = await loadImage("assets/troll_combat/" + k + ".webp");
        }));
      })(),
    ]);
    await Promise.all([
      ...COMBAT_FILES.map(async (name) => {
        combatImgs[name] = await loadImage("assets/combat/" + name + ".webp");
      }),
      ...SKRET_COMBAT_FILES.map(async (name) => {
        skretCombatImgs[name] = await loadImage("assets/skret_combat/" + name + ".webp");
      }),
    ]);
    try {
      const am = await fetch("assets/anim_meta.json").then((r) => r.json());
      const fc = am.heroes || {};
      Object.assign(frameCycles, fc);
      for (const [hid, dirs] of Object.entries(fc)) {
        for (const [dir, def] of Object.entries(dirs)) {
          frameCycleImgs[hid + ":" + dir] = await loadImage(def.src);
        }
      }
    } catch (err) { console.warn("frame cycles", err); }
    try {
      await Promise.all(["stance", "overhead", "swing", "crouch", "roar"].map(async (n) => {
        orcCombatImgs[n] = await loadImage("assets/heroes/orc_combat/" + n + ".webp");
      }));
      orcCombatMeta = await fetch("assets/heroes/orc_combat/meta.json").then((r) => r.json());
    } catch (err) { console.warn("orc combat", err); }
    try {
      await Promise.all(["front_body", "front_mace", "back_body", "back_mace"].map(async (n) => {
        snekImgs[n] = await loadImage("assets/heroes/snekryt_combat/" + n + ".webp");
      }));
      snekMeta = await fetch("assets/heroes/snekryt_combat/meta.json").then((r) => r.json());
    } catch (err) { console.warn("snekryt combat", err); }
    minimapImg = mini;
    goblinExtras.sneak_front = sneakImg;
    goblinExtras.climb = await Promise.all(Array.from({ length: 10 }, (_, i) => loadImage("assets/goblin_climb/climb_" + String(i).padStart(2, "0") + ".webp")));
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


  function updateMapPickerUi() {
    const cfg = MAPS[currentMapId];
    if (currentMapLabelEl) currentMapLabelEl.textContent = cfg.title;
    if (districtLabelEl) districtLabelEl.textContent = cfg.bannerLabel;
    if (minimapTitleEl) minimapTitleEl.textContent = cfg.minimapTitle;
    document.querySelectorAll(".map-card").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.map === currentMapId);
    });
  }

  window.__telgarionSwitchMap = (id) => switchMap(id);
  async function switchMap(mapId) {
    if (!MAPS[mapId]) return false;
    if (mapId !== currentMapId) clearMissionNpcs();
    if (mapId !== "krcma") tavern.keeperId = null;
    const cfg = MAPS[mapId];
    const [metaRes, zonesRes, mini] = await Promise.all([
      fetch(cfg.metaUrl).then((r) => r.json()),
      fetch(cfg.zonesUrl).then((r) => r.json()),
      loadImage(cfg.minimapUrl),
    ]);
    // v14: switch the id only together with meta, otherwise a frame drawn during loading
    // would request the new map's tiles using the old map's tile grid (404s).
    currentMapId = mapId;
    meta = metaRes;
    zones = zonesRes;
    minimapImg = mini;
    tileCache.clear();

    baseWalkGrid = new Uint8Array(meta.navW * meta.navH);
    for (let y = 0; y < meta.navH; y++) {
      const row = meta.walkable[y];
      for (let x = 0; x < meta.navW; x++) {
        baseWalkGrid[y * meta.navW + x] = row.charCodeAt(x) === 49 ? 1 : 0;
      }
    }
    rasterizeZonesIntoGroundGrid();
    applyMapCharScale();

    // Reset combat & hero onto new map start
    combat.hp = combat.maxHp;
    combat.dead = false;
    combat.intent = null;
    combat.targetId = null;
    combat.throwCd = 0;
    combat.meleeCd = 0;
    combat.pose = null;
    combat.knives.length = 0;
    combat.fx.length = 0;
    combat.combo = 0;
    combat.hurtT = 0;
    combat.orcSwing = null;
    combat.orcBlockT = 0;
    combat.snekSwing = null;
    combat.snekShellT = 0;
    combat.snekImpact = null;
    combat.snekDeathT = 0;
    combat.maxHp = currentHeroId === "snekryt" ? SNEK_MAX_HP : 10;
    combat.hp = combat.maxHp;
    combat.hitStop = 0;
    const ov = document.getElementById("fallenOverlay");
    if (ov) ov.classList.add("hidden");

    initGuards();
    if (cfg.hasKing && zones.king) initKing();
    else king = null;

    hero.x = meta.start.x;
    hero.y = meta.start.y;
    hero.z = 0;
    hero.onZone = null;
    hero.state = "idle";
    hero.path = [];
    hero.actionQueue = [];
    hero.activeAction = null;
    hero.districtId = "";
    camera.follow = true;
    camera.x = hero.x;
    camera.y = hero.y;
    resizeCanvas();
    clampCamera();
    updateDistrict();
    updateGoblinHpBar();
    updateHeroStateHud();
    updateMapPickerUi();
    syncTavernUi();

    // Preload visible tiles
    const vw = window.innerWidth, vh = window.innerHeight;
    const halfW = (vw * 0.5) / camera.zoom, halfH = (vh * 0.5) / camera.zoom;
    const minC = clamp(Math.floor((camera.x - halfW) / meta.tileSize), 0, meta.tileCols - 1);
    const maxC = clamp(Math.floor((camera.x + halfW) / meta.tileSize), 0, meta.tileCols - 1);
    const minR = clamp(Math.floor((camera.y - halfH) / meta.tileSize), 0, meta.tileRows - 1);
    const maxR = clamp(Math.floor((camera.y + halfH) / meta.tileSize), 0, meta.tileRows - 1);
    const jobs = [];
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const entry = getTile(c, r);
        if (!entry.loaded) {
          jobs.push(new Promise((res) => {
            entry.img.addEventListener("load", res, { once: true });
            entry.img.addEventListener("error", res, { once: true });
          }));
        }
      }
    }
    await Promise.race([Promise.all(jobs), new Promise((res) => setTimeout(res, 2200))]);
    if (mapPickerOverlay) mapPickerOverlay.classList.add("hidden");
    return true;
  }

  if (btnMapPicker && mapPickerOverlay) {
    btnMapPicker.addEventListener("click", (e) => {
      e.stopPropagation();
      mapPickerOverlay.classList.toggle("hidden");
    });
  }
  if (btnCloseMapPicker && mapPickerOverlay) {
    btnCloseMapPicker.addEventListener("click", () => mapPickerOverlay.classList.add("hidden"));
  }
  if (mapPickerOverlay) {
    mapPickerOverlay.addEventListener("click", (e) => {
      if (e.target === mapPickerOverlay) mapPickerOverlay.classList.add("hidden");
    });
  }
  document.querySelectorAll(".map-card").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.map;
      if (id && id !== currentMapId) switchMap(id);
      else if (mapPickerOverlay) mapPickerOverlay.classList.add("hidden");
    });
  });
  updateMapPickerUi();

  window.__telgarionLoadHeroParts = (id) => loadHeroParts(id);
  async function loadHeroParts(hid) {
    if (hid === "goblin" || heroRosterParts[hid]) return;
    const poses = rigMeta && rigMeta.heroes && rigMeta.heroes[hid] ? Object.keys(rigMeta.heroes[hid]) : [];
    heroRosterParts[hid] = {};
    await Promise.all(poses.map(async (pose) => {
      const base = "assets/heroes/parts/" + hid + "_" + pose;
      const [torso, legL, legR] = await Promise.all([
        loadImage(base + "_torso.webp"),
        loadImage(base + "_legL.webp"),
        loadImage(base + "_legR.webp"),
      ]);
      heroRosterParts[hid][pose] = { torso, legL, legR };
    }));
    if (hid === "dwarf" && !wolfImg) {
      wolfImg = await loadImage("assets/heroes/parts/wolf_side.webp");
    }
  }

  async function selectPlayableHero(hid) {
    const def = HERO_CATALOG.find((h) => h.id === hid);
    if (!def) return false;
    await loadHeroParts(hid);
    currentHeroId = hid;
    hero.heightWorld = def.height * charScale;
    if (!def.canTraverse && (hero.z > 0 || hero.onZone)) {
      hero.z = 0; hero.onZone = null;
      hero.x = meta.start.x; hero.y = meta.start.y;
    }
    if (!def.canCombat) {
      cancelCombatIntent();
      selectGuard(null);
    }
    if (def.hasWolf) {
      wolfCompanion.x = hero.x - 42;
      wolfCompanion.y = hero.y + 12;
      wolfCompanion.angle = hero.angle;
    }
    const pImg = document.getElementById("heroPortraitImg");
    const tEl = document.getElementById("heroTitleEl");
    const sEl = document.getElementById("heroSubEl");
    const cLbl = document.getElementById("currentHeroLabel");
    const dock = document.getElementById("combatDock");
    const hpEl = document.querySelector(".goblin-hp");
    if (pImg) pImg.src = def.portrait;
    if (tEl) tEl.textContent = def.name;
    if (sEl) sEl.textContent = def.sub;
    if (cLbl) cLbl.textContent = def.name;
    if (dock) dock.classList.toggle("hidden-for-hero", !def.canCombat);
    const throwBtn = document.getElementById("btnThrow");
    if (throwBtn) throwBtn.style.display = (def.id === "orc" || def.id === "snekryt") ? "none" : "";
    combat.orcSwing = null;
    combat.orcBlockT = 0;
    combat.snekSwing = null;
    combat.snekShellT = 0;
    combat.snekShellCd = 0;
    combat.maxHp = def.id === "snekryt" ? SNEK_MAX_HP : 10;
    combat.hp = combat.maxHp;
    combat.dead = false;
    updateGoblinHpBar();
    { const ov2 = document.getElementById("fallenOverlay"); if (ov2) ov2.classList.add("hidden"); }
    if (hpEl) hpEl.classList.toggle("hidden-for-hero", !def.canCombat);
    const ov = document.getElementById("heroPickerOverlay");
    if (ov) ov.classList.add("hidden");
    return true;
  }

  function initHeroCarousel() {
    const overlay = document.getElementById("heroPickerOverlay");
    const track = document.getElementById("heroCarouselTrack");
    const nameEl = document.getElementById("carouselHeroName");
    const descEl = document.getElementById("carouselHeroDesc");
    const btnOpen = document.getElementById("btnHeroPicker");
    const btnClose = document.getElementById("btnCloseHeroPicker");
    const btnPrev = document.getElementById("btnHeroPrev");
    const btnNext = document.getElementById("btnHeroNext");
    const btnConfirm = document.getElementById("btnConfirmHero");
    const heroCard = document.getElementById("heroHud");
    if (!track) return;
    track.innerHTML = "";
    const items = HERO_CATALOG.map((h, idx) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "carousel-item";
      b.dataset.hero = h.id;
      b.title = h.name;
      b.innerHTML = '<img src="' + h.portrait + '" alt="' + h.name + '" />';
      b.addEventListener("click", () => {
        if (idx === carouselIdx) selectPlayableHero(h.id);
        else { carouselIdx = idx; layoutCarousel(); }
      });
      track.appendChild(b);
      return b;
    });
    function layoutCarousel() {
      const N = HERO_CATALOG.length;
      items.forEach((el, i) => {
        let d = i - carouselIdx;
        if (d > N / 2) d -= N;
        if (d < -N / 2) d += N;
        const absD = Math.abs(d);
        const visible = absD <= 3;
        const x = d * 124;
        const scale = absD === 0 ? 1.28 : absD === 1 ? 0.86 : absD === 2 ? 0.68 : 0.54;
        const opacity = absD === 0 ? 1 : absD === 1 ? 0.82 : absD === 2 ? 0.52 : 0.22;
        el.style.transform = "translate3d(" + x + "px, 0, 0) scale(" + scale + ")";
        el.style.opacity = visible ? String(opacity) : "0";
        el.style.pointerEvents = visible ? "auto" : "none";
        el.style.zIndex = String(20 - absD);
        el.classList.toggle("is-center", absD === 0);
      });
      const cur = HERO_CATALOG[carouselIdx];
      if (nameEl) nameEl.textContent = cur.name;
      if (descEl) descEl.textContent = cur.sub;
    }
    function stepCarousel(delta) {
      carouselIdx = (carouselIdx + delta + HERO_CATALOG.length) % HERO_CATALOG.length;
      layoutCarousel();
    }
    let dragX = null;
    track.addEventListener("pointerdown", (e) => { dragX = e.clientX; });
    track.addEventListener("pointerup", (e) => {
      if (dragX === null) return;
      const dx = e.clientX - dragX;
      dragX = null;
      if (Math.abs(dx) > 36) stepCarousel(dx < 0 ? 1 : -1);
    });
    if (btnPrev) btnPrev.addEventListener("click", () => stepCarousel(-1));
    if (btnNext) btnNext.addEventListener("click", () => stepCarousel(1));
    if (btnConfirm) btnConfirm.addEventListener("click", () => selectPlayableHero(HERO_CATALOG[carouselIdx].id));
    function openPicker() {
      carouselIdx = Math.max(0, HERO_CATALOG.findIndex((h) => h.id === currentHeroId));
      layoutCarousel();
      if (overlay) overlay.classList.remove("hidden");
    }
    if (btnOpen) btnOpen.addEventListener("click", (e) => { e.stopPropagation(); openPicker(); });
    if (heroCard) heroCard.addEventListener("click", () => openPicker());
    if (btnClose) btnClose.addEventListener("click", () => overlay && overlay.classList.add("hidden"));
    if (overlay) overlay.addEventListener("click", (e) => { if (e.target === overlay) overlay.classList.add("hidden"); });
    window.addEventListener("keydown", (e) => {
      if (!overlay || overlay.classList.contains("hidden")) return;
      if (e.key === "ArrowLeft") { e.preventDefault(); stepCarousel(-1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); stepCarousel(1); }
      else if (e.key === "Enter") { e.preventDefault(); selectPlayableHero(HERO_CATALOG[carouselIdx].id); }
      else if (e.key === "Escape") { overlay.classList.add("hidden"); }
    });
    layoutCarousel();
    window.__OPEN_HERO_PICKER__ = openPicker;
  }
  initHeroCarousel();
    const urlMap = new URLSearchParams(window.location.search).get("map");
    if (urlMap && MAPS[urlMap] && urlMap !== currentMapId) {
      await switchMap(urlMap);
    }

    bindNpcGallery();

    window.__TELGARION__ = {
      npcCatalog: () => NPC_CATALOG.map((n) => ({ ...n })),
      spawnNpc: (kind, x, y, opts) => spawnNpc(kind, x, y, opts),
      clearNpcs: () => clearMissionNpcs(),
      getNpcs: () => missionNpcs.map((n) => {
        const f = chooseNpcPose(n.angle);
        let base = (f.pose === "stand_right" || f.pose === "stand_fr") ? 1 : 0;
        return { id: n.id, kind: n.kind, name: n.name, x: n.x, y: n.y, angle: n.angle, state: n.state, animTime: n.animTime, mapId: n.mapId, pose: f.pose, flipX: f.flipX, visualDir: f.flipX ? -base : base, hp: n.hp };
      }),
      moveNpc: (id, tx, ty, run) => { const n = missionNpcs.find((q) => q.id === id); if (!n) return false; n.target = { x: tx, y: ty }; n.state = run ? "run" : "walk"; return true; },
      openNpcGallery: () => openNpcGallery(),
      closeNpcGallery: () => closeNpcGallery(),
      setGallery: (o) => { o = o || {}; if (o.idx != null) gallery.idx = ((o.idx % NPC_CATALOG.length) + NPC_CATALOG.length) % NPC_CATALOG.length; if (o.kind) { const i = NPC_CATALOG.findIndex((n) => n.id === o.kind); if (i >= 0) gallery.idx = i; } if (o.dir != null) gallery.dir = ((o.dir % 8) + 8) % 8; if (o.state) gallery.state = o.state; syncGalleryUi(); const f = chooseNpcPose(galleryAngle()); let base = (f.pose === "stand_right" || f.pose === "stand_fr") ? 1 : 0; return { kind: NPC_CATALOG[gallery.idx].id, dir: gallery.dir, angle: galleryAngle(), state: gallery.state, pose: f.pose, flipX: f.flipX, visualDir: f.flipX ? -base : base, open: gallery.open, anim: gallery.anim }; },

      getState: () => ({
        hero: {
          x: hero.x, y: hero.y, z: hero.z,
          state: hero.state,
          district: hero.districtName,
          onZone: hero.onZone ? { kind: hero.onZone.kind, id: hero.onZone.zone.id } : null,
          pathLen: hero.path.length,
          queueLen: hero.actionQueue.length,
        },
        guards: guards.map((g) => ({ id: g.id, pair: g.pair, x: g.x, y: g.y, state: g.state, hp: g.hp, dead: g.dead, dying: g.dying, combat: g.combat })),
        combat: { hp: combat.hp, dead: combat.dead, targetId: combat.targetId, intent: combat.intent },
        king: king ? {
          x: king.x, y: king.y, state: king.state, phase: king.phase,
          alpha: king.alpha, visible: king.alpha > 0.05 && king.phase !== "inside",
          speech: king.speech, trips: king.trips, entered: king.entered, reappeared: king.reappeared,
          walked: king.walked, angle: king.angle, visitT: king.visitT, name: king.name,
        } : null,
        timeScale,
        camera: { x: camera.x, y: camera.y, zoom: camera.zoom, follow: camera.follow },
        zones: {
          blocked: zones.blocked.length,
          jumpable: zones.jumpable.length,
          climbable: zones.climbable.length,
        },
        mapId: currentMapId,
        debugZones,
        fps: Math.round(fpsAvg),
        tilesLoaded: Array.from(tileCache.values()).filter((t) => t.loaded).length,
      }),
      setZoom: (z) => setZoom(z),
      panTo: (wx, wy) => { camera.follow = false; camera.x = wx; camera.y = wy; clampCamera(); },
      toggleDebugZones: (v) => toggleDebugZones(v),
      commandMove: (wx, wy, mode = "walk") => commandHeroMove(wx, wy, mode),
      tavern: () => ({ busy: tavern.busy, inside: isInsideTavern(), armed: tavern.armed, pendingEnter: tavern.pendingEnter, bubbleT: tavern.bubbleT, returnPos: tavern.returnPos, door: TAVERN_DOOR, exit: TAVERN_EXIT, keeper: tavern.keeper }),
      enterTavern: () => enterTavern(),
      exitTavern: () => exitTavern(),
      worldToScreen,
      setTimeScale: (v) => { timeScale = clamp(Number(v) || 1, 0.1, 20); },
      kingGoToGate: () => { if (king && king.phase !== "inside" && king.phase !== "enter" && king.phase !== "exit") { king.phase = "to_gate"; kingSetWalkTarget(zones.king.gate[0], zones.king.gate[1]); } },
      kingSay: (t) => { if (king) kingSay(t); },
      selectGuard: (id) => { const g = guards.find((x) => x.id === id); if (g && !g.dead) selectGuard(g); return Boolean(g); },
      throwKnife: () => startThrow(),
      melee: () => startMelee(),
      respawn: () => resetCombatWorld(),
      placeHero: (x, y) => { hero.x = x; hero.y = y; hero.z = 0; hero.onZone = null; hero.path = []; hero.activeAction = null; hero.actionQueue = []; hero.state = "idle"; },
      switchMap: (id) => switchMap(id),
      selectHero: (id) => selectPlayableHero(id),
      openHeroPicker: () => { if (window.__OPEN_HERO_PICKER__) window.__OPEN_HERO_PICKER__(); },
      getHeroes: () => HERO_CATALOG.map((h) => ({ id: h.id, name: h.name, canCombat: h.canCombat, height: h.height })),
      getCurrentHero: () => currentHeroId,
      getFrameCycle: () => lastFrameCycle,
      getGuardCycle: () => lastGuardCycle,
      getGuardAttack: () => lastGuardAttack,
      getHeroMotion: () => ({ id: currentHeroId, angle: hero.angle, state: hero.state, animTime: hero.animTime, dir: dirNameFromAngle(hero.angle) }),
      getSnekCombat: () => ({ swing: combat.snekSwing ? { t: combat.snekSwing.t, dur: combat.snekSwing.dur, hit: combat.snekSwing.hit, pound: combat.snekSwing.pound } : null, shellT: combat.snekShellT, shells: combat.snekShells, hitStop: combat.hitStop, maxHp: combat.maxHp, hp: combat.hp, deathT: combat.snekDeathT, loaded: Boolean(snekMeta && snekImgs.front_body) }),
      setSnekPound: (v) => { combat.forcePound = v; },
      getOrcCombat: () => ({ swing: combat.orcSwing ? { t: combat.orcSwing.t, dur: combat.orcSwing.dur, hit: combat.orcSwing.hit } : null, blockT: combat.orcBlockT, blocks: combat.orcBlocks, hitStop: combat.hitStop, anim: hero.animTime, angle: hero.angle, y: hero.y }),
      isPointBlocked: (x, y) => isPointBlockedOnGround(x, y, 4),
      getFacing: (kind, angle, state = "walk") => {
        const p = choosePose(kind, angle, state);
        // Sprite visual horizontal facing: +1 = faces right (+X), -1 = faces left (-X), 0 = front/back
        let baseDir = 0;
        if (p.pose === "stand_right" || p.pose === "stand_fr" || p.pose === "run_right") baseDir = 1;
        else if (p.pose === "stand_left") baseDir = -1;
        const visualDir = p.flipX ? -baseDir : baseDir;
        return { pose: p.pose, flipX: p.flipX, visualDir };
      },
      getCombat: () => ({
        hp: combat.hp, dead: combat.dead, intent: combat.intent, targetId: combat.targetId,
        throwCd: combat.throwCd, combo: combat.combo, blocks: combat.blocks,
        hitsLanded: combat.hitsLanded, guardHitsOnGoblin: combat.guardHitsOnGoblin, kills: combat.kills,
        knives: combat.knives.length, pose: combat.pose,
        guards: guards.map((g) => ({ id: g.id, pair: g.pair, x: g.x, y: g.y, hp: g.hp, dead: g.dead, dying: g.dying, combat: g.combat, pose: g.pose, deathFrame: g.deathFrame, blockT: g.blockT })),
      }),
    };

    let lastTs = performance.now();
    function frame(ts) {
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      update(dt);
      updateMissionNpcs(dt);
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
