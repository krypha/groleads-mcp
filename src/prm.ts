import type { FilterNode, Raw } from "./magileads.js";

// Display labels used by the v5 board. The wire values remain API status keys.
const SYSTEM_LABELS: Record<string, { fr: string; en: string }> = {
  opener: { fr: "Ouvreurs", en: "Openers" },
  clicker: { fr: "Cliqueurs", en: "Clickers" },
  answerer: { fr: "Répondeurs", en: "Repliers" },
  to_call: { fr: "À rappeler", en: "To call back" },
  out_of_office: { fr: "Absents", en: "Out of office" },
};

export type PrmColumn = {
  key: string;
  name: string;
  labels: { fr: string; en: string };
  status: string | null;
  custom_status_id: number | null;
  visible: boolean;
  filter: FilterNode;
};

export function prmColumns(defaults: Raw[], custom: Raw[]): PrmColumn[] {
  const excludeCustom = custom.some((row) => row.visible !== false);
  const system = defaults.map((row): PrmColumn => {
    const status = String(row.status);
    const values = [{ field_name: "status", type: "equals", value: status }];
    if (excludeCustom) values.push({ field_name: "custom_status", type: "does_not_exist", value: "" });
    return {
      key: `status:${status}`, name: status, labels: SYSTEM_LABELS[status] ?? { fr: status, en: status },
      status, custom_status_id: null, visible: row.visible !== false, filter: { mode: "and", values },
    };
  });
  return [...system, ...custom.map((row): PrmColumn => ({
    key: `custom:${row.id}`, name: String(row.name), labels: { fr: String(row.name), en: String(row.name) },
    status: null, custom_status_id: Number(row.id), visible: row.visible !== false,
    filter: { mode: "and", values: [{ field_name: "custom_status", type: "equals", value: String(row.id) }] },
  }))];
}

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}

export function resolvePrmColumn(value: string, columns: PrmColumn[]): PrmColumn {
  const key = normalize(value);
  const exact = columns.find((column) => normalize(column.key) === key);
  if (exact) return exact;
  const matches = columns.filter((column) => [column.name, column.labels.fr, column.labels.en,
    column.custom_status_id === null ? "" : String(column.custom_status_id)].some((name) => normalize(name) === key));
  if (matches.length !== 1) {
    throw new Error(matches.length
      ? `Ambiguous PRM column '${value}'. Use a column_key from list_prm_statuses.`
      : `Unknown PRM column '${value}'. Use list_prm_statuses to discover column keys and labels.`);
  }
  return matches[0];
}

/** Filter the complete history before paging so tracking events cannot hide replies. */
export function prmReplies(history: unknown): { entry: Raw; history_index: number }[] {
  if (!Array.isArray(history)) throw new Error("The API did not return the contact's history.");
  return history.flatMap((entry, history_index) => {
    if (!entry || typeof entry !== "object" || entry.history_type !== "reply") return [];
    return [{ entry: entry as Raw, history_index }];
  }).sort((a, b) => {
    const first = typeof a.entry.date === "string" ? Date.parse(a.entry.date) : NaN;
    const second = typeof b.entry.date === "string" ? Date.parse(b.entry.date) : NaN;
    if (Number.isFinite(first) && Number.isFinite(second) && first !== second) return second - first;
    if (Number.isFinite(first) !== Number.isFinite(second)) return Number.isFinite(first) ? -1 : 1;
    return b.history_index - a.history_index;
  });
}
