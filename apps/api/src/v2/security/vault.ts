import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export interface EnvelopeEncryptedData {
  encrypted_payload: string;
  wrapped_dek: string;
  iv: string;
  auth_tag: string;
  kms_key_id: string;
}

export interface KmsProvider {
  readonly keyId: string;
  isAvailable(): boolean;
  wrapKey(dek: Buffer): string;
  unwrapKey(wrappedDek: string): Buffer;
}

/**
 * Envelope Encryption KMS provider backed by external KMS_MASTER_KEY env secret.
 * Supports explicit availability toggling in tests (ADM-05) so unavailability
 * halts secret decryption cleanly without any plaintext fallback.
 */
export class ExternalKekKmsProvider implements KmsProvider {
  readonly keyId: string;
  private kek: Buffer;
  private available: boolean;

  constructor(masterKeyMaterial: string, keyId = 'kms-kek-v1') {
    if (!masterKeyMaterial || masterKeyMaterial.length < 16) {
      throw new Error('KMS_MASTER_KEY must be at least 16 characters.');
    }
    this.keyId = keyId;
    this.kek = createHash('sha256').update(masterKeyMaterial).digest();
    this.available = true;
  }

  setAvailable(next: boolean): void {
    this.available = next;
  }

  isAvailable(): boolean {
    return this.available;
  }

  wrapKey(dek: Buffer): string {
    if (!this.available) {
      throw new Error('KMS_UNAVAILABLE: External key manager is unavailable.');
    }
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.kek, iv);
    const enc = Buffer.concat([cipher.update(dek), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${iv.toString('base64')}.${tag.toString('base64')}.${enc.toString('base64')}`;
  }

  unwrapKey(wrappedDek: string): Buffer {
    if (!this.available) {
      throw new Error('KMS_UNAVAILABLE: External key manager is unavailable.');
    }
    const parts = wrappedDek.split('.');
    if (parts.length !== 3) {
      throw new Error('KMS_INVALID_ENVELOPE: Wrapped DEK is malformed.');
    }
    const iv = Buffer.from(parts[0], 'base64');
    const tag = Buffer.from(parts[1], 'base64');
    const enc = Buffer.from(parts[2], 'base64');
    const decipher = createDecipheriv('aes-256-gcm', this.kek, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(enc), decipher.final()]);
  }
}

export class SecretVault {
  constructor(private readonly kms: KmsProvider) {}

  get kmsKeyId(): string {
    return this.kms.keyId;
  }

  isKmsAvailable(): boolean {
    return this.kms.isAvailable();
  }

  encryptJson(payload: Record<string, string>): EnvelopeEncryptedData {
    const dek = randomBytes(32);
    const wrapped_dek = this.kms.wrapKey(dek);
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', dek, iv);
    const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
    const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const authTag = cipher.getAuthTag();

    return {
      encrypted_payload: encrypted.toString('base64'),
      wrapped_dek,
      iv: iv.toString('base64'),
      auth_tag: authTag.toString('base64'),
      kms_key_id: this.kms.keyId,
    };
  }

  decryptJson(data: EnvelopeEncryptedData): Record<string, string> {
    const dek = this.kms.unwrapKey(data.wrapped_dek);
    const decipher = createDecipheriv('aes-256-gcm', dek, Buffer.from(data.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(data.auth_tag, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(data.encrypted_payload, 'base64')),
      decipher.final(),
    ]);
    return JSON.parse(decrypted.toString('utf8')) as Record<string, string>;
  }

  encryptString(plaintext: string): string {
    const env = this.encryptJson({ v: plaintext });
    return JSON.stringify(env);
  }

  decryptString(serialized: string): string {
    const env = JSON.parse(serialized) as EnvelopeEncryptedData;
    return this.decryptJson(env).v;
  }
}
