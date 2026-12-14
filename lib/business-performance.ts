export type PerformanceStatus = "SCHEDULED" | "CONFIRMED" | "CHECKED_IN" | "IN_SERVICE" | "COMPLETED" | "CANCELED" | "NO_SHOW";
export type AppointmentGroup = { barberId: string | null; status: PerformanceStatus; _count: { _all: number } };

export const PERFORMANCE_STATUS_LABELS: Record<PerformanceStatus, string> = {
  SCHEDULED: "Agendados", CONFIRMED: "Confirmados", CHECKED_IN: "Check-in",
  IN_SERVICE: "Em atendimento", COMPLETED: "Concluídos", CANCELED: "Cancelados", NO_SHOW: "Não compareceram",
};

/** Every scheduled appointment belongs to exactly one status. No-show rate excludes
 * canceled and still-open appointments so future reservations do not distort it. */
export function summarizeAppointments(groups: readonly AppointmentGroup[]) {
  const statuses = Object.fromEntries(Object.keys(PERFORMANCE_STATUS_LABELS).map(key => [key, 0])) as Record<PerformanceStatus, number>;
  const people = new Map<string | null, { total: number; completed: number; canceled: number; noShow: number }>();
  let total = 0;
  for (const row of groups) {
    const count = row._count._all;
    statuses[row.status] += count;
    total += count;
    const person = people.get(row.barberId) ?? { total: 0, completed: 0, canceled: 0, noShow: 0 };
    person.total += count;
    if (row.status === "COMPLETED") person.completed += count;
    if (row.status === "CANCELED") person.canceled += count;
    if (row.status === "NO_SHOW") person.noShow += count;
    people.set(row.barberId, person);
  }
  const resolved = statuses.COMPLETED + statuses.NO_SHOW;
  return {
    statuses, total, people,
    attendanceRate: resolved ? 100 * statuses.COMPLETED / resolved : null,
  };
}
