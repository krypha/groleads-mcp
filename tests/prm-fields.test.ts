import { expect, test } from "bun:test";
import { prmColumns, resolvePrmColumn, prmReplies } from "../src/prm.js";
import { assertWritableDataFields, contactWriteFieldIds } from "../src/contact-fields.js";

test("v5 columns resolve translated labels and exclude custom assignments only when visible", () => {
  const defaults = [{ status: "opener" }, { status: "to_call" }];
  const columns = prmColumns(defaults, [{ id: 42, name: "À qualifier", visible: true }]);
  expect(resolvePrmColumn("Ouvreurs", columns).filter).toEqual({ mode: "and", values: [
    { field_name: "status", type: "equals", value: "opener" },
    { field_name: "custom_status", type: "does_not_exist", value: "" },
  ] });
  expect(resolvePrmColumn("a qualifier", columns).filter.values).toEqual([
    { field_name: "custom_status", type: "equals", value: "42" },
  ]);
  expect(resolvePrmColumn("To call back", columns).key).toBe("status:to_call");
  for (const custom of [[], [{ id: 42, name: "Hidden", visible: false }]]) {
    expect(prmColumns(defaults, custom)[0].filter.values).toHaveLength(1);
  }
  const collision = prmColumns(defaults, [{ id: 42, name: "Ouvreurs" }]);
  expect(() => resolvePrmColumn("Ouvreurs", collision)).toThrow("Ambiguous");
  expect(resolvePrmColumn("custom:42", collision).custom_status_id).toBe(42);
  expect(() => resolvePrmColumn("missing", columns)).toThrow("Unknown");
});

test("replies are selected from the complete history, excluding sent messages and events", () => {
  const events = Array.from({ length: 60 }, (_, id) => ({ id, history_type: "event" }));
  expect(prmReplies([...events, { id: 62, history_type: "reply", date: "2026-11-29", reply: "older" },
    { id: 63, history_type: "reply", date: "2026-11-30", reply: "latest" },
    { id: 64, history_type: "sent", message: "outbound" }]).map(({ entry }) => entry.id)).toEqual([63, 62]);
  expect(() => prmReplies(null)).toThrow("history");
});

test("contact-value checks reject computed and unknown fields but allow editable fields", () => {
  const fields = [{ id: 1, identifier: "email", name: "Email", readonly: false },
    { id: 2, identifier: "email_status", name: "Status", readonly: true, write_permission: true }];
  expect(() => assertWritableDataFields([1], fields)).not.toThrow();
  expect(() => assertWritableDataFields([2], fields)).toThrow("read-only");
  expect(() => assertWritableDataFields([999], fields)).toThrow("Unknown");
  for (const [method, path] of [["PUT", "/contact-lists/42/contacts/81"], ["PUT", "/prm/contact/81"],
    ["POST", "/prm/contacts"], ["POST", "/prm/contacts/user/7"], ["POST", "/contact-lists/42/contact"]]) {
    expect(contactWriteFieldIds(method, path, { properties: [{ data_field_id: "2", value: "valid" }] })).toEqual([2]);
    expect(() => contactWriteFieldIds(method, path, { properties: [{ data_field_id: true }] })).toThrow();
  }
  expect(contactWriteFieldIds("PUT", "/contact-lists/42/datafields/2/bulk-set?x=1", {})).toEqual([2]);
  expect(contactWriteFieldIds("PUT", "/data-fields/2", { name: "Field definition" })).toEqual([]);
  expect(contactWriteFieldIds("GET", "/prm/contacts", { properties: [{ data_field_id: 2 }] })).toEqual([]);
  expect(contactWriteFieldIds("PUT", "/prm/contact/81", { status: "opener" })).toEqual([]);
});
