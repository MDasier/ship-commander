// Historia principal: capítulos que se encargan de uno en uno, siempre en el mismo orden.
// Usan los mismos tipos de misión que el tablón; los textos son story.N.* en el cliente.

const CHAPTERS: Array<{ contact: string; mission: Partial<Mission> }> = [
  { contact: "mara", mission: { type: "deliver", faction: "deepcore", item: "ferrite", need: 10, credits: 600 } },
  { contact: "renn", mission: { type: "hunt", faction: "watch", zone: "rift", need: 2, credits: 900 } },
  { contact: "wick", mission: { type: "explore", faction: "drifters", need: 1, credits: 1000 } },
  { contact: "wick", mission: { type: "salvage", faction: "drifters", item: "scrap", need: 8, credits: 1600 } },
  { contact: "renn", mission: { type: "bounty", faction: "watch", zone: "rift", target: "Kess Varr", need: 1, credits: 2500, x: 14200, y: 4200 } },
  { contact: "renn", mission: { type: "boss", faction: "watch", zone: "veil", target: "Varga the Hollow", need: 1, credits: 8000 } },
];

// Capítulo que toca, listo para mostrar o aceptar. null si está en curso o ya acabó.
function nextChapter(p: Player): { contact: string; mission: Mission } | null {
  const prof = p.online!, n = prof.story;
  if (n >= CHAPTERS.length || prof.missions.some(m => m.story != null)) return null;
  const { contact, mission } = CHAPTERS[n];
  return {
    contact,
    mission: { id: `story-${n}`, tier: 2, have: 0, rep: 50, xp: 150 + n * 60, story: n, ...mission } as Mission,
  };
}

module.exports = { CHAPTERS, nextChapter };
