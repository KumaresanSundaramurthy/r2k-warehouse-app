# R2K One (React Native / Expo)

Native Android companion for R2K One (unified mobile app).

Talks directly to the NestJS API (`r2k-enterprises-services`); no PHP in the loop.

## Screens

| Tab / route | What it does | API |
|---|---|---|
| `login` | Sign in with the ERP username & password (same accounts as web) | `POST /api/auth/login` |
| Stock | Search, All/Low/Out/In-stock filters, stats bar, infinite list, colour-coded quantities | `GET /api/inventory/getPageDetails`, `GET /api/inventory/getStats` |
| Item detail (`product/[uid]`) | Variant stock list + **Stock in / Stock out** entry (qty, unit price, note; date = today) | `GET /api/inventory/getVariantStock`, `POST /api/inventory/stockIn|stockOut` |
| Moves | Recent stock movement timeline, infinite scroll | `GET /api/inventory/timeline/getPageDetails` |
| Account | Who/what org am I, session info, sign out | `GET /api/auth/session` |

Auth: Bearer JWT stored in the device keystore via `expo-secure-store`. Any
`401` drops the token and returns to the login screen. The API's new
`GET /api/auth/session` endpoint (added alongside this app) gives the app the
`orgId / userId / branchId` context the web app gets server-side.

## Run it on your phone (development)

1. **Start the ERP API** (must be reachable from the phone):
   ```
   cd ..\r2k-enterprises-services
   npm run dev
   ```
2. **Confirm the API address** in `src/lib/config.ts` — it is currently
   `http://192.168.1.8:5000/` (this PC's Wi-Fi LAN IP). If the IP changes, update it there.
   Allow the port through Windows Firewall for private networks if the phone can't connect:
   ```
   New-NetFirewallRule -DisplayName "R2K API 5000" -Direction Inbound -LocalPort 5000 -Protocol TCP -Action Allow -Profile Private
   ```
3. **Start Metro**:
   ```
   npm start
   ```
4. On the phone (same Wi-Fi): install **Expo Go** from the Play Store, open it,
   scan the QR code in the terminal (or enter the `exp://192.168.1.8:8081` URL).
5. Sign in with your normal ERP credentials.

> Requires Node ≥ 22.13. Switch with `nvm use 22.24.0` if your shell is on 20.

## Release build (no Android SDK needed on this PC)

```
npm install -g eas-cli
eas login                 # free account at expo.dev
eas build -p android --profile preview   # APK  (install directly on phones)
eas build -p android                     # AAB  (Play Store)
```

The old Play listing is a PWA wrapper (`com.onrender.r2k_stage.twa`); this app
ships fresh under `com.r2k.one`.

## Notes / next steps

- Two-step login (OTP) orgs: v1 uses the direct password route; OTP support is a
  follow-up if enabled for an org.
- `LOGIN_EXPIRE_SECS` on the API must be reachable for the session slide
  (`POST /api/auth/login/refresh`) — already wired for the web app.
- Serial numbers are fetched per item via the existing inventory endpoints.
