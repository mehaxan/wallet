# Restore

Two ways back: the encrypted nightly **backup** (whole database, all households), or a **full export**
(one household, from **More › Backup and export › Download everything**).

## From a nightly backup

1. Download the file you want from the Drive folder, e.g. `wallet-2026-12-01T2100Z.sql.gz.age`.
2. Decrypt on your own computer with the private key:

   ```sh
   age -d -i wallet-backup.key wallet-2026-12-01T2100Z.sql.gz.age | gunzip > wallet.sql
   ```

3. Create an empty database (a new Railway Postgres, or a new database in the existing one), then load it:

   ```sh
   psql "$NEW_DATABASE_URL" -v ON_ERROR_STOP=1 -f wallet.sql
   ```

4. Point the service's `DATABASE_URL` at it and redeploy. On start the API runs any newer migrations.
5. Open `/api/health`: `status` should be `ok` and `db.migrations` `up-to-date`. Sign in and check the
   latest entries and balances.

Devices keep their own copy and their queue of unsent changes. After a restore to an older point, entries
made after the backup that are still queued on a phone are sent again when it comes online (idempotent ids
make this safe). Anything already synced and not in the backup is lost, so restore from the newest good file.

## Import a full export

The export zip (`json/*.json`, `csv/*.csv`, `manifest.json`) can rebuild one household into an **empty**
database, for example when moving to a new host:

```sh
railway run --service wallet --environment production node main.js migrate
railway run --service wallet --environment production node main.js import --file wallet-export-2026-12-01.zip
```

Passwords and authenticators are not in the export, so every person then needs a reset:

```sh
railway run --service wallet --environment production node main.js reset-owner --email owner@example.com
```

The Owner opens the printed link, sets a new password and authenticator, then resets the Member from
**More › Family**.
