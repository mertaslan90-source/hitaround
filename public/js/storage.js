import { MAX_SKILL_LEVEL, xpForLevel, STAGES } from "./config.js";

const STORAGE_KEY = "hitaround_profile_v1";

export function defaultProfile() {
  return {
    name: `KOMANDO${Math.floor(100 + Math.random() * 899)}`,
    lang: "tr",
    muted: false,
    xp: 0,
    level: 1,
    coins: 260,
    skillLevel: 1,
    gear: { boots: 0, legs: 0, armor: 0, helmet: 0 },
    equippedWeapon: "carbine",
    unlockedWeapons: ["carbine"],
    equippedGadget: "grenade",
    unlockedGadgets: ["grenade"],
    equippedOutfit: "desert",
    unlockedOutfits: ["desert"],
    highestUnlockedStage: 0,
    selectedStage: 0,
    freeStagePreview: true,
    wins: 0,
    kills: 0,
    matches: 0,
  };
}

export function loadProfile() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultProfile();
    const parsed = JSON.parse(raw);
    const def = defaultProfile();
    return {
      ...def,
      ...parsed,
      gear: { ...def.gear, ...(parsed.gear || {}) },
    };
  } catch {
    return defaultProfile();
  }
}

export function saveProfile(profile) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore quota errors
  }
}

export function applyMatchRewards(profile, { won, kills, stageIndex }) {
  const xpGain = (won ? 95 : 42) + kills * 22 + stageIndex * 6;
  const coinGain = (won ? 95 : 35) + kills * 18 + stageIndex * 5;

  profile.xp += xpGain;
  profile.coins += coinGain;
  profile.kills += kills;
  profile.matches += 1;
  if (won) profile.wins += 1;

  let leveledUp = false;
  while (profile.xp >= xpForLevel(profile.level)) {
    profile.xp -= xpForLevel(profile.level);
    profile.level += 1;
    leveledUp = true;
  }

  const prevStage = profile.highestUnlockedStage;
  if (won && stageIndex >= profile.highestUnlockedStage && profile.highestUnlockedStage < STAGES.length - 1) {
    profile.highestUnlockedStage += 1;
  }
  const byLevel = Math.min(STAGES.length - 1, profile.level - 1);
  if (byLevel > profile.highestUnlockedStage) {
    profile.highestUnlockedStage = byLevel;
  }
  const stageUnlocked = profile.highestUnlockedStage > prevStage;

  profile.skillLevel = Math.min(MAX_SKILL_LEVEL, profile.skillLevel);
  saveProfile(profile);

  return { xpGain, coinGain, leveledUp, stageUnlocked };
}
