# Backups

Every night at 03:00 Asia/Dhaka (21:00 UTC) the API runs `pg_dump`, gzips it, encrypts it with
[age](https://age-encryption.org) to a public key, and uploads it to a Google Drive folder. It keeps the
newest 30 daily files and the first file of each of the last 12 months (NFR-BKP-1). The Owner sees the last
runs in **More › Backup and export**, and can start one with **Back up now**.

The private key never touches the server. Without it a backup can't be read, so keep it somewhere safe
outside the server and the Drive account (a password manager plus one printed copy).

## One-time setup

1. Make a key pair on your own computer:

   ```sh
   age-keygen -o wallet-backup.key
   # prints: Public key: age1...
   ```

   Store `wallet-backup.key` in the password manager. Set `BACKUP_AGE_RECIPIENT` to the `age1...` public key.

2. Google Drive (OAuth, no service account needed):
   - In Google Cloud console, create a project, enable the **Google Drive API**, and create an OAuth client
     of type **Desktop app**. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
   - Get a refresh token with the `https://www.googleapis.com/auth/drive.file` scope, for example with the
     [OAuth Playground](https://developers.google.com/oauthplayground) ("Use your own OAuth credentials").
     Set `GOOGLE_REFRESH_TOKEN`.
   - Create a folder in Drive for the backups and copy its id from the URL. Set `GOOGLE_DRIVE_FOLDER_ID`.

3. In Railway set those five variables on the **production** service, redeploy, then run one backup:

   ```sh
   railway run --service wallet --environment production node main.js backup
   ```

   Check that a `wallet-YYYY-MM-DDTHHMMZ.sql.gz.age` file appears in the folder.

## Checking

- **More › Backup and export** shows the last runs with status and size.
- A failed run is logged as `Backup failed: …` in the Railway logs and shows as failed in the app.
- Test a restore every few months into a throwaway local database (see [restore.md](restore.md)). A backup you never restored is a guess.
