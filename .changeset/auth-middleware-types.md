---
"@bottomstearablesesameremover/auth": patch
---

`session()`, `requireUser()` and `bearer()` accept the app's own Hono env type, so they can be called from inside an app's middleware (`requireUser<AppEnv>()`).
