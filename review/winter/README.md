# Winter web effects

Implemented on the shared web layout, opt-in with server-only
PRINTLY_SEASONAL_SNOW=1 (default OFF). Passes the same flag to shop/admin login
cards. No production environment, maintenance setting or native release changed.

Preview: /demo/winter. Local development root redirects there; only local
synthetic preview bypasses maintenance, never auth or deployed maintenance.

Features: pointer/touch-responsive layered snowfall, smaller mobile particle
count, remembered off switch, reduced-motion and print styles, sign-in card
rim accumulation. Brush the card rim with a pointer/finger; cleared sections
remain clear for roughly four seconds then transition back over 2.2 seconds.
Controls/credentials are never obscured. The shared switch also hides card snow.
The standalone preview includes a non-functional sample card, not a login form.

Validation: TypeScript passed; 20 focused component/login tests passed; middleware
checks passed in previous snow validation (23 tests including snow). Production
build passed after accumulation changes. Preview server restarted after build to
avoid Next build/dev output collision.

Deployment: not performed. The branch also contains QA-only payment work; don't
promote the entire branch to production as a snow-only update. Apply a reviewed
snow-only release to the actual website, enable the flag, then redeploy. No date
assumption: operator explicitly enables/disables the effect. No automatic expiry
or admin seasonal control has been implemented.

Native app: apps/printly-owner-native-android uses Compose. This web effect cannot
alter installed native screens. No native code, version, APK or admin release
policy was changed. A native implementation and signed APK are required first.
The admin release flow can advertise a real hosted signed release, not inject
new UI into an installed app. Future remote toggles require native support to be
included in an installed release first; never claim they exist in the current APK.
