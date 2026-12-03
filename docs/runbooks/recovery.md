# Account recovery

There is no email in the app, so recovery is done by people (FR-SEC-5).

| Situation | What to do |
| --- | --- |
| Member lost their phone or authenticator | The Owner opens **More › Family**, taps the Member, **Reset**. All the Member's sessions end. Send them the one-time link (valid 24 hours) in person or by message. They set a new password and add the authenticator again. |
| Member forgot their password | Same as above. |
| Owner lost the authenticator but has a backup code | Sign in with the password, choose **Use a backup code**, then **More › Security › Replace authenticator**. Make new backup codes afterwards. |
| Owner lost everything | On the server: `railway run --service wallet --environment production node main.js reset-owner --email <owner email>`. It signs the Owner out everywhere and prints a one-time link (24 hours) to set a new password and authenticator. |
| A phone was stolen | From another signed-in device: **More › Security › Sign out** next to that device (or **Sign out all other devices**). The Owner can also reset the person. Then change the password. |
| Too many wrong passwords | The account locks for 15 minutes after 10 failures; wait, or reset as above. |

After any reset, check **More › Activity log** for changes you don't recognise.

## First Owner

The first household and Owner can only be created with the `SETUP_TOKEN` environment variable
(**Set up** on the sign-in screen). Once setup is done the endpoint closes for good. Remove `SETUP_TOKEN`
from the environment afterwards.
