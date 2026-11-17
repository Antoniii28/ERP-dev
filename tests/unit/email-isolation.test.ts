import { afterEach, expect, it, vi } from 'vitest';
vi.mock('../../apps/api/src/config/index.js', () => ({
  env: { NODE_ENV: 'test', RESEND_API_KEY: 'synthetic-test-key' },
}));
afterEach(() => vi.unstubAllGlobals());
it('does not contact a mail provider in test mode even when a key is configured', async () => {
  const request = vi.fn(() => {
    throw new Error('External delivery forbidden');
  });
  vi.stubGlobal('fetch', request);
  const { sendPasswordResetEmail } = await import('../../apps/api/src/services/emailService.js');
  await sendPasswordResetEmail({
    to: 'synthetic@e2e.invalid',
    name: 'Synthetic',
    resetUrl: 'http://localhost/reset',
  });
  expect(request).not.toHaveBeenCalled();
});
