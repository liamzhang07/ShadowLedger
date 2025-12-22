const encoder = new TextEncoder();
const decoder = new TextDecoder();

const VERSION_PREFIX = "v1";

const toBase64 = (bytes: Uint8Array): string => {
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary);
};

const fromBase64 = (value: string): Uint8Array => {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
};

const hexToBytes = (hex: string): Uint8Array => {
  const normalized = hex.toLowerCase().replace(/^0x/, "");
  if (normalized.length !== 40) {
    throw new Error("Access key must be a 20-byte address.");
  }

  const bytes = new Uint8Array(normalized.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = parseInt(normalized.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
};

const deriveKey = async (address: string): Promise<CryptoKey> => {
  const keyMaterial = await crypto.subtle.digest("SHA-256", hexToBytes(address));
  return crypto.subtle.importKey("raw", keyMaterial, "AES-GCM", false, ["encrypt", "decrypt"]);
};

export const generateRandomAddress = (): string => {
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  return `0x${Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")}`;
};

export const encryptTextWithAddress = async (address: string, text: string): Promise<string> => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(address);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(text),
  );

  return `${VERSION_PREFIX}:${toBase64(iv)}:${toBase64(new Uint8Array(ciphertext))}`;
};

export const decryptTextWithAddress = async (address: string, payload: string): Promise<string> => {
  if (!payload) {
    return "";
  }

  const [version, ivPart, dataPart] = payload.split(":");
  if (version !== VERSION_PREFIX || !ivPart || !dataPart) {
    throw new Error("Encrypted payload format is invalid.");
  }

  const key = await deriveKey(address);
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(ivPart) },
    key,
    fromBase64(dataPart),
  );
  return decoder.decode(plaintext);
};
