# Isolated test deployment

> Historical settings-only rollout below. Superseded by [ACTIVATION-STATUS.md](ACTIVATION-STATUS.md): QA checkout is now enabled, the remaining SQL is installed, and authenticated recovery has returned HTTP 200. Production remains unchanged.

User authorized deployment to the existing test version only.

- Source commit pushed: `b77d59e9793157205fb0c62e57d0c8fb161fa6d2`.
- Project: `printly-native-test` (`prj_wP9dOsgFjQjhHGYcAiC5qGA7bQD1`).
- Test URL: https://printly-native-test.vercel.app
- Supabase test database: `rahfmpsdbwbktlobntkm`.
- Deployment requested: `dpl_Bvka1oJiaC7XE7Ebszb72RHFheqZ`; verified READY / PROMOTED with the test alias assigned. Hosted compilation, type checking and static generation passed.
- Initial deployment `dpl_CjLSTGDdRQd9XRG8wh2mno1bXEzn` canceled before promotion to include the newly provisioned test-only settings environment.

## Installed / configured

The `merchant_test_credentials` migration created encrypted credential storage in the test database only. Verified RLS on, no anon/authenticated SELECT, service-role INSERT allowed, service-role UPDATE denied, and no saved account credentials yet.

A cryptographically random server-only encryption key was provisioned in the test project's encrypted environment. No key value is stored in the repository. Server and client merchant settings flags are enabled only in the test project.

## Deliberately not activated

`PRINTLY_MERCHANT_RAZORPAY_TEST_CHECKOUT=0`. One existing legacy customer test payment is pending; it was not canceled, altered, or rebound. No pending legacy subscription payment was present. Existing test account credentials were not read, rotated, or copied into merchant settings.

The remaining optional merchant checkout/base SQL and auto-print migrations 0051/0052 were not installed by this deployment step. No recovery scheduler was installed, and no merchant-account checkout, provider capture or physical print was exercised. Do not enable merchant checkout until all remaining installation prerequisites and the legacy pending reservation are reconciled. Owners/admin can first configure their test credentials and signed webhook URLs using the new settings screens.

The actual website's Vercel project, database, domains, environment and current deployment were not modified.
