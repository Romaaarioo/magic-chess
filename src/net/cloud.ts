import type { ProgressData } from '../core/progress';
import { normalizeProgress } from '../core/progress';

/**
 * Облачное сохранение прогресса и партий без собственного сервера.
 *
 * Снимок шифруется AES-GCM ключом, выведенным из кода синхронизации,
 * и публикуется как retained-сообщение в публичном MQTT-брокере HiveMQ.
 * Код синхронизации знает только пользователь; в топик попадает лишь хэш кода.
 * Это не полноценный аккаунт и не база данных: брокер может очистить retained-
 * сообщения, поэтому в интерфейсе доступны резервное копирование и импорт JSON.
 */
export const CLOUD_BROKER = 'wss://broker.hivemq.com:8884/mqtt';
const TOPIC_PREFIX = 'magic-chess/v1/cloud/';
const CLOUD_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CLOUD_CODE_LENGTH = 20;
const LOAD_TIMEOUT_MS = 3200;
const SAVE_TIMEOUT_MS = 7000;
const CONNECT_TIMEOUT_MS = 8000;

export function generateCloudCode(): string {
  const bytes = new Uint8Array(CLOUD_CODE_LENGTH);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let code = '';
  for (let i = 0; i < bytes.length; i++) {
    code += CLOUD_CODE_ALPHABET[bytes[i] % CLOUD_CODE_ALPHABET.length];
  }
  return code;
}

export function normalizeCloudCode(input: string): string {
  const cleaned = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.length !== CLOUD_CODE_LENGTH) return '';
  for (const char of cleaned) {
    if (!CLOUD_CODE_ALPHABET.includes(char)) return '';
  }
  return cleaned;
}

export function formatCloudCode(code: string): string {
  const normalized = normalizeCloudCode(code) || code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return normalized.replace(/(.{4})/g, '$1-').replace(/-$/, '');
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function toHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, '0');
  return hex;
}

interface CloudCrypto {
  topic: string;
  key: CryptoKey;
}

async function deriveCloud(code: string): Promise<CloudCrypto> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('cloud-crypto-unavailable');
  }
  const encoder = new TextEncoder();
  const [topicDigest, keyDigest] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(`magic-chess-cloud-topic:v1:${code}`)),
    crypto.subtle.digest('SHA-256', encoder.encode(`magic-chess-cloud-key:v1:${code}`)),
  ]);
  const topic = TOPIC_PREFIX + toHex(new Uint8Array(topicDigest).slice(0, 16));
  const key = await crypto.subtle.importKey('raw', keyDigest, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
  return { topic, key };
}

async function encryptProgress(code: string, progress: ProgressData): Promise<{ topic: string; payload: string }> {
  const { topic, key } = await deriveCloud(code);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(progress));
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plain as unknown as BufferSource,
  );
  return {
    topic,
    payload: JSON.stringify({
      v: 1,
      iv: bytesToBase64Url(iv),
      data: bytesToBase64Url(new Uint8Array(cipher)),
    }),
  };
}

async function decryptProgress(code: string, payload: string): Promise<ProgressData> {
  let envelope: unknown;
  try {
    envelope = JSON.parse(payload);
  } catch {
    throw new Error('cloud-corrupt');
  }
  if (!envelope || typeof envelope !== 'object') throw new Error('cloud-corrupt');
  const record = envelope as { v?: unknown; iv?: unknown; data?: unknown };
  if (record.v !== 1 || typeof record.iv !== 'string' || typeof record.data !== 'string') {
    throw new Error('cloud-corrupt');
  }
  try {
    const { key } = await deriveCloud(code);
    const iv = base64UrlToBytes(record.iv) as unknown as BufferSource;
    const cipher = base64UrlToBytes(record.data);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      cipher as unknown as BufferSource,
    );
    return normalizeProgress(JSON.parse(new TextDecoder().decode(plain)));
  } catch {
    throw new Error('cloud-corrupt');
  }
}

type MqttModule = typeof import('mqtt');
type MqttClient = import('mqtt').MqttClient;

function randomClientId(): string {
  const alphabet = '0123456789abcdefghijklmnopqrstuvwxyz';
  let id = 'mcc';
  for (let i = 0; i < 18; i++) id += alphabet[Math.floor(Math.random() * alphabet.length)];
  return id;
}

async function connectCloud(): Promise<MqttClient> {
  let mqtt: MqttModule;
  try {
    mqtt = (await import('mqtt')) as unknown as MqttModule;
  } catch {
    throw new Error('cloud-unavailable');
  }
  return new Promise<MqttClient>((resolve, reject) => {
    let settled = false;
    const client = mqtt.connect(CLOUD_BROKER, {
      clientId: randomClientId(),
      clean: true,
      keepalive: 20,
      reconnectPeriod: 0,
      connectTimeout: 6000,
      protocolVersion: 4,
      resubscribe: false,
    });
    const timer = window.setTimeout(() => finishError(new Error('cloud-unavailable')), CONNECT_TIMEOUT_MS);

    function cleanup(): void {
      window.clearTimeout(timer);
      client.removeListener('connect', onConnect);
      client.removeListener('error', onError);
      client.removeListener('close', onClose);
    }

    function finishError(error: Error): void {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        client.end(true);
      } catch {
        // ignore
      }
      reject(error);
    }

    function onConnect(): void {
      if (settled) return;
      settled = true;
      cleanup();
      client.on('error', () => undefined);
      resolve(client);
    }

    function onError(): void {
      finishError(new Error('cloud-unavailable'));
    }

    function onClose(): void {
      finishError(new Error('cloud-unavailable'));
    }

    client.once('connect', onConnect);
    client.once('error', onError);
    client.once('close', onClose);
  });
}

function endClient(client: MqttClient): void {
  try {
    client.end(true);
  } catch {
    // Соединение уже закрыто.
  }
}

/** Загружает последний опубликованный снимок. null — сохранения по коду ещё нет. */
export async function cloudLoad(code: string): Promise<ProgressData | null> {
  const normalized = normalizeCloudCode(code);
  if (!normalized) throw new Error('cloud-bad-code');
  const { topic } = await deriveCloud(normalized);
  const client = await connectCloud();
  try {
    const payload = await new Promise<string | null>((resolve, reject) => {
      let settled = false;
      const finish = (value: string | null, error?: Error): void => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        client.removeListener('message', onMessage);
        if (error) reject(error);
        else resolve(value);
      };
      const timer = window.setTimeout(() => finish(null), LOAD_TIMEOUT_MS);
      const onMessage = (receivedTopic: string, message: { toString(): string }): void => {
        if (receivedTopic === topic) finish(message.toString());
      };
      client.on('message', onMessage);
      client.subscribe(topic, { qos: 1 }, (error) => {
        if (error) finish(null, new Error('cloud-unavailable'));
      });
    });
    if (!payload) return null;
    return await decryptProgress(normalized, payload);
  } finally {
    endClient(client);
  }
}

/** Публикует зашифрованный снимок прогресса как retained-сообщение. */
export async function cloudSave(code: string, progress: ProgressData): Promise<void> {
  const normalized = normalizeCloudCode(code);
  if (!normalized) throw new Error('cloud-bad-code');
  const { topic, payload } = await encryptProgress(normalized, progress);
  const client = await connectCloud();
  try {
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const timer = window.setTimeout(() => finish(new Error('cloud-unavailable')), SAVE_TIMEOUT_MS);
      function finish(error?: Error): void {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (error) reject(error);
        else resolve();
      }
      client.publish(topic, payload, { qos: 1, retain: true }, (error) => {
        finish(error ? new Error('cloud-unavailable') : undefined);
      });
    });
  } finally {
    endClient(client);
  }
}

/** Удаляет облачный снимок (публикует пустое retained-сообщение). */
export async function cloudDelete(code: string): Promise<void> {
  const normalized = normalizeCloudCode(code);
  if (!normalized) return;
  const { topic } = await deriveCloud(normalized);
  const client = await connectCloud();
  try {
    await new Promise<void>((resolve) => {
      let settled = false;
      const timer = window.setTimeout(() => finish(), SAVE_TIMEOUT_MS);
      function finish(): void {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve();
      }
      client.publish(topic, '', { qos: 1, retain: true }, () => finish());
    });
  } finally {
    endClient(client);
  }
}
