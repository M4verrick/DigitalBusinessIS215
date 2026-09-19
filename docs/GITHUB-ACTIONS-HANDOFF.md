# Codex handoff — DigitalBusinessIS215 / Kimage

## Decision: CI and gated internal mobile builds
Reviewed 2026-09-19: root inventory, package.json and eas.json. Default branch is **Main**, case-sensitive. Expo 52 / React Native 0.76.7, camera/face-detection native dependencies, checked-in android/ and TypeScript are present. Scripts contain start/android/ios/web but no tests. EAS uses remote app versions, internal development/preview profiles and production autoIncrement. No Actions directory was found.

Actions can validate/build this app; it is not a new backend-hosting requirement. No public website, paid EAS run, app-store submission or signing change is authorized.

## Codex tasks
1. Record Main SHA. Read package-lock, app/native configuration and EAS project identity; select verified compatible Node/Java/EAS versions. Do not blindly run prebuild over checked-in android/ or upgrade native modules to make CI easier. Record baseline compatibility failures.
2. Add credential-free PR/Main CI with pinned actions, read-only permissions, bounded timeout and cancellable concurrency. Use npm ci and actual project checks; establish meaningful TypeScript/lint/offline tests where absent. Do not call nonexistent npm test/build scripts.
3. Test camera/face functionality with synthetic fixtures and native mocks, without personal photographs, production APIs or device permissions on a hosted runner. Validate the supported Android build/export path, not an assumed static web export. Cache keys must include native/toolchain/lockfile identity.
4. Design a manual-only EAS preview release bound to the exact reviewed Main SHA. Owner must approve EAS account/project/plan/cost and existing signing before activation. Runtime camera modules may require a native development client; an Expo web/dev-server check alone is insufficient.
5. Keep EXPO_TOKEN and signing credentials confined to the approved job; no secrets on PRs or in logs/artifacts. Preserve application ID, runtime version and remote version state. Serialize releases to avoid competing autoIncrement operations. No production profile, Submit or OTA channel promotion by default; no replacement signing key creation.

## Acceptance / handback
Run actual CI tests and native/bundle checks, actionlint and artifact secret inventory. Add negative tests for wrong branch case, missing project, wrong SHA/profile, duplicate version and accidental production submission. Report a local build separately from an EAS result and actual device validation.

Deliver CI/test changes, a gated preview workflow or inactive template, and an owner setup checklist. Confirm environment reviewer support on the actual GitHub plan and keep explicit operator approval otherwise. Leave this branch unmerged; no live dispatch, cloud build charges, store submission or production change.

References: https://docs.expo.dev/build/building-on-ci/
