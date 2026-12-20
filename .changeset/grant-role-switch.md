---
"@bottomstearablesesameremover/db": patch
---

`rlsRoleSql()` now grants the role on a real Postgres 16+ too. Creating a role makes its creator a member who may not
switch to it; the migration took that membership for the grant, so `withUser()` failed with "permission denied to set
role". Databases migrated with the old SQL need it once more in a new migration.
