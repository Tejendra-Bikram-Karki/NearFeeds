import { describe, expect, it } from 'vitest';
import { base32Decode, base32Encode, hotp, otpauthUri, verifyTotp } from './totp';

// RFC 6238 appendix B test secret ("12345678901234567890", SHA-1).
const RFC_SECRET = base32Encode(Buffer.from('12345678901234567890'));

describe('TOTP', () => {
  it('round-trips base32', () => {
    const bytes = Buffer.from([0, 1, 2, 250, 255, 7, 99]);
    expect(base32Decode(base32Encode(bytes))).toEqual(bytes);
  });

  it('matches the RFC 6238 test vectors (8 digits)', () => {
    expect(hotp(RFC_SECRET, 59n / 30n, 8)).toBe('94287082');
    expect(hotp(RFC_SECRET, 1111111109n / 30n, 8)).toBe('07081804');
    expect(hotp(RFC_SECRET, 20000000000n / 30n, 8)).toBe('65353130');
  });

  it('accepts one step of drift and refuses replays', () => {
    const at = 1_800_000_000_000;
    const step = BigInt(Math.floor(at / 30_000));
    const previous = hotp(RFC_SECRET, step - 1n);
    expect(verifyTotp(RFC_SECRET, previous, { atMs: at })).toBe(step - 1n);
    expect(verifyTotp(RFC_SECRET, previous, { atMs: at, lastUsedStep: step - 1n })).toBeNull();
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step - 3n), { atMs: at })).toBeNull();
  });

  it('builds an otpauth URI for authenticator apps', () => {
    expect(otpauthUri('ABC', 'asha@example.com')).toBe(
      'otpauth://totp/NearFeeds%3Aasha%40example.com?secret=ABC&issuer=NearFeeds&algorithm=SHA1&digits=6&period=30',
    );
  });
});
