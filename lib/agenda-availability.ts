import {unitHours} from "./unit-hours";
import type {ErpWorkspace} from "./erp-workspace";
import type { AgendaBlock } from "./erp-workspace";
import { agendaDateKey, agendaMinutes, isAgendaDate } from "./agenda";

export function parseAgendaInput(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) || !isAgendaDate(value.slice(0, 10))) return null;
  const hours = Number(value.slice(11, 13)), minutes = Number(value.slice(14, 16));
  if (hours > 23 || minutes > 59) return null;
  return new Date(`${value}:00-03:00`);
}
/** Accepts global branch closure ("*") as well as individual professional breaks. */
export function hasAgendaBlock(
  blocks: AgendaBlock[],
  barberId: string,
  start: Date,
  end: Date,
  unitId?: string,
) {
  return blocks.some(b =>
    b.status !== "OPEN" &&
    (b.barberId === barberId || (b.barberId === "*" && Boolean(unitId) && b.unitId === unitId)) &&
    new Date(b.startsAt) < end &&
    new Date(b.endsAt) > start
  );
}
export function withinAgendaHours(start: Date, end: Date, open: number, close: number) {
  const last = new Date(end.getTime() - 1);
  return start < end && agendaDateKey(start) === agendaDateKey(last) && agendaMinutes(start) >= Math.round(open * 60) && agendaMinutes(last) < Math.round(close * 60);
}

export function withinUnitHours(workspace:ErpWorkspace,unitId:string,start:Date,end:Date){const h=unitHours(workspace,unitId);return withinAgendaHours(start,end,h.openMinute/60,h.closeMinute/60);}
