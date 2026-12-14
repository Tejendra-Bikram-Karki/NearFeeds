import { Injectable, type OnModuleInit } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';

/**
 * Argon2id with the OWASP-recommended parameters (19 MiB, 2 passes, 1 lane).
 * Encoded hashes carry their parameters, so they can be raised later and
 * old hashes still verify.
 */
// 2 = Argon2id (the package exports a const enum, which isolatedModules cannot read).
const OPTIONS = { algorithm: 2, memoryCost: 19_456, timeCost: 2, parallelism: 1 };

@Injectable()
export class PasswordService implements OnModuleInit {
  private dummyHash = '';

  async onModuleInit(): Promise<void> {
    this.dummyHash = await hash('nearfeeds-dummy-password', OPTIONS);
  }

  hash(password: string): Promise<string> {
    return hash(password, OPTIONS);
  }

  async verify(encoded: string | null | undefined, password: string): Promise<boolean> {
    // Unknown accounts still pay for one verification, so timing does not
    // reveal which emails or phones are registered.
    if (!encoded) {
      await verify(this.dummyHash, password).catch(() => false);
      return false;
    }
    return verify(encoded, password).catch(() => false);
  }
}
