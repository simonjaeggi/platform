# @bottomstearablesesameremover/db

## 0.1.1

### Patch Changes

- 614017b: `rlsRoleSql()` now grants the role on a real Postgres 16+ too. Creating a role makes its creator a member who may not
  switch to it; the migration took that membership for the grant, so `withUser()` failed with "permission denied to set
  role". Databases migrated with the old SQL need it once more in a new migration.

## 0.1.0

### Minor Changes

- First release: `openDb` (node-postgres pool with `attachDatabasePool`, PGlite in development and tests), per-user row-level security (`ownRows`, `rlsRoleSql`, `withUser`) and soft deletes (`softDeleteColumn`, `notDeleted`, `softDelete`, `restore`).
