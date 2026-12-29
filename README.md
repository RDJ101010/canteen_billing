# Canteen Billing

Room-wise food billing for the hospital canteen. Several people can use it at once (phone or laptop); every change shows who made it. Prints on a Bluetooth receipt printer.

## Put it online (free, same as the ledger)
1. Create a NEW GitHub repository (e.g. `canteen-billing`) and upload everything in this folder (keep the folders `netlify` and `src`).
2. In Netlify: Add new project -> Import from GitHub -> pick that repo. Build settings are read from `netlify.toml`.
3. Site configuration -> Environment variables, add:
   - `SESSION_SECRET` = any long random text (keeps logins safe)
   - `SIGNUP_CODE` = a code you choose (staff need it to create their login)
4. Redeploy. Each staff member opens the site, taps "Create login", enters name, password and the team code.
5. Chrome on Android / laptop: Menu tab -> add items and prices. More tab -> bill header -> Connect printer -> Test print.

After everyone has a login you can remove `SIGNUP_CODE` (sign-up closes).
