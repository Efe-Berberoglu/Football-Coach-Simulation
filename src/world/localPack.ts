/**
 * Local data packs (M4.5). A pack renames leagues, cups, clubs and head coaches in a newly
 * generated world. Packs live only on the user's own PC (the `yerel/` folder is git-ignored and
 * never copied to the public repository); the public game ships with fictional names only.
 *
 * Clubs are matched by country code and tier, strongest first: the pack's first club for a
 * league takes the generated club with the highest reputation, and so on.
 */
import type { Club, GameState } from '../core/types';
import { clubAbbr } from './names';

export interface LocalPackLeague {
  /** Country code, as on Nation.code (e.g. ENG). */
  nation: string;
  tier: number;
  name: string;
  shortName?: string;
}

export interface LocalPackClub {
  name: string;
  shortName?: string;
  /** Three letters A-Z; ignored when already used. */
  abbr?: string;
  colors?: { primary: string; secondary: string };
  manager?: string;
  stadium?: string;
  city?: string;
}

export interface LocalPack {
  leagues?: LocalPackLeague[];
  cups?: { nation: string; name: string; shortName?: string }[];
  /** Clubs per league, strongest first. */
  clubs?: { nation: string; tier: number; clubs: LocalPackClub[] }[];
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const ABBR = /^[A-Z]{3}$/;

/** Applies a pack to a freshly generated world. Unknown countries, tiers and bad values are skipped. */
export function applyLocalPack(state: GameState, pack: LocalPack): { leagues: number; clubs: number } {
  const nationByCode = new Map(Object.values(state.nations).filter((n) => n.code).map((n) => [n.code!, n.id]));
  const comps = Object.values(state.competitions);
  const league = (nation: string, tier: number) => {
    const id = nationByCode.get(nation);
    return comps.find((c) => c.type === 'league' && c.nationId === id && c.tier === tier);
  };
  let leagues = 0;
  let clubs = 0;

  for (const l of pack.leagues ?? []) {
    const comp = league(l.nation, l.tier);
    if (!comp || !l.name.trim()) continue;
    comp.name = l.name.trim();
    if (l.shortName?.trim()) comp.shortName = l.shortName.trim();
    leagues++;
  }
  for (const c of pack.cups ?? []) {
    const id = nationByCode.get(c.nation);
    const cup = comps.find((x) => x.type === 'cup' && x.nationId === id);
    if (!cup || !c.name.trim()) continue;
    cup.name = c.name.trim();
    if (c.shortName?.trim()) cup.shortName = c.shortName.trim();
  }

  const usedAbbrs = new Set(Object.values(state.clubs).map((c) => c.abbr));
  for (const group of pack.clubs ?? []) {
    const comp = league(group.nation, group.tier);
    if (!comp) continue;
    const ranked: Club[] = comp.clubIds
      .map((id) => state.clubs[id])
      .filter((c): c is Club => c !== undefined)
      .sort((a, b) => b.reputation - a.reputation || (a.id < b.id ? -1 : 1));
    group.clubs.forEach((entry, i) => {
      const club = ranked[i];
      if (!club || !entry.name.trim()) return;
      club.name = entry.name.trim();
      club.shortName = entry.shortName?.trim() || club.name;
      usedAbbrs.delete(club.abbr);
      if (entry.abbr && ABBR.test(entry.abbr) && !usedAbbrs.has(entry.abbr)) {
        club.abbr = entry.abbr;
        usedAbbrs.add(entry.abbr);
      } else {
        club.abbr = clubAbbr(club.name, usedAbbrs);
      }
      if (entry.colors && HEX.test(entry.colors.primary) && HEX.test(entry.colors.secondary)) club.colors = { ...entry.colors };
      if (entry.manager?.trim()) club.managerName = entry.manager.trim();
      if (entry.stadium?.trim()) club.stadium = { ...club.stadium, name: entry.stadium.trim() };
      if (entry.city?.trim()) club.city = entry.city.trim();
      clubs++;
    });
  }
  return { leagues, clubs };
}
