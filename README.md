# fahrplan-ccc

[Edit on StackBlitz ⚡️](https://stackblitz.com/edit/fahrplan-c3)

Ionic webapp for the chaos communication congress (CCC) event.

## stack

- angular
- ionic

## tooling

- stackblitz
- local: `nvm use && npm install && npm start` (Node 22, Angular CLI 22, Ionic 9)

## local development

The app is served at http://localhost:4200/ (or http://debian.orb.local:4200/ in this environment) after running `npm start`.

## Sync / Firebase setup

Favorites and friends are local-only by default. Nothing is sent to Firebase
until sync is activated in Settings → Sync.

Firebase project configuration lives in `app/environments/firebase.config.ts`
(public web app config, uses the existing `fahrplan-c3` Firebase project).

One-time setup in the Firebase / Google Cloud console is required:

1. Create a Cloud Firestore database in the `fahrplan-c3` project (choose an
   EU region, e.g. `europe-west1`).
2. Deploy the security rules (or paste `firestore.rules` into the Firestore
   Rules console):

   ```bash
   npx firebase-tools deploy --only firestore:rules --project fahrplan-c3
   ```

The rules allow unauthenticated public reads/writes to
`/profiles/{syncId}` only, with the expected schema and size limits, and
disallow listing profiles. The sync ID is a random share credential; treat any
invite link / sync ID as public.

`DELETE ME` in Settings deletes the Firestore profile and switches the device
back to local-only mode. Local favorites stay on the device.

## history

- 2026-12 update the project for 40c3, update to angular 22 and ionic 9,
  switch sync to opt-in Firebase Firestore with privacy info, invite links,
  DELETE ME and a desktop layout
- 2025-12 update the project for 39c3
- 2024-12 update the project for 38c3
- 2023-12 update the project for 37c3
- 2021-12 update the project for rC3
- 2020-12 update project for rC3
- 2019-12 updating the project for 36c3 and publishing it on github
- 2018-12-25 hacking the first [protoype](https://stackblitz.com/edit/fahrplan-35c3) for 35c3 over night.
