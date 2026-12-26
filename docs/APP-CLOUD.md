# Built-in database for customers' apps (stage one, off by default)

The app owner and the people they add sign in with a code sent by email and see one shared set of records. Web apps only. Customers connect nothing.

## Turning it on

1. Create a new Supabase project that holds customers' app data only. Do not use WyberAi's own.
2. In its SQL editor, run `src/lib/app-cloud/schema.sql`.
3. Set these in Vercel, then deploy:
   - `APP_CLOUD_SUPABASE_URL`: the new project's address
   - `APP_CLOUD_SERVICE_KEY`: its service role (secret) key
   - `APP_CLOUD_SECRET`: any random string of 32 characters or more
   - `NEXT_PUBLIC_APP_CLOUD=on`
4. Try it on one of your own apps first: editor, Business, "Built-in database", "Add it to my app", publish.

## Before offering it to customers

- Say in the privacy policy and terms that WyberAi stores the records and email addresses of their apps.
- Deleting a project or an account does not yet delete its records from the new project.
- Visitors who are not signed in keep what they type on their own device only. Bookings from visitors are stage two.
- Changes made by others appear when the app is opened again, not live.
- The storage code on the new project has been tested against a stand-in, not a real Supabase project. Step 4 is its first real run.

## Limits

25 people, 100 saved lists and 5 MB per app; 900 KB per list.
