// Forma de los datos de la estación que envía el servidor (server/online/station.ts).
import type { Mission } from "../../game/missions";
import type { ShipMeta } from "../ds";

export type Levels = Record<string, number>;
export type ShipModule = { id: string; kind: string; tier: number; ship?: string; lost?: boolean };
export type Profile = {
  modules: ShipModule[];
  credits: number; owned: string[]; upgrades: Record<string, Levels>; lost: Record<string, Levels>;
  cargo: Record<string, number>; rep: Record<string, number>; level: number; xp: number; talents: Levels;
  story: number; logs: number[];
  missions: Mission[]; board: { offers: Mission[] } | null;
};
export type StationInfo = {
  seats: number;
  crew: { id: string; name: string }[];
  pilot: { name: string; shipType: string } | null;
  boardable: { id: string; name: string; shipType: string; free: number }[];
  missions: { id: string; have: number; claimable: boolean }[];
  wanted: { id: string; name: string; zone: string; n: number }[];
  wings: { id: string; name: string; role: string; shipType: string }[];
  hire: { roles: string[]; price: number; max: number };
  group: { id: string; name: string }[];
  invite: string | null;
  pilots: { id: string; name: string; level: number }[];
  story: { next: { contact: string; mission: Mission } | null; total: number };
  logs: number;
  points: number; respec: number; repair: number; recover: number;
  modules: { slots: number; bonus: number[]; sell: number[] };
  shop: Record<string, { stock: number; unit: number; some: number; someCost: number; max: number; maxCost: number }>;
  refinery: {
    max: number;
    jobs: { id: string; zone: string; item: string; n: number; left: number; total: number }[];
    quotes: Record<string, Record<string, { out: number; fee: number; seconds: number }>>;
  };
  cargoValue: Record<string, number>; sources: Record<string, string[]>; ships: Record<string, number>; upgrades: Record<string, number>;
};
// Estación → mercancía → precio actual para este piloto.
export type Market = Record<string, Record<string, { price: number; hot?: boolean; history?: number[] }>>;
export type OnlineShip = ShipMeta & { cargo?: number };
export type Pilot = {
  shipType: string; hp: number; maxHp: number; maxShield?: number; cargoMax?: number;
  online?: Profile; station?: StationInfo | null; market?: Market;
};
export type Talent = { tree: string; step: number; max: number; gate: number };
export type Catalog = {
  ores: Record<string, { price: number; refined?: boolean; trade?: boolean; illegal?: boolean }>;
  upgrades: Record<string, { price: number; max: number; step: number; ships?: string[] }>;
  factions: Record<string, { contact: string; perk: number }>;
  ranks: number[]; talents: Record<string, Talent>; maxLevel: number; xpToNext: number[];
};
export type TabProps = {
  me: Pilot; prof: Profile; info: StationInfo; catalog: Catalog; ships: Record<string, OnlineShip>;
  market: Market; zone: string;
};

export const money = (n: number) => `${Math.round(n).toLocaleString()} cr`;
export const rankOf = (ranks: number[], rep: number) => ranks.filter((r) => rep >= r).length - 1;
