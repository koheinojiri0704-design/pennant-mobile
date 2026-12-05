import { INJURY_CATALOG } from '../data/injuries';
import { POSITIVE_BATTER_TRAITS, POSITIVE_PITCHER_TRAITS } from '../data/traits';
import type {
  ConditionLevel,
  GrowthType,
  NewsItem,
  Player,
  Team,
} from '../types';
import { subGradeBonus } from './ratings';
import { clamp, SeededRng } from './rng';

export interface DailyDevEvent {
  type: 'awakening' | 'injury' | 'recovery';
  playerId: string;
  teamId: string;
  headline: string;
  detail: string;
  isIchigun: boolean;
}

function getPeakAgeRange(g: GrowthType): { start: number; end: number } {
  switch (g) {
    case 'early':
      return { start: 23, end: 27 };
    case 'normal':
      return { start: 26, end: 30 };
    case 'late':
      return { start: 28, end: 33 };
    case 'super_late':
      return { start: 30, end: 35 };
  }
}

export function applyDailyRecoveryAndCondition(
  players: Record<string, Player>,
  teams: Record<string, Team>,
  seasonDay: number,
  dateLabel: string,
  rng: SeededRng,
): DailyDevEvent[] {
  const events: DailyDevEvent[] = [];

  for (const p of Object.values(players)) {
    if (!p.teamId || p.rosterStatus === 'retired') continue;
    const team = teams[p.teamId];
    if (!team) continue;

    const medicalLv = team.facilities.medical;
    const trainingLv = team.facilities.training;
    const recBonus = subGradeBonus(p.traits.recovery) * 0.45;

    // 1) Fatigue recovery
    const restDayFactor = p.primaryPos === 'P' && p.lastPitchedDay < seasonDay ? 1.0 : 0.75;
    const recAmount =
      (p.primaryPos === 'P' ? 14 : 6.5) * restDayFactor +
      medicalLv * 1.1 +
      recBonus * 0.4 +
      (team.strategy.teamPractice === 'conditioning' ? 2.5 : 0);
    p.fatigue = clamp(Math.round(p.fatigue - recAmount), 0, 100);

    // 2) Condition Markov transition (bounded -2 .. +2)
    if (rng.chance(0.28)) {
      const r = rng.next();
      let delta = 0;
      if (p.condition === 2) delta = r < 0.45 ? -1 : 0;
      else if (p.condition === -2) delta = r < 0.50 ? 1 : 0;
      else {
        const upBias = p.fatigue > 60 ? -0.10 : 0.02;
        if (r < 0.34 + upBias) delta = 1;
        else if (r < 0.68) delta = -1;
      }
      p.condition = clamp(p.condition + delta, -2, 2) as ConditionLevel;
    }

    // 3) Injury recovery tick
    if (p.injury) {
      const medBoost = medicalLv >= 4 && rng.chance(0.25) ? 2 : 1;
      p.injury.daysRemaining -= medBoost;
      if (p.injury.daysRemaining <= 0) {
        const injName = p.injury.name;
        const sev = p.injury.severity;
        p.injury = null;
        events.push({
          type: 'recovery',
          playerId: p.id,
          teamId: team.id,
          headline: `${team.shortName}・${p.name}が実戦復帰へ`,
          detail: `${injName}（${sev === 'minor' ? '軽傷' : sev === 'moderate' ? '中等症' : '重傷'}）から回復しました。`,
          isIchigun: p.rosterStatus === 'ichigun',
        });
      }
      continue; // injured players don't roll new injury or game XP
    }

    // 4) Daily XP accumulation toward training focus
    const playBonus = p.rosterStatus === 'ichigun' ? 1.25 : 1.0;
    const ageSlope =
      p.age <= 22 ? 1.5 : p.age <= 26 ? 1.15 : p.age <= 30 ? 0.7 : 0.25;
    const pracMult =
      1 +
      (trainingLv - 1) * 0.14 +
      (team.strategy.teamPractice === 'conditioning' ? -0.05 : 0.1);
    const xpGain = 0.26 * playBonus * ageSlope * pracMult;

    if (p.primaryPos === 'P') {
      const focus = p.trainingFocus;
      p.xp.velocity += xpGain * (focus === 'velocity' ? 2.1 : focus === 'auto' ? 0.7 : 0.3);
      p.xp.control += xpGain * (focus === 'control' ? 2.1 : focus === 'auto' ? 1.0 : 0.35);
      p.xp.stamina += xpGain * (focus === 'stamina' ? 2.1 : focus === 'auto' ? 0.9 : 0.35);
      p.xp.breaking += xpGain * (focus === 'breaking' ? 2.1 : focus === 'auto' ? 0.85 : 0.35);

      const applyPitcherXp = (key: 'velocity' | 'control' | 'stamina', maxVal: number, threshold: number) => {
        if (p.xp[key] >= threshold) {
          p.xp[key] -= threshold;
          if (p.pitcher[key] < maxVal) p.pitcher[key] += 1;
        }
      };
      applyPitcherXp('velocity', p.potential.velocity, 36);
      applyPitcherXp('control', p.potential.control, 18);
      applyPitcherXp('stamina', p.potential.stamina, 18);
      if (p.xp.breaking >= 28) {
        p.xp.breaking -= 28;
        const target = p.pitcher.pitches.find((pt) => pt.level < p.potential.breakingMax && pt.level < 7);
        if (target) target.level += 1;
      }
    } else {
      const focus = p.trainingFocus;
      p.xp.contact += xpGain * (focus === 'contact' ? 2.1 : focus === 'auto' ? 1.0 : 0.35);
      p.xp.power += xpGain * (focus === 'power' ? 2.1 : focus === 'auto' ? 1.0 : 0.35);
      p.xp.speed += xpGain * (focus === 'speed' ? 2.1 : focus === 'auto' ? 0.75 : 0.25);
      p.xp.fielding += xpGain * (focus === 'fielding' ? 2.1 : focus === 'auto' ? 0.85 : 0.3);
      p.xp.eye += xpGain * (focus === 'eye' ? 2.1 : focus === 'auto' ? 0.85 : 0.3);

      const applyBatXp = (
        xpKey: 'contact' | 'power' | 'speed' | 'fielding' | 'eye',
        statKey: 'contact' | 'power' | 'speed' | 'fielding' | 'eye',
        threshold: number,
      ) => {
        if (p.xp[xpKey] >= threshold) {
          p.xp[xpKey] -= threshold;
          if (p.batter[statKey] < p.potential[statKey]) {
            p.batter[statKey] += 1;
          }
        }
      };
      applyBatXp('contact', 'contact', 17);
      applyBatXp('power', 'power', 18);
      applyBatXp('speed', 'speed', 22);
      applyBatXp('fielding', 'fielding', 19);
      applyBatXp('eye', 'eye', 19);
    }

    // 5) Injury Roll (only on active players; fatigue and poor injuryRes raise risk; medical Lv lowers risk)
    const isActive1G = p.rosterStatus === 'ichigun';
    const baseDailyInjProb = isActive1G ? 0.0014 : 0.00055;
    const fatigueMult = p.fatigue > 70 ? 2.6 : p.fatigue > 50 ? 1.6 : 1.0;
    const injResMult = 1 - subGradeBonus(p.traits.injuryRes) * 0.055; // A: ~0.5x, G: ~1.5x
    const medMult = 1 - (medicalLv - 1) * 0.11;
    const headFirstMult = p.traits.specials.includes('ヘッスラ') ? 1.15 : 1.0;

    const finalInjProb = clamp(
      baseDailyInjProb * fatigueMult * injResMult * medMult * headFirstMult,
      0.0001,
      0.015,
    );

    if (rng.chance(finalInjProb)) {
      const inj = triggerInjuryForPlayer(p, medicalLv, dateLabel, rng);
      events.push({
        type: 'injury',
        playerId: p.id,
        teamId: team.id,
        headline: `${team.shortName}・${p.name}が「${inj.name}」で離脱`,
        detail: `${inj.severityLabel}（全治約${inj.days}日）${inj.statDropText ? ` / ${inj.statDropText}` : ''}`,
        isIchigun: isActive1G,
      });
      continue;
    }

    // 6) Awakening (覚醒) roll — rare dramatic breakout for young/mid-age players
    if (!p.awakened && p.age >= 19 && p.age <= 28) {
      const awakenProb =
        0.00022 *
        (1 + (trainingLv - 1) * 0.20) *
        (p.age <= 25 ? 1.45 : 0.9) *
        (p.rosterStatus === 'ichigun' ? 1.25 : 1.0);
      if (rng.chance(awakenProb)) {
        const summary = triggerAwakening(p, dateLabel, rng);
        events.push({
          type: 'awakening',
          playerId: p.id,
          teamId: team.id,
          headline: `【覚醒】${team.shortName}・${p.name}が大ブレイクの兆し！`,
          detail: summary,
          isIchigun: isActive1G,
        });
      }
    }
  }

  return events;
}

export function triggerInjuryForPlayer(
  p: Player,
  medicalLv: number,
  dateLabel: string,
  rng: SeededRng,
): { name: string; days: number; severityLabel: string; statDropText: string } {
  const roleMatches = INJURY_CATALOG.filter(
    (c) => c.roleBias === 'all' || (p.primaryPos === 'P' ? c.roleBias === 'pitcher' : c.roleBias === 'batter'),
  );
  // Severity weights: ~68% minor, ~24% moderate, ~8% severe (fatigued players higher severe risk)
  const sevRoll = rng.next() + (p.fatigue > 75 ? 0.08 : 0) - (medicalLv - 1) * 0.025;
  const targetSev: 'minor' | 'moderate' | 'severe' =
    sevRoll < 0.68 ? 'minor' : sevRoll < 0.92 ? 'moderate' : 'severe';

  const pool = roleMatches.filter((c) => c.severity === targetSev);
  const tpl = rng.pick(pool.length > 0 ? pool : roleMatches);

  const rawDays = rng.int(tpl.minDays, tpl.maxDays);
  const days = Math.max(3, Math.round(rawDays * (1 - (medicalLv - 1) * 0.08)));

  let statDropText = '';
  let statPenaltyApplied = false;

  if (tpl.severity === 'severe' || tpl.severity === 'moderate') {
    const rawDrop = rng.int(tpl.statPenaltyMin, tpl.statPenaltyMax);
    const mitigatedDrop = Math.max(0, rawDrop - Math.floor((medicalLv - 1) * 0.9));
    if (mitigatedDrop > 0) {
      statPenaltyApplied = true;
      if (p.primaryPos === 'P') {
        p.pitcher.velocity = clamp(p.pitcher.velocity - Math.ceil(mitigatedDrop * 0.35), 130, 165);
        p.pitcher.control = clamp(p.pitcher.control - mitigatedDrop, 15, 99);
        p.pitcher.stamina = clamp(p.pitcher.stamina - mitigatedDrop, 15, 99);
      } else {
        p.batter.contact = clamp(p.batter.contact - Math.ceil(mitigatedDrop * 0.8), 15, 99);
        p.batter.power = clamp(p.batter.power - Math.ceil(mitigatedDrop * 0.7), 15, 99);
        p.batter.speed = clamp(p.batter.speed - mitigatedDrop, 15, 99);
        p.batter.fielding = clamp(p.batter.fielding - Math.ceil(mitigatedDrop * 0.7), 15, 99);
      }
      statDropText =
        tpl.severity === 'severe'
          ? `大ケガの影響で身体能力が大きく低下 (-${mitigatedDrop})`
          : `感覚の乱れ (-${mitigatedDrop})`;
    }
  }

  p.injury = {
    name: tpl.name,
    severity: tpl.severity,
    daysRemaining: days,
    totalDays: days,
    statPenaltyApplied,
  };
  if (tpl.severity !== 'minor' || days >= 5) {
    p.history.push(`${dateLabel} ${tpl.name}で離脱（全治${days}日）`);
  }

  const severityLabel =
    tpl.severity === 'minor' ? '軽傷' : tpl.severity === 'moderate' ? '中等症' : '重傷';

  return { name: tpl.name, days, severityLabel, statDropText };
}

export function triggerAwakening(
  p: Player,
  dateLabel: string,
  rng: SeededRng,
): string {
  p.awakened = true;
  if (p.primaryPos === 'P') {
    const velBoost = rng.int(2, 5);
    const ctrlBoost = rng.int(10, 16);
    const stamBoost = rng.int(8, 14);
    p.pitcher.velocity = clamp(p.pitcher.velocity + velBoost, 134, 164);
    p.pitcher.control = clamp(p.pitcher.control + ctrlBoost, 20, 98);
    p.pitcher.stamina = clamp(p.pitcher.stamina + stamBoost, 25, 98);
    p.potential.velocity = Math.max(p.potential.velocity, p.pitcher.velocity + 2);
    p.potential.control = Math.max(p.potential.control, p.pitcher.control + 5);
    p.potential.stamina = Math.max(p.potential.stamina, p.pitcher.stamina + 5);
    for (const pitch of p.pitcher.pitches) {
      if (pitch.level < 7 && rng.chance(0.75)) pitch.level = Math.min(7, pitch.level + 1);
    }
    const newTrait = POSITIVE_PITCHER_TRAITS.find((t) => !p.traits.specials.includes(t));
    if (newTrait && rng.chance(0.85)) {
      p.traits.specials.push(newTrait);
    }
    const summary = `球速+${velBoost}km/h、制球+${ctrlBoost}、スタミナ+${stamBoost}${newTrait ? `、${newTrait}習得` : ''}！`;
    p.history.push(`${dateLabel} 覚醒！ (${summary})`);
    return summary;
  } else {
    const conBoost = rng.int(10, 17);
    const powBoost = rng.int(10, 18);
    const spdBoost = rng.int(4, 10);
    const fldBoost = rng.int(5, 11);
    p.batter.contact = clamp(p.batter.contact + conBoost, 20, 98);
    p.batter.power = clamp(p.batter.power + powBoost, 20, 99);
    p.batter.speed = clamp(p.batter.speed + spdBoost, 20, 98);
    p.batter.fielding = clamp(p.batter.fielding + fldBoost, 20, 98);
    p.batter.eye = clamp(p.batter.eye + rng.int(6, 12), 20, 98);
    p.potential.contact = Math.max(p.potential.contact, p.batter.contact + 4);
    p.potential.power = Math.max(p.potential.power, p.batter.power + 4);
    const newTrait = POSITIVE_BATTER_TRAITS.find((t) => !p.traits.specials.includes(t));
    if (newTrait && rng.chance(0.85)) {
      p.traits.specials.push(newTrait);
    }
    const summary = `ミート+${conBoost}、パワー+${powBoost}、走力+${spdBoost}${newTrait ? `、${newTrait}習得` : ''}！`;
    p.history.push(`${dateLabel} 覚醒！ (${summary})`);
    return summary;
  }
}

export function applyOffseasonProgression(
  players: Record<string, Player>,
  teams: Record<string, Team>,
  year: number,
  rng: SeededRng,
): NewsItem[] {
  const news: NewsItem[] = [];

  for (const p of Object.values(players)) {
    if (p.rosterStatus === 'retired') continue;

    p.age += 1;
    p.proYears += 1;
    p.injury = null;
    p.fatigue = 0;

    if (p.rosterStatus === 'mlb') continue;

    // Service years increment if spent meaningful time in 1軍
    if (p.seasonBatting.games >= 35 || p.seasonPitching.games >= 12 || p.seasonPitching.outs >= 90) {
      p.serviceYears += 1;
    }

    const peak = getPeakAgeRange(p.growthType);
    const trainBonus = p.teamId && teams[p.teamId] ? (teams[p.teamId].facilities.training - 1) * 0.45 : 0;

    if (p.age <= peak.start) {
      // Growth phase toward potential
      const growthStep = rng.range(1.2, 4.2) + trainBonus;
      if (p.primaryPos === 'P') {
        p.pitcher.control = clamp(Math.round(p.pitcher.control + Math.min(growthStep, Math.max(0, p.potential.control - p.pitcher.control) * 0.45)), 15, 99);
        p.pitcher.stamina = clamp(Math.round(p.pitcher.stamina + Math.min(growthStep, Math.max(0, p.potential.stamina - p.pitcher.stamina) * 0.45)), 15, 99);
        if (p.pitcher.velocity < p.potential.velocity && rng.chance(0.55)) {
          p.pitcher.velocity = clamp(p.pitcher.velocity + rng.int(1, 2), 130, 165);
        }
      } else {
        p.batter.contact = clamp(Math.round(p.batter.contact + Math.min(growthStep, Math.max(0, p.potential.contact - p.batter.contact) * 0.45)), 15, 99);
        p.batter.power = clamp(Math.round(p.batter.power + Math.min(growthStep, Math.max(0, p.potential.power - p.batter.power) * 0.45)), 15, 99);
        p.batter.eye = clamp(Math.round(p.batter.eye + Math.min(growthStep, Math.max(0, p.potential.eye - p.batter.eye) * 0.45)), 15, 99);
        p.batter.fielding = clamp(Math.round(p.batter.fielding + Math.min(growthStep * 0.8, Math.max(0, p.potential.fielding - p.batter.fielding) * 0.4)), 15, 99);
      }
    } else if (p.age > peak.end) {
      // Aging decline
      const overYears = p.age - peak.end;
      const decline = rng.range(1.2, 3.2) + overYears * 0.75;
      if (p.primaryPos === 'P') {
        if (rng.chance(0.65)) p.pitcher.velocity = clamp(p.pitcher.velocity - rng.int(1, 2), 130, 165);
        p.pitcher.stamina = clamp(Math.round(p.pitcher.stamina - decline * 0.9), 15, 99);
        p.pitcher.control = clamp(Math.round(p.pitcher.control - decline * 0.35), 15, 99);
      } else {
        p.batter.speed = clamp(Math.round(p.batter.speed - decline * 1.15), 15, 99);
        p.batter.power = clamp(Math.round(p.batter.power - decline * 0.75), 15, 99);
        p.batter.contact = clamp(Math.round(p.batter.contact - decline * 0.55), 15, 99);
        p.batter.fielding = clamp(Math.round(p.batter.fielding - decline * 0.65), 15, 99);
      }
    }

    // Spring camp awakening chance (~2-3 young players across league each spring)
    if (!p.awakened && p.teamId && p.age >= 19 && p.age <= 26 && rng.chance(0.014)) {
      const summary = triggerAwakening(p, `${year}年 春季キャンプ`, rng);
      const t = teams[p.teamId];
      news.push({
        id: `news_camp_${year}_${p.id}`,
        year,
        day: 0,
        dateLabel: '春季キャンプ',
        category: 'awakening',
        headline: `【キャンプ覚醒】${t?.shortName ?? ''}・${p.name}が急成長！`,
        detail: summary,
        teamId: p.teamId,
        playerId: p.id,
      });
    }
  }

  return news;
}
