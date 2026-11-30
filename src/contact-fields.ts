import type { DataField } from "./magileads.js";

export function assertWritableDataFields(ids: number[], fields: DataField[]): void {
  for (const id of new Set(ids)) {
    const field = fields.find((item) => item.id === id);
    if (!field) throw new Error(`Unknown or inaccessible data field ${id}. Read list_contact_fields before editing.`);
    if (field.readonly === true) {
      throw new Error(`Data field '${field.identifier}' (${id}) is read-only. Its contact value cannot be edited or imported manually.`);
    }
  }
}

/** Fields changed by the generic contact-property routes. Filters are read-only inputs. */
export function contactWriteFieldIds(method: string, path: string, body: unknown): number[] {
  const base = path.split("?")[0];
  const bulkSet = method === "PUT" && base.match(/^\/contact-lists\/\d+\/datafields\/(\d+)\/bulk-set$/);
  if (bulkSet) return [Number(bulkSet[1])];
  const propertyWrite = (method === "PUT" && /^\/(?:contact-lists\/\d+\/contacts\/\d+|prm\/contact\/\d+)$/.test(base)) ||
    (method === "POST" && /^\/(?:contact-lists\/\d+\/contact|prm\/contacts(?:\/user\/\d+)?)$/.test(base));
  if (!propertyWrite) return [];
  const data = typeof body === "string" ? JSON.parse(body) : body;
  if (!data || typeof data !== "object" || !Object.hasOwn(data, "properties")) return [];
  const properties = (data as { properties?: unknown }).properties;
  if (properties === null) return [];
  if (!Array.isArray(properties)) throw new Error("Contact properties must be an array.");
  return properties.map((property) => {
    const raw = property?.data_field_id;
    if (typeof raw !== "number" && (typeof raw !== "string" || !/^[1-9]\d*$/.test(raw))) {
      throw new Error("Every contact property requires a positive data_field_id.");
    }
    const id = Number(raw);
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Every contact property requires a positive data_field_id.");
    return id;
  });
}
