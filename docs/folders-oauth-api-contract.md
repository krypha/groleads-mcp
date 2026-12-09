# Dossiers de listes et de modèles : ouverture OAuth à faire côté API

Le MCP ajoute `list_folders`, `get_folder`, `create_folder`, `update_folder`.
Ils utilisent les routes OpenAPI existantes et les types du front v5 :
`ContactList` pour les listes, `Model` pour les modèles de messages (dont email).
Un dossier `Model` peut contenir plusieurs canaux ; il n'est pas exclusivement email.

Ces routes sont absentes du contrat OAuth livré dans ce dépôt. Les quatre outils
sont donc disponibles **par clé API ou en stdio**, masqués/refusés pour OAuth.
Aucun jeton OAuth entrant n'est envoyé directement à ces routes et aucun compte
par défaut ni clé API ne remplace une connexion OAuth.

## À autoriser côté API

| Méthode | Route | Middleware OAuth |
| --- | --- | --- |
| GET | `/folders` | `mcp.oauth.scope:read` |
| GET | `/folders/{folder_id}` | `mcp.oauth.scope:read` |
| POST | `/folders` | `mcp.oauth.scope:write` |
| PUT | `/folders/{folder_id}` | `mcp.oauth.scope:write` |

Conserver les contrôles existants de propriété, partage et permissions sur le
dossier, ses éléments et le parent éventuel. Utiliser le compte actif du jeton API
échangé, y compris en délégation. Le besoin MCP porte sur `ContactList` et `Model`,
pas sur les dossiers d'administration ou d'autres modules. Aucune route DELETE
n'est demandée. Les refus métier doivent rester distincts d'un jeton invalide.

Contrats de réponse existants à conserver :

- `GET /folders` : `{ state:true, folders:[{id,name,type,parent_id,number_of_items,created_on}] }`.
  Le MCP filtre par type et effectue recherche/pagination en mémoire, car la liste
  API contient tous les types.
- `GET /folders/{id}` : `{ state:true, folder_profile:{id,name,type,parent_id,items:[...]} }`.
- `POST /folders` : corps `{ name, type, parent_id? }`, réponse `201 { state:true, folder_id }`.
- `PUT /folders/{id}` : corps partiel `{ name?, parent_id? }`, réponse `{ state:true }`.
  `parent_id:0` retire le parent ; le MCP transforme son entrée `parent_id:null` en `0`.

## Après déploiement API

1. Fournir le contrat OAuth confirmé pour ces quatre routes et tester avec un vrai
   jeton API issu du Token Exchange, sur le compte initial puis un compte switché.
2. Ajouter ces quatre opérations à `docs/oauth-business-routes.json` et à la table
   de `docs/oauth-server.md`, puis régénérer le catalogue (`bun run gen:endpoints`).
3. Retirer `nonOAuth:true` des quatre outils dans `src/folder-tools.ts`.
   Lecture : `mcp:read`. Création/modification : `mcp:read mcp:write`, puisque la
   validation des dossiers parents/cibles utilise aussi un GET.
4. Adapter les tests de catalogue/scopes et vérifier la garde `account_revision`
   sur les écritures d'un compte switché. Le wrapper central est déjà utilisé.
5. Tester une création, un renommage et une lecture réels avec OAuth avant de
   déclarer la fonctionnalité disponible dans ChatGPT/Claude. Rafraîchir ensuite
   leur catalogue d'outils ; aucun changement de variable n'est prévu.
