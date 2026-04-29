# UI and UX Debugging

Circle uses two UI automation surfaces:

- Mobile: Maestro against iOS Simulator, Android Emulator, or a physical device.
- Admin web: Playwright against the Next.js admin app.

## Mobile

Install Maestro once on a development machine:

```sh
curl -fsSL "https://get.maestro.mobile.dev" | bash
export PATH="$PATH":"$HOME/.maestro/bin"
```

The repo wrapper resolves the development app id automatically:

- iOS development: `com.nmc.circle.dev`
- Android development: `com.nmc.circle.dev`
- QA: `com.nmc.circle.qa`
- Production: `com.nmc.circle`

Override when needed:

```sh
MAESTRO_APP_ID=com.nmc.circle.dev pnpm e2e:mobile:ios
MAESTRO_PLATFORM=android MAESTRO_APP_ID=com.nmc.circle.dev pnpm e2e:mobile
```

Run the local stack and mobile app before running flows:

```sh
pnpm dev:stack:ios
pnpm e2e:mobile:ios
```

Focused mobile flows:

```sh
pnpm e2e:mobile:feed
pnpm e2e:mobile:record
pnpm e2e:mobile:studio
```

Maestro artifacts are written to `test-results/maestro`.

## Admin Web

Run all admin browser smoke checks:

```sh
pnpm e2e:web
```

Useful debugging modes:

```sh
pnpm e2e:web:headed
pnpm e2e:web:ui
```

Playwright starts `@circle/admin` automatically unless
`CIRCLE_E2E_USE_EXISTING_SERVER=1` is set. Artifacts are written to
`test-results/playwright` and the HTML report to `test-results/playwright-report`.

## Selector Contract

Use stable technical selectors for controls that are dynamic, icon-only, or
localized:

- React Native: `testID="screen.feed"`, `testID="tab.record"`.
- Web/admin: `data-testid="admin.sign-in.submit"`.

Prefer user-visible text for static copy checks. Use `testID` for navigation,
buttons, status panels, upload cards, and icon-only controls.

Core mobile IDs:

- `screen.feed`
- `screen.record`
- `screen.uploads`
- `screen.upload-detail`
- `screen.notifications`
- `screen.profile`
- `screen.settings`
- `tab.feed`
- `tab.record`
- `tab.profile`
- `record.shutter`
- `record.open-uploads`
- `profile.open-settings`

Core admin IDs:

- `admin.sign-in.page`
- `admin.sign-in.email`
- `admin.sign-in.submit`
- `admin.shell`
- `admin.nav`
- `admin.moderation.page`
- `admin.moderation.queue`
