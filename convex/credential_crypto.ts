import { env } from "./_generated/server";

const CREDENTIAL_PREFIX = "enc:v1:";
const VERSIONED_CREDENTIAL_PREFIX = /^enc:v\d+:/;
const encoder = new TextEncoder();

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function getEncryptionKey(): Promise<CryptoKey> {
  const secret = env.PPPOE_CREDENTIAL_KEY;
  if (typeof secret !== "string" || secret.length < 32) {
    throw new Error("PPPOE_CREDENTIAL_KEY must be at least 32 characters");
  }
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(secret));
  return await crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export function isEncryptedPppoePassword(value: string): boolean {
  return VERSIONED_CREDENTIAL_PREFIX.test(value);
}

export async function encryptPppoePassword(password: string): Promise<string> {
  const key = await getEncryptionKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(password),
  );
  return `${CREDENTIAL_PREFIX}${toBase64(iv)}:${toBase64(new Uint8Array(ciphertext))}`;
}

export async function decryptPppoePassword(
  storedValue: string,
): Promise<{ password: string; needsEncryption: boolean }> {
  if (!storedValue.startsWith(CREDENTIAL_PREFIX)) {
    if (isEncryptedPppoePassword(storedValue)) {
      throw new Error("Unsupported PPPoE credential encryption format");
    }
    return { password: storedValue, needsEncryption: true };
  }

  const [encodedIv, encodedCiphertext, extra] = storedValue
    .slice(CREDENTIAL_PREFIX.length)
    .split(":");
  if (!encodedIv || !encodedCiphertext || extra !== undefined) {
    throw new Error("Invalid encrypted PPPoE credential");
  }

  const key = await getEncryptionKey();
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(encodedIv) },
    key,
    fromBase64(encodedCiphertext),
  );
  return { password: new TextDecoder().decode(plaintext), needsEncryption: false };
}
