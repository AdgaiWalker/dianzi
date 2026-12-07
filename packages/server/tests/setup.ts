// Test-only default JWT secret so unit and property tests can sign/verify tokens
// while production code in src/lib/auth.ts remains strictly fail-closed when unset.
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = "dianzi-vitest-ephemeral-secret";
}
