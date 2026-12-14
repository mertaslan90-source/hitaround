import {
  GEAR_SLOTS,
  MAX_SKILL_LEVEL,
  OUTFITS,
  STAGES,
  WEAPONS,
  attackPrepMultiplier,
  getGearBonus,
  getOutfit,
  getStage,
  getWeapon,
  skillUpgradeCost,
  xpForLevel,
} from "./config.js";
import { t } from "./i18n.js";
import { applyMatchRewards, loadProfile, saveProfile } from "./storage.js";
import { sound } from "./audio.js";
import { GameSimulation } from "./sim.js";
import { TowerTextures } from "./towerTextures.js";
import { GameRenderer } from "./renderer.js";
import { InputController } from "./controls.js";
import { NetClient } from "./net.js";

const profile = loadProfile();
sound.setMuted(profile.muted);

const canvas = document.getElementById("game-canvas");
const towerTextures = new TowerTextures();
const renderer = new GameRenderer(canvas, towerTextures);
renderer.setLang(profile.lang);

const net = new NetClient();
let sim = null;
let mode = "demo"; // 'demo' | 'solo' | 'online_host' | 'online_peer'
let localSlot = 0;
let currentRoom = null;
let currentArmoryTab = "weapons";
let snapshotAcc = 0;
let matchCompletedHandled = false;

const screens = {
  home: document.getElementById("screen-home"),
  queue: document.getElementById("screen-queue"),
  room: document.getElementById("screen-room"),
  armory: document.getElementById("screen-armory"),
  map: document.getElementById("screen-map"),
  leaderboard: document.getElementById("screen-leaderboard"),
  result: document.getElementById("screen-result"),
};

const uiOverlay = document.getElementById("ui-overlay");
const hudOverlay = document.getElementById("hud-overlay");
const warConsole = document.getElementById("war-console");
const hudBanner = document.getElementById("hud-round-banner");

function dispatchAction(payload) {
  if (!sim || mode === "demo") return;
  sound.unlock();
  if (mode === "online_peer") {
    net.sendInput(payload);
  } else {
    sim.setInput(localSlot, payload);
  }
}

function triggerOrdnance(ordType) {
  if (!sim || mode === "demo") return;
  sound.unlock();
  sound.playClick();
  const me = sim.soldiers[localSlot];
  if (!me) return;
  if (ordType === "cycle_weapon") {
    cycleWeapon(1);
    return;
  }
  dispatchAction({
    action: me.state === "peeking" || me.state === "firing" ? "peek" : "cover",
    aimY: me.aimY || 400,
    ordnance: ordType,
  });
}

function cycleWeapon(step = 1) {
  if (!sim || mode === "demo") return;
  const me = sim.soldiers[localSlot];
  if (!me) return;
  const pool = profile.unlockedWeapons?.length ? profile.unlockedWeapons : ["carbine"];
  const idx = Math.max(0, pool.indexOf(me.weaponId));
  const nextId = pool[(idx + step + pool.length) % pool.length];
  if (nextId === me.weaponId) return;
  sound.playClick();
  dispatchAction({
    action: me.state === "peeking" || me.state === "firing" ? "peek" : "cover",
    aimY: me.aimY || 400,
    weaponId: nextId,
  });
}

const controller = new InputController(
  canvas,
  (input) => dispatchAction(input),
  (hotkey) => triggerOrdnance(hotkey)
);

// ---------------- Screen & i18n Management ----------------

function showScreen(name) {
  Object.entries(screens).forEach(([k, el]) => {
    el.classList.toggle("active", k === name);
  });
  const inMatch = name === null;
  uiOverlay.classList.toggle("hidden", inMatch);
  hudOverlay.classList.toggle("hidden", !inMatch);
  warConsole.classList.toggle("hidden", !inMatch);
}

function applyTranslations() {
  document.documentElement.lang = profile.lang;
  renderer.setLang(profile.lang);
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    el.textContent = t(profile.lang, key);
  });
  document.getElementById("btn-lang").textContent = profile.lang.toUpperCase();
  document.getElementById("input-player-name").placeholder = t(profile.lang, "playerNamePlaceholder");
  document.getElementById("hud-control-hint").textContent =
    window.innerWidth <= 640 ? t(profile.lang, "thumbHint") : t(profile.lang, "desktopHint");
  refreshProfileUI();
}

function refreshProfileUI() {
  document.getElementById("input-player-name").value = profile.name;
  document.getElementById("home-level").textContent = `${t(profile.lang, "levelShort")} ${profile.level}`;
  const reqXp = xpForLevel(profile.level);
  document.getElementById("home-xp-fill").style.width = `${Math.min(100, (profile.xp / reqXp) * 100)}%`;
  document.getElementById("home-coins").textContent = profile.coins;
  document.getElementById("armory-coins").textContent = profile.coins;
  document.getElementById("btn-mute").textContent = profile.muted ? "🔇" : "🔊";

  const stg = getStage(profile.selectedStage);
  document.getElementById("home-stage-chip").textContent = `▸ ${stg.name[profile.lang] || stg.name.tr}`;

  const pill = document.getElementById("net-status-pill");
  if (net.connected) {
    pill.classList.remove("offline");
    pill.innerHTML = `● <span id="online-count">${net.onlineCount}</span> ${t(profile.lang, "onlinePlayers")}${net.pingMs ? ` (${net.pingMs}ms)` : ""}`;
  } else {
    pill.classList.add("offline");
    pill.textContent = `○ ${t(profile.lang, "offlineMode")}`;
  }
}

function buildLoadout() {
  return {
    name: profile.name,
    level: profile.level,
    weaponId: profile.equippedWeapon,
    gadgetId: profile.equippedGadget,
    outfitId: profile.equippedOutfit,
    gear: { ...(profile.gear || { boots: 0, legs: 0, armor: 0, helmet: 0 }) },
    skillLevel: profile.skillLevel,
  };
}

// ---------------- Simulation Lifecycle ----------------

function startDemo() {
  mode = "demo";
  localSlot = 0;
  controller.setEnabled(false);
  const demoStage = profile.selectedStage ?? 0;
  sim = new GameSimulation({
    stageIndex: demoStage,
    isDemo: true,
    isAuthority: true,
    onEvent: (evt) => renderer.handleEvent(evt, demoStage),
  });
  renderer.setLocalPlayerId(-1);
  renderer.resetForStage(demoStage);
  showScreen("home");
}

function startSoloMatch(stageIndex = profile.selectedStage) {
  sound.unlock();
  sound.playClick();
  profile.selectedStage = stageIndex;
  saveProfile(profile);

  mode = "solo";
  localSlot = 0;
  matchCompletedHandled = false;

  sim = new GameSimulation({
    stageIndex,
    isDemo: false,
    isAuthority: true,
    playerLoadout: buildLoadout(),
    aiDifficulty: "medium",
    onEvent: handleSimEvent,
  });

  renderer.setLocalPlayerId(localSlot);
  renderer.resetForStage(stageIndex);
  controller.setEnabled(true, 0, sim.soldiers[0].y);
  showScreen(null);
  updateHud();
}

function startOnlineMatch(room) {
  sound.unlock();
  currentRoom = room;
  const mySlotObj = room.slots.find((s) => s.playerId === net.playerId);
  localSlot = mySlotObj ? mySlotObj.slotIndex : 0;
  const isHost = room.hostId === net.playerId;
  mode = isHost ? "online_host" : "online_peer";
  matchCompletedHandled = false;

  sim = new GameSimulation({
    stageIndex: room.stageIndex,
    isDemo: false,
    isAuthority: isHost,
    slots: room.slots,
    onEvent: (evt) => {
      handleSimEvent(evt);
      if (isHost) net.send("match_event", { event: evt });
    },
  });

  renderer.setLocalPlayerId(localSlot);
  renderer.resetForStage(room.stageIndex);
  controller.setEnabled(true, sim.soldiers[localSlot]?.team ?? 0, sim.soldiers[localSlot]?.y ?? 400);
  showScreen(null);
  updateHud();
}

function handleSimEvent(evt) {
  if (!sim) return;
  renderer.handleEvent(evt, sim.stageIndex);

  if (evt.type === "shot") {
    sound.playShot(evt.ammoType);
  } else if (evt.type === "tower_decal") {
    sound.playTowerImpact(evt.ammoType, getStage(sim.stageIndex).biome);
  } else if (evt.type === "hit" || evt.type === "bleed") {
    if (evt.attackerId === localSlot || evt.targetId === localSlot) sound.playHit();
  } else if (evt.type === "spiral") {
    if (evt.soldierId === localSlot) sound.playSpiral();
  } else if (evt.type === "footstep") {
    if (evt.soldierId === localSlot) sound.playFootstep(getStage(sim.stageIndex).biome);
  } else if (evt.type === "airstrike_call") {
    sound.playAirStrikeCall();
  } else if (evt.type === "bomb_whistle") {
    sound.playBombWhistle();
  } else if (evt.type === "gas_deploy") {
    sound.playGasHiss();
  } else if (evt.type === "ko") {
    sound.playKO();
  } else if (evt.type === "round_end") {
    const myTeam = sim.soldiers[localSlot]?.team ?? 0;
    showBanner(evt.roundWinner === myTeam ? t(profile.lang, "roundWin") : t(profile.lang, "roundLose"));
  } else if (evt.type === "round_start") {
    hideBanner();
  } else if (evt.type === "match_end" && !matchCompletedHandled) {
    matchCompletedHandled = true;
    finishMatch(evt);
  }
}

function showBanner(text) {
  hudBanner.textContent = text;
  hudBanner.classList.remove("hidden");
}

function hideBanner() {
  hudBanner.classList.add("hidden");
}

function finishMatch(evt) {
  controller.setEnabled(false);
  const myTeam = sim.soldiers[localSlot]?.team ?? 0;
  const won = evt.winnerTeam === myTeam;
  const myKills = evt.kills?.[localSlot] ?? sim.soldiers[localSlot]?.kills ?? 0;

  if (won) sound.playVictory();

  const rewards = applyMatchRewards(profile, {
    won,
    kills: myKills,
    stageIndex: sim.stageIndex,
  });

  fetch(`${net.getApiBaseUrl()}/api/leaderboard`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: profile.name,
      level: profile.level,
      wins: profile.wins,
      kills: profile.kills,
      maxStage: profile.highestUnlockedStage + 1,
    }),
  }).catch(() => {});

  document.getElementById("result-title").textContent = won ? t(profile.lang, "victory") : t(profile.lang, "defeat");
  document.getElementById("result-score-line").textContent = `${evt.teamScores[0]} - ${evt.teamScores[1]}`;
  document.getElementById("res-xp").textContent = `+${rewards.xpGain}`;
  document.getElementById("res-coins").textContent = `+${rewards.coinGain}`;

  const badgesEl = document.getElementById("res-badges");
  badgesEl.innerHTML = "";
  if (rewards.leveledUp) {
    const b = document.createElement("span");
    b.className = "res-badge";
    b.textContent = `★ ${t(profile.lang, "levelUp")} (SVY ${profile.level})`;
    badgesEl.appendChild(b);
  }
  if (rewards.stageUnlocked) {
    const b = document.createElement("span");
    b.className = "res-badge";
    b.textContent = `▸ ${t(profile.lang, "stageUnlocked")}`;
    badgesEl.appendChild(b);
  }

  const nextBtn = document.getElementById("btn-next-stage");
  nextBtn.classList.toggle("hidden", !won || sim.stageIndex >= STAGES.length - 1);

  refreshProfileUI();
  hideBanner();
  showScreen("result");
}

function updateHud() {
  if (!sim || mode === "demo") return;
  const stg = getStage(sim.stageIndex);
  document.getElementById("hud-round").textContent = `${t(profile.lang, "roundLabel")} ${sim.round}`;
  document.getElementById("hud-stage-name").textContent = stg.name[profile.lang] || stg.name.tr;
  document.getElementById("hud-score-blue").textContent = sim.teamScores[0];
  document.getElementById("hud-score-red").textContent = sim.teamScores[1];

  for (let i = 0; i < 4; i++) {
    const s = sim.soldiers[i];
    const bar = document.getElementById(`hp-bar-${i}`);
    if (s && bar) {
      bar.style.width = `${Math.max(0, (s.hp / s.maxHp) * 100)}%`;
    }
  }

  const me = sim.soldiers[localSlot];
  if (!me) return;
  controller.setBaseAimY(me.y);
  const w = getWeapon(me.weaponId);
  document.getElementById("hud-weapon-name").textContent = w.name[profile.lang] || w.name.tr;
  const wpnThumb = document.getElementById("hud-weapon-thumb");
  if (wpnThumb && w.icon && wpnThumb.getAttribute("src") !== w.icon) {
    wpnThumb.src = w.icon;
  }
  document.getElementById("hud-ammo-text").textContent =
    me.reloadTimer > 0 ? t(profile.lang, "reloading") : `${me.ammo}/${me.maxAmmo}`;

  const stateEl = document.getElementById("hud-state-badge");
  let stateKey =
    me.state === "spiral_up" || me.state === "spiral_down"
      ? "spinningLabel"
      : me.state === "peeking" || me.state === "firing"
        ? "peekingLabel"
        : "coverLabel";
  if (me.inGas) stateKey = "gassedLabel";
  else if (me.bleedTimer > 0) stateKey = "bleedingLabel";

  stateEl.textContent = t(profile.lang, stateKey);
  stateEl.classList.toggle("danger", me.bleedTimer > 0 || me.inGas);
  document.getElementById("hud-skill-badge").textContent = `⚡${me.prepDuration.toFixed(2)}s`;

  // Update stable bottom War Console keys
  const ordKeys = [
    ["btn-ord-frag", "cd-frag", me.ordnanceCd?.frag || 0],
    ["btn-ord-smoke", "cd-smoke", me.ordnanceCd?.smoke || 0],
    ["btn-ord-gas", "cd-teargas", me.ordnanceCd?.teargas || 0],
    ["btn-plate", "cd-plate", me.ordnanceCd?.plate || 0],
  ];
  for (const [btnId, cdId, cdVal] of ordKeys) {
    const b = document.getElementById(btnId);
    const lbl = document.getElementById(cdId);
    if (cdVal > 0) {
      b.classList.add("cooldown");
      lbl.textContent = `${Math.ceil(cdVal)}s`;
    } else {
      b.classList.remove("cooldown");
      lbl.textContent = t(profile.lang, "readyTag");
    }
  }

  const airBtn = document.getElementById("btn-ord-airstrike");
  const airLbl = document.getElementById("cd-airstrike");
  if (me.airstrikeUsed) {
    airBtn.classList.add("used");
    airLbl.textContent = t(profile.lang, "usedZero");
  } else {
    airBtn.classList.remove("used");
    airLbl.textContent = t(profile.lang, "armedOne");
  }

  if (me.state !== "dead" && (me.hp < 55 || me.adrenaline > 0.72)) {
    sound.playBreath(Math.min(1, me.adrenaline + (1 - me.hp / me.maxHp) * 0.5));
  }
}

// ---------------- Armory & Stage Map Rendering ----------------

function renderArmory() {
  document.getElementById("armory-coins").textContent = profile.coins;
  const gearBonus = getGearBonus(profile.gear);
  const prepSec = (0.34 * attackPrepMultiplier(profile.skillLevel) * gearBonus.prepSpeedMult).toFixed(2);
  document.getElementById("skill-level-label").textContent = `SKİLL SVY ${profile.skillLevel}/${MAX_SKILL_LEVEL}`;
  document.getElementById("skill-prep-label").textContent = `${t(profile.lang, "prepTime")}: ${prepSec}s`;

  const upgBtn = document.getElementById("btn-upgrade-skill");
  if (profile.skillLevel >= MAX_SKILL_LEVEL) {
    upgBtn.textContent = t(profile.lang, "skillMax");
    upgBtn.disabled = true;
  } else {
    const cost = skillUpgradeCost(profile.skillLevel);
    upgBtn.textContent = `${t(profile.lang, "skillUpgrade")} (${cost})`;
    upgBtn.disabled = profile.coins < cost;
  }

  const list = document.getElementById("armory-list");
  list.innerHTML = "";

  const equippedOutfit = getOutfit(profile.equippedOutfit);
  const equippedWpn = getWeapon(profile.equippedWeapon);

  const buildSoldierPreview = () => {
    const box = document.createElement("div");
    box.className = "armory-soldier-preview";
    const img = document.createElement("img");
    img.className = "armory-soldier-img";
    img.src = `${equippedOutfit.spritePrefix || "/assets/soldiers/desert"}_fire.webp`;
    img.alt = equippedOutfit.name[profile.lang] || equippedOutfit.name.tr;
    const meta = document.createElement("div");
    meta.className = "armory-soldier-meta";
    const title = document.createElement("strong");
    title.textContent = `${equippedOutfit.name[profile.lang] || equippedOutfit.name.tr} // ${equippedWpn.name[profile.lang] || equippedWpn.name.tr}`;
    const stats = document.createElement("span");
    stats.textContent = `+${gearBonus.maxHpBonus} HP • -${Math.round(gearBonus.dmgReduction * 100)}% DMG • +${Math.round((gearBonus.spiralSpeedMult - 1) * 100)}% SPD • ${Math.round(gearBonus.gasResist * 100)}% GAS`;
    const slotTiers = document.createElement("span");
    slotTiers.textContent = GEAR_SLOTS.map((s) => `${(s.name[profile.lang] || s.name.tr).split(" ")[0]}:${profile.gear?.[s.id] || 0}/3`).join("  ");
    meta.appendChild(title);
    meta.appendChild(stats);
    meta.appendChild(slotTiers);
    box.appendChild(img);
    box.appendChild(meta);
    return box;
  };

  if (currentArmoryTab === "gear") {
    list.appendChild(buildSoldierPreview());
    for (const slot of GEAR_SLOTS) {
      const curTier = profile.gear?.[slot.id] || 0;
      const tierObj = slot.tiers[curTier];
      const nextTier = slot.tiers[curTier + 1];

      const card = document.createElement("div");
      card.className = "item-card";

      const head = document.createElement("div");
      head.className = "item-head";
      const title = document.createElement("strong");
      title.textContent = `${slot.name[profile.lang] || slot.name.tr} — [${tierObj[profile.lang] || tierObj.tr}]`;
      head.appendChild(title);

      const btn = document.createElement("button");
      btn.className = nextTier ? "btn-primary small" : "btn-glass small";
      if (!nextTier) {
        btn.textContent = t(profile.lang, "maxTier");
        btn.disabled = true;
      } else {
        btn.textContent = `${t(profile.lang, "upgradeTier")} (${nextTier.cost})`;
        btn.disabled = profile.coins < nextTier.cost;
        btn.onclick = () => {
          if (profile.coins < nextTier.cost) return;
          sound.playVictory();
          profile.coins -= nextTier.cost;
          profile.gear[slot.id] = curTier + 1;
          saveProfile(profile);
          refreshProfileUI();
          renderArmory();
        };
      }
      head.appendChild(btn);
      card.appendChild(head);

      const desc = document.createElement("p");
      desc.className = "item-desc";
      desc.textContent = slot.desc[profile.lang] || slot.desc.tr;
      card.appendChild(desc);

      const pips = document.createElement("div");
      pips.className = "tier-pips";
      for (let i = 0; i < 3; i++) {
        const pip = document.createElement("div");
        pip.className = `tier-pip${i < curTier ? " filled" : ""}`;
        pips.appendChild(pip);
      }
      card.appendChild(pips);
      list.appendChild(card);
    }
    return;
  }

  if (currentArmoryTab === "outfits") {
    list.appendChild(buildSoldierPreview());
  }

  const items = currentArmoryTab === "weapons" ? WEAPONS : OUTFITS;
  const unlockedArr = currentArmoryTab === "weapons" ? profile.unlockedWeapons : profile.unlockedOutfits;
  const equippedId = currentArmoryTab === "weapons" ? profile.equippedWeapon : profile.equippedOutfit;

  for (const item of items) {
    const unlocked = unlockedArr.includes(item.id);
    const equipped = equippedId === item.id;
    const card = document.createElement("div");
    card.className = `item-card${equipped ? " equipped" : ""}`;

    const head = document.createElement("div");
    head.className = "item-head";
    const title = document.createElement("strong");
    title.textContent = `${item.name[profile.lang] || item.name.tr}${item.caliber ? ` [${item.caliber}]` : ""}`;
    head.appendChild(title);

    const actionBtn = document.createElement("button");
    actionBtn.className = equipped ? "btn-glass small" : unlocked ? "btn-secondary small" : "btn-primary small";
    if (equipped) {
      actionBtn.textContent = t(profile.lang, "equipped");
      actionBtn.disabled = true;
    } else if (unlocked) {
      actionBtn.textContent = t(profile.lang, "equip");
      actionBtn.onclick = () => {
        sound.playClick();
        if (currentArmoryTab === "weapons") profile.equippedWeapon = item.id;
        else profile.equippedOutfit = item.id;
        saveProfile(profile);
        renderArmory();
      };
    } else if (profile.level < item.unlockLevel) {
      actionBtn.textContent = t(profile.lang, "lockedLvl", { lvl: item.unlockLevel });
      actionBtn.disabled = true;
    } else {
      actionBtn.textContent = `${t(profile.lang, "unlock")} (${item.cost})`;
      actionBtn.disabled = profile.coins < item.cost;
      actionBtn.onclick = () => {
        if (profile.coins < item.cost) return;
        sound.playVictory();
        profile.coins -= item.cost;
        unlockedArr.push(item.id);
        if (currentArmoryTab === "weapons") profile.equippedWeapon = item.id;
        else profile.equippedOutfit = item.id;
        saveProfile(profile);
        refreshProfileUI();
        renderArmory();
      };
    }
    head.appendChild(actionBtn);
    card.appendChild(head);

    const mediaRow = document.createElement("div");
    mediaRow.className = "item-media-row";
    if (currentArmoryTab === "weapons" && item.icon) {
      const wImg = document.createElement("img");
      wImg.className = "wpn-card-img";
      wImg.src = item.icon;
      wImg.alt = item.name[profile.lang] || item.name.tr;
      mediaRow.appendChild(wImg);
    } else if (currentArmoryTab === "outfits" && item.spritePrefix) {
      const oImg = document.createElement("img");
      oImg.className = "outfit-thumb";
      oImg.src = `${item.spritePrefix}_cover.webp`;
      oImg.alt = item.name[profile.lang] || item.name.tr;
      mediaRow.appendChild(oImg);
    }

    const desc = document.createElement("p");
    desc.className = "item-desc";
    desc.textContent = item.desc[profile.lang] || item.desc.tr;
    mediaRow.appendChild(desc);
    card.appendChild(mediaRow);

    if (currentArmoryTab === "weapons") {
      const bars = document.createElement("div");
      bars.className = "stat-bars";
      bars.innerHTML = `
        <div class="stat-row">
          <span>${t(profile.lang, "velo")}: ${item.velo}</span>
          <div class="stat-track"><div class="stat-fill velo" style="width:${item.velo}%"></div></div>
        </div>
        <div class="stat-row">
          <span>${t(profile.lang, "strength")}: ${item.strength}</span>
          <div class="stat-track"><div class="stat-fill str" style="width:${item.strength}%"></div></div>
        </div>
      `;
      card.appendChild(bars);
    }

    list.appendChild(card);
  }
}

function renderStageMap() {
  const chk = document.getElementById("chk-free-preview");
  chk.checked = Boolean(profile.freeStagePreview);
  const list = document.getElementById("stage-map-list");
  list.innerHTML = "";

  const acts = [
    { key: "galactic", label: t(profile.lang, "actGalactic") },
    { key: "sky", label: t(profile.lang, "actSky") },
    { key: "earth", label: t(profile.lang, "actEarth") },
  ];

  for (const act of acts) {
    const div = document.createElement("div");
    div.className = "act-divider";
    div.textContent = act.label;
    list.appendChild(div);

    const group = STAGES.filter((s) => s.act === act.key).slice().reverse();
    for (const stg of group) {
      const unlocked = profile.freeStagePreview || stg.id <= profile.highestUnlockedStage;
      const isSelected = profile.selectedStage === stg.id;
      const card = document.createElement("div");
      card.className = `stage-card${isSelected ? " active" : ""}${!unlocked ? " locked" : ""}`;

      const swatch = document.createElement("div");
      swatch.className = "stage-swatch";
      swatch.style.background = `linear-gradient(160deg, ${stg.sky[0]}, ${stg.towerBase})`;

      const meta = document.createElement("div");
      meta.className = "stage-meta";
      meta.innerHTML = `<strong>${stg.name[profile.lang] || stg.name.tr}</strong><small>${stg.sub[profile.lang] || stg.sub.tr}</small>`;

      const btn = document.createElement("button");
      btn.className = isSelected ? "btn-glass small" : "btn-primary small";
      btn.textContent = isSelected ? t(profile.lang, "selected") : unlocked ? t(profile.lang, "selectStage") : `🔒 SVY ${stg.unlockLevel}`;
      btn.disabled = !unlocked || isSelected;
      btn.onclick = () => {
        sound.playClick();
        profile.selectedStage = stg.id;
        saveProfile(profile);
        refreshProfileUI();
        renderStageMap();
        if (mode === "demo") startDemo();
      };

      card.append(swatch, meta, btn);
      list.appendChild(card);
    }
  }
}

async function renderLeaderboard() {
  const list = document.getElementById("leaderboard-list");
  list.innerHTML = "<p class='muted-note'>...</p>";
  try {
    const res = await fetch(`${net.getApiBaseUrl()}/api/leaderboard`);
    const data = await res.json();
    const entries = data.entries || [];
    list.innerHTML = "";
    if (!entries.length) {
      list.innerHTML = `<p class="muted-note">${t(profile.lang, "noRecords")}</p>`;
      return;
    }
    entries.forEach((e, idx) => {
      const row = document.createElement("div");
      row.className = "lb-row";
      row.innerHTML = `
        <strong>#${idx + 1}</strong>
        <span>${e.name} <small>(SVY ${e.level})</small></span>
        <span>W:${e.wins}</span>
        <span>K:${e.kills}</span>
      `;
      list.appendChild(row);
    });
  } catch {
    list.innerHTML = `<p class="muted-note">${t(profile.lang, "noRecords")}</p>`;
  }
}

// ---------------- Room Lobby UI ----------------

function renderRoomLobby(room) {
  currentRoom = room;
  const entryBox = document.getElementById("room-entry-box");
  const activeBox = document.getElementById("room-active-box");

  if (!room) {
    entryBox.classList.remove("hidden");
    activeBox.classList.add("hidden");
    return;
  }

  entryBox.classList.add("hidden");
  activeBox.classList.remove("hidden");
  document.getElementById("room-code-display").textContent = room.code;

  const isHost = room.hostId === net.playerId;
  const stageSel = document.getElementById("room-stage-select");
  if (!stageSel.options.length) {
    STAGES.forEach((s) => {
      const opt = document.createElement("option");
      opt.value = String(s.id);
      opt.textContent = s.name[profile.lang] || s.name.tr;
      stageSel.appendChild(opt);
    });
  }
  stageSel.value = String(room.stageIndex);
  stageSel.disabled = !isHost;

  const diffSel = document.getElementById("room-ai-diff");
  diffSel.value = room.aiDifficulty || "medium";
  diffSel.disabled = !isHost;

  document.getElementById("btn-start-room").classList.toggle("hidden", !isHost);
  document.getElementById("room-wait-host").classList.toggle("hidden", isHost);

  room.slots.forEach((slot) => {
    const card = document.getElementById(`slot-card-${slot.slotIndex}`);
    if (!card) return;
    card.innerHTML = "";
    const isMe = slot.playerId === net.playerId;
    const nameEl = document.createElement("div");
    nameEl.className = "slot-name";
    nameEl.textContent = `${slot.name}${isMe ? " (SEN)" : ""}`;
    card.appendChild(nameEl);

    const tagEl = document.createElement("div");
    tagEl.className = "slot-tag";
    tagEl.textContent =
      slot.mode === "human"
        ? `${t(profile.lang, "humanMode")} • SVY ${slot.level || 1}`
        : slot.mode === "open"
          ? t(profile.lang, "openMode")
          : `${t(profile.lang, "aiMode")} (${slot.aiDiff})`;
    card.appendChild(tagEl);

    const btnRow = document.createElement("div");
    btnRow.className = "slot-btn-row";
    if (isHost && slot.mode !== "human") {
      const aiBtn = document.createElement("button");
      aiBtn.className = `mini-chip-btn${slot.mode === "ai" ? " active" : ""}`;
      aiBtn.textContent = "AI";
      aiBtn.onclick = () => net.send("configure_slot", { slotIndex: slot.slotIndex, mode: "ai", aiDiff: room.aiDifficulty });

      const openBtn = document.createElement("button");
      openBtn.className = `mini-chip-btn${slot.mode === "open" ? " active" : ""}`;
      openBtn.textContent = t(profile.lang, "openMode");
      openBtn.onclick = () => net.send("configure_slot", { slotIndex: slot.slotIndex, mode: "open" });

      btnRow.append(aiBtn, openBtn);
    }
    if (slot.mode !== "human") {
      const sitBtn = document.createElement("button");
      sitBtn.className = "mini-chip-btn";
      sitBtn.textContent = "⇄";
      sitBtn.onclick = () => net.send("switch_slot", { targetSlot: slot.slotIndex });
      btnRow.appendChild(sitBtn);
    }
    card.appendChild(btnRow);
  });
}

// ---------------- Event Bindings ----------------

document.querySelectorAll("[data-back]").forEach((btn) => {
  btn.addEventListener("click", () => {
    sound.playClick();
    showScreen(btn.getAttribute("data-back"));
  });
});

document.getElementById("btn-lang").addEventListener("click", () => {
  sound.playClick();
  profile.lang = profile.lang === "tr" ? "en" : "tr";
  saveProfile(profile);
  applyTranslations();
});

document.getElementById("btn-mute").addEventListener("click", () => {
  profile.muted = !profile.muted;
  sound.setMuted(profile.muted);
  saveProfile(profile);
  refreshProfileUI();
});

document.getElementById("input-player-name").addEventListener("change", (e) => {
  const val = e.target.value.trim().slice(0, 18);
  if (val) {
    profile.name = val;
    saveProfile(profile);
    net.send("hello", { name: profile.name, level: profile.level, loadout: buildLoadout() });
  }
});

document.getElementById("btn-solo").addEventListener("click", () => startSoloMatch(profile.selectedStage));

document.getElementById("btn-quickmatch").addEventListener("click", () => {
  sound.unlock();
  sound.playClick();
  if (!net.connected) {
    startSoloMatch(profile.selectedStage);
    return;
  }
  showScreen("queue");
  net.send("quickmatch", {
    stagePref: profile.selectedStage,
    name: profile.name,
    level: profile.level,
    loadout: buildLoadout(),
  });
});

document.getElementById("btn-cancel-queue").addEventListener("click", () => {
  sound.playClick();
  net.send("cancel_quickmatch");
  showScreen("home");
});

document.getElementById("btn-rooms").addEventListener("click", () => {
  sound.playClick();
  document.getElementById("room-error-msg").textContent = "";
  renderRoomLobby(currentRoom);
  showScreen("room");
});

document.getElementById("btn-create-room").addEventListener("click", () => {
  sound.playClick();
  document.getElementById("room-error-msg").textContent = "";
  const ok = net.send("create_room", {
    stageIndex: profile.selectedStage,
    aiDifficulty: "medium",
    name: profile.name,
    level: profile.level,
    loadout: buildLoadout(),
  });
  if (!ok) {
    document.getElementById("room-error-msg").textContent = "Sunucuya bağlanılıyor...";
  }
});

document.getElementById("btn-join-room").addEventListener("click", () => {
  sound.playClick();
  const code = document.getElementById("input-room-code").value.trim().toUpperCase();
  if (!code) return;
  net.send("join_room", {
    code,
    name: profile.name,
    level: profile.level,
    loadout: buildLoadout(),
  });
});

document.getElementById("btn-copy-invite").addEventListener("click", () => {
  if (!currentRoom) return;
  const srv = net.getShareServerParam();
  const suffix = srv ? `&server=${encodeURIComponent(srv)}` : "";
  const url = `${window.location.origin}/?room=${currentRoom.code}${suffix}`;
  navigator.clipboard?.writeText(url).catch(() => {});
  const btn = document.getElementById("btn-copy-invite");
  btn.textContent = t(profile.lang, "copied");
  setTimeout(() => { btn.textContent = t(profile.lang, "copyInvite"); }, 1600);
});

document.getElementById("room-stage-select").addEventListener("change", (e) => {
  net.send("update_room_settings", { stageIndex: Number(e.target.value) });
});

document.getElementById("room-ai-diff").addEventListener("change", (e) => {
  net.send("update_room_settings", { aiDifficulty: e.target.value });
});

document.getElementById("btn-start-room").addEventListener("click", () => {
  sound.playClick();
  net.send("start_match");
});

document.getElementById("btn-leave-room").addEventListener("click", () => {
  sound.playClick();
  net.send("leave_room");
  currentRoom = null;
  renderRoomLobby(null);
});

document.getElementById("btn-armory").addEventListener("click", () => {
  sound.playClick();
  renderArmory();
  showScreen("armory");
});

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    sound.playClick();
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentArmoryTab = btn.getAttribute("data-tab");
    renderArmory();
  });
});

document.getElementById("btn-upgrade-skill").addEventListener("click", () => {
  if (profile.skillLevel >= MAX_SKILL_LEVEL) return;
  const cost = skillUpgradeCost(profile.skillLevel);
  if (profile.coins < cost) return;
  sound.playVictory();
  profile.coins -= cost;
  profile.skillLevel += 1;
  saveProfile(profile);
  refreshProfileUI();
  renderArmory();
});

document.getElementById("btn-map").addEventListener("click", () => {
  sound.playClick();
  renderStageMap();
  showScreen("map");
});

document.getElementById("chk-free-preview").addEventListener("change", (e) => {
  profile.freeStagePreview = e.target.checked;
  saveProfile(profile);
  renderStageMap();
});

document.getElementById("btn-leaderboard").addEventListener("click", () => {
  sound.playClick();
  renderLeaderboard();
  showScreen("leaderboard");
});

// Stable Bottom War Console Event Listeners
document.getElementById("btn-wpn-prev").addEventListener("click", () => cycleWeapon(-1));
document.getElementById("btn-wpn-next").addEventListener("click", () => cycleWeapon(1));
document.getElementById("btn-plate").addEventListener("click", () => triggerOrdnance("plate"));
document.querySelectorAll(".ord-key").forEach((btn) => {
  btn.addEventListener("click", () => triggerOrdnance(btn.getAttribute("data-ord")));
});

document.getElementById("btn-quit-match").addEventListener("click", () => {
  sound.playClick();
  if (currentRoom) {
    net.send("leave_room");
    currentRoom = null;
  }
  startDemo();
});

document.getElementById("btn-next-stage").addEventListener("click", () => {
  const next = Math.min(STAGES.length - 1, (sim?.stageIndex ?? 0) + 1);
  startSoloMatch(next);
});

document.getElementById("btn-rematch").addEventListener("click", () => {
  startSoloMatch(sim?.stageIndex ?? profile.selectedStage);
});

document.getElementById("btn-res-home").addEventListener("click", () => {
  sound.playClick();
  startDemo();
});

// ---------------- Network Event Subscriptions ----------------

net.on("connection", () => refreshProfileUI());
net.on("welcome", () => {
  refreshProfileUI();
  const params = new URLSearchParams(window.location.search);
  const joinCode = params.get("room");
  if (joinCode && !currentRoom) {
    showScreen("room");
    net.send("join_room", {
      code: joinCode,
      name: profile.name,
      level: profile.level,
      loadout: buildLoadout(),
    });
  }
});
net.on("online_count", () => refreshProfileUI());
net.on("pong", () => refreshProfileUI());

net.on("queue_status", (msg) => {
  document.getElementById("queue-status-text").textContent = `${msg.count}/${msg.needed} • ${msg.secondsRemaining}s`;
});

net.on("room_state", (msg) => {
  renderRoomLobby(msg.room);
  showScreen("room");
});

net.on("error", (msg) => {
  document.getElementById("room-error-msg").textContent = msg.message || "Hata";
});

net.on("match_start", (msg) => {
  startOnlineMatch(msg.room);
});

net.on("peer_input", (msg) => {
  if (sim && mode === "online_host" && typeof msg.fromSlot === "number") {
    sim.setInput(msg.fromSlot, msg);
  }
});

net.on("state_snapshot", (msg) => {
  if (sim && mode === "online_peer") {
    sim.applySnapshot(msg.data);
  }
});

net.on("match_event", (msg) => {
  if (sim && mode === "online_peer" && msg.event) {
    handleSimEvent(msg.event);
  }
});

// ---------------- Main 60 FPS Loop ----------------

let lastTime = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (sim) {
    sim.step(dt);
    if (mode === "online_host") {
      snapshotAcc += dt;
      if (snapshotAcc >= 0.05) {
        snapshotAcc = 0;
        net.send("state_snapshot", { tick: sim.tick, data: sim.exportSnapshot() });
      }
    }
    renderer.setThumbGesture(controller.getGestureVisual());
    renderer.render(sim, dt);
    if (mode !== "demo") updateHud();
  }

  requestAnimationFrame(loop);
}

applyTranslations();
net.connect(profile);
startDemo();
requestAnimationFrame(loop);
