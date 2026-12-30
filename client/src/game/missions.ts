// Textos de una misión a partir de sus datos. Los comparten el tablón (React) y el
// seguimiento en vuelo (canvas).
import { i18nt } from "../i18n.js";

export interface Mission {
  id: string; type: string; faction: string; tier: number; need: number; have: number;
  credits: number; rep: number; xp: number;
  item?: string; zone?: string; from?: string; to?: string; target?: string; x?: number; y?: number;
  story?: number;
}

function vars(m: Mission): Record<string, unknown> {
  return {
    n: m.need,
    item: m.item ? i18nt(`ore.${m.item}`) : "",
    zone: m.zone ? i18nt(`zone.${m.zone}`) : "",
    to: m.to ? i18nt(`station.${m.to}`) : "",
    target: m.target ?? "",
  };
}

// `lang` no se usa dentro: obliga a React a recalcular el texto al cambiar de idioma.
export const missionTitle = (m: Mission, _lang?: string): string => i18nt(`mission.${m.type}.title`, vars(m));
export const chapterTitle = (m: Mission, _lang?: string): string => i18nt(`story.${m.story}.title`);
export const chapterText = (m: Mission, _lang?: string): string => i18nt(`story.${m.story}.text`);
export const missionDesc = (m: Mission, _lang?: string): string => i18nt(`mission.${m.type}.desc`, vars(m));

// Qué toca hacer ahora: progreso, o dónde se cobra si ya está.
export function missionStatus(m: Mission, have: number): string {
  if (m.type === "haul") return i18nt("mission.takeTo", vars(m));
  return have >= m.need ? i18nt("mission.collect") : `${have} / ${m.need}`;
}
