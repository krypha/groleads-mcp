import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { rawRequest, MagileadsError, type Raw } from "./magileads.js";
import type { ToolAccess } from "./tools.js";

const id = z.number().int().positive().safe();
const folderType = z.enum(["ContactList", "Model"])
  .describe("ContactList for contact-list folders; Model for message-template folders, including email. Model folders may also contain other message channels.");
const paging = { page: z.number().int().min(1).max(1_000_000).default(1), per_page: z.number().int().min(1).max(100).default(25) };
const name = z.string().trim().min(1).max(255);
const readHints = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const writeHints = { readOnlyHint: false, destructiveHint: true, openWorldHint: false };
const ok = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] });
const fail = (error: unknown) => ({ ...ok({ error: error instanceof Error ? error.message : "Folder operation failed.",
  ...(error instanceof MagileadsError && error.key ? { code: error.key } : {}) }), isError: true });

function object(value: unknown): Raw {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid folder API response.");
  const data = value as Raw;
  if (data.state === false) throw new Error(`The API refused the folder operation (${String(data.state_message ?? "unknown_error")}).`);
  return data;
}
function summary(folder: Raw): Raw {
  return { id: folder.id, name: typeof folder.name === "string" ? folder.name.slice(0, 255) : null,
    ...(typeof folder.name === "string" && folder.name.length > 255 ? { name_truncated: true } : {}),
    type: folder.type, parent_id: folder.parent_id ?? null,
    number_of_items: folder.number_of_items ?? null, created_on: folder.created_on ?? null };
}
async function readFolder(folderId: number, type: z.infer<typeof folderType>): Promise<Raw> {
  const data = object(await rawRequest("GET", `/folders/${folderId}`));
  const folder = object(data.folder_profile);
  if (folder.id !== folderId || folder.type !== type) throw new Error("The API did not return the requested folder with the expected type. Check list_folders.");
  return folder;
}
async function checkParent(parentId: number, type: z.infer<typeof folderType>): Promise<void> {
  const parent = await readFolder(parentId, type);
  if (parent.parent_id != null && parent.parent_id !== 0) throw new Error("A folder can only be nested under a root folder; sub-subfolders are not supported.");
}

/** These routes are documented in OpenAPI, but absent from the backend OAuth
 * business allowlist. Keep them out of OAuth until that contract is deployed.
 * No password/API-key fallback is allowed for an OAuth connection. */
export function registerFolderTools(register: (access: ToolAccess) => McpServer["registerTool"]): void {
  register({ scope: "mcp:read", nonOAuth: true, routes: ["GET /folders"] })("list_folders", {
    title: "List contact-list or message-template folders",
    description: "List accessible folders by exact folder_type: ContactList for lists, Model for email/message templates. " +
      "Search and paging apply to the complete account folder list, with parent_id for the hierarchy. " +
      "Use a folder ID with get_folder/update_folder or as folder_id when filing a resource. " +
      "Available with an API key or local credentials; OAuth folder routes are not yet in the backend contract.",
    inputSchema: { folder_type: folderType, search: z.string().trim().max(255).optional(), ...paging }, annotations: readHints,
  }, async ({ folder_type, search, page, per_page }) => {
    try {
      const data = object(await rawRequest("GET", "/folders"));
      if (!Array.isArray(data.folders)) throw new Error("The API did not return a folder list.");
      const term = search?.toLocaleLowerCase();
      const folders = (data.folders as Raw[]).filter((folder) => folder && folder.type === folder_type &&
        (!term || String(folder.name ?? "").toLocaleLowerCase().includes(term)));
      const start = (page - 1) * per_page;
      return ok({ folder_type, total: folders.length, page, per_page,
        next_page: start + per_page < folders.length ? page + 1 : null,
        folders: folders.slice(start, start + per_page).map(summary) });
    } catch (error) { return fail(error); }
  });
  register({ scope: "mcp:read", nonOAuth: true, routes: ["GET /folders/{id}"] })("get_folder", {
    title: "Read a folder and list its contents",
    description: "Read a contact-list or message-template folder by ID and expected type. Items are paged compact summaries, " +
      "not full message bodies. Model folders can mix email and other message channels: inspect each item's model_type. " +
      "Use the item's dedicated tools or business endpoints to read/edit its content. API key or local credentials only.",
    inputSchema: { folder_id: id, folder_type: folderType, ...paging }, annotations: readHints,
  }, async ({ folder_id, folder_type, page, per_page }) => {
    try {
      const folder = await readFolder(folder_id, folder_type);
      if (!Array.isArray(folder.items)) throw new Error("The API did not return the folder contents.");
      const start = (page - 1) * per_page;
      return ok({ folder: summary(folder), total_items: folder.items.length, page, per_page,
        next_page: start + per_page < folder.items.length ? page + 1 : null,
        items: (folder.items as Raw[]).slice(start, start + per_page).map((item) => ({
          id: item.id, name: typeof item.name === "string" ? item.name.slice(0, 255) : null,
          model_type: item.model_type ?? null,
        })) });
    } catch (error) { return fail(error); }
  });
  register({ scope: "mcp:write", nonOAuth: true, routes: ["GET /folders/{id}", "POST /folders"] })("create_folder", {
    title: "Create a contact-list or message-template folder",
    description: "Create a folder with explicit name and folder_type (ContactList or Model). Optional parent_id nests it " +
      "under a root folder of the same type. Returns the new folder_id; duplicate names are acceptable. " +
      "No API calls until confirm:true. Executes once, without automatic retry. API key or local credentials only.",
    inputSchema: { folder_type: folderType, name, parent_id: id.nullable().optional(), confirm: z.boolean().optional() }, annotations: writeHints,
  }, async ({ folder_type, name, parent_id, confirm }) => {
    try {
      const body = { name, type: folder_type, ...(parent_id !== undefined ? { parent_id } : {}) };
      if (confirm !== true) return ok({ dry_run: true, would_call: { method: "POST", path: "/folders", body } });
      if (parent_id != null) await checkParent(parent_id, folder_type);
      const data = object(await rawRequest("POST", "/folders", body, false));
      if (data.state !== true || !id.safeParse(data.folder_id).success) throw new Error("The API did not confirm creation with a folder ID. Do not retry automatically; creation may have succeeded.");
      return ok({ executed: true, folder_id: data.folder_id, folder_type, name, parent_id: parent_id ?? null });
    } catch (error) { return fail(error); }
  });
  register({ scope: "mcp:write", nonOAuth: true, routes: ["GET /folders/{id}", "PUT /folders/{id}"] })("update_folder", {
    title: "Rename or move a folder",
    description: "Rename a folder and/or change its parent without modifying its contents or type. Pass parent_id:null " +
      "to move it to the root (sent as parent_id:0). Other fields remain unchanged. A parent must be a root folder " +
      "of the same type. No API calls until confirm:true, then validate the target and execute once. API key or local credentials only.",
    inputSchema: { folder_id: id, folder_type: folderType, name: name.optional(), parent_id: id.nullable().optional(), confirm: z.boolean().optional() }, annotations: writeHints,
  }, async ({ folder_id, folder_type, name, parent_id, confirm }) => {
    try {
      if (name === undefined && parent_id === undefined) throw new Error("Supply name and/or parent_id to update.");
      if (parent_id === folder_id) throw new Error("A folder cannot be its own parent.");
      const path = `/folders/${folder_id}`;
      const body = { ...(name !== undefined ? { name } : {}), ...(parent_id !== undefined ? { parent_id: parent_id ?? 0 } : {}) };
      if (confirm !== true) return ok({ dry_run: true, folder_type, would_call: { method: "PUT", path, body } });
      await readFolder(folder_id, folder_type);
      if (parent_id != null) await checkParent(parent_id, folder_type);
      const data = object(await rawRequest("PUT", path, body, false));
      if (data.state !== true) throw new Error("The API did not confirm the folder update. Do not retry automatically.");
      return ok({ executed: true, folder_id, folder_type, updated_fields: Object.keys(body) });
    } catch (error) { return fail(error); }
  });
}
