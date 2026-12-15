import type { MqttClient } from 'mqtt';
import {
  generateRoomCode,
  normalizeRoomCode,
  parseNetMessage,
  ROOM_ALPHABET,
  ROOM_CODE_LENGTH,
  type NetMessage,
} from './protocol';

/**
 * Сетевой транспорт для игры с другом.
 *
 * Игра статическая (GitHub Pages), поэтому сервер приложений не используется:
 * оба клиента подключаются по MQTT-over-WebSocket к публичному брокеру
 * (EMQX, резерв — HiveMQ) и обмениваются ходами через комнату-топик.
 * Это работает за любым NAT и на iPhone, в отличие от STUN-only WebRTC.
 */
export const ONLINE_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];

const TOPIC_PREFIX = 'magic-chess/v1/';
const JOIN_RETRY_MS = 1500;
const JOIN_TIMEOUT_MS = 20_000;
const CLIENT_ID_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

export type OnlineRole = 'host' | 'guest';
export type PeerLeftReason = 'leave' | 'disconnect' | 'connection';

export interface OnlineSessionEvents {
  /** Хост получил запрос на вход — можно отправлять init. */
  onPeerJoined?: () => void;
  onMessage?: (message: NetMessage) => void;
  onPeerLeft?: (reason: PeerLeftReason) => void;
  onError?: (message: string) => void;
}

type SessionState = 'new' | 'connecting' | 'waiting' | 'joining' | 'connected' | 'closed';

interface MqttModule {
  connect: typeof import('mqtt').connect;
}

function randomClientId(): string {
  const bytes = new Uint8Array(18);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let id = 'mc';
  for (let i = 0; i < bytes.length; i++) {
    id += CLIENT_ID_ALPHABET[bytes[i] % CLIENT_ID_ALPHABET.length];
  }
  return id;
}

export class OnlineSession {
  readonly role: OnlineRole;
  readonly roomCode: string;
  readonly clientId: string;
  private readonly topic: string;
  private readonly events: OnlineSessionEvents;
  private state: SessionState = 'new';
  private peerId: string | null = null;
  private client: MqttClient | null = null;
  private joinTimer: number | null = null;
  private joinTimeout: number | null = null;

  constructor(role: OnlineRole, events: OnlineSessionEvents, roomCode = '') {
    this.role = role;
    this.events = events;
    this.roomCode = role === 'host' ? generateRoomCode(ROOM_CODE_LENGTH) : normalizeRoomCode(roomCode);
    if (!this.roomCode) throw new Error('Некорректный код комнаты');
    this.clientId = randomClientId();
    this.topic = `${TOPIC_PREFIX}${this.roomCode.toLowerCase()}`;
  }

  get connected(): boolean {
    return this.state === 'connected';
  }

  get isClosed(): boolean {
    return this.state === 'closed';
  }

  get peerConnected(): boolean {
    return Boolean(this.peerId);
  }

  /** Создаёт комнату и ждёт соперника. Возвращает код комнаты. */
  async startHost(): Promise<string> {
    if (this.state !== 'new') throw new Error('Сессия уже запущена');
    this.state = 'connecting';
    await this.connectAndSubscribe();
    if ((this.state as SessionState) === 'closed') throw new Error('Сессия закрыта');
    this.state = 'waiting';
    return this.roomCode;
  }

  /** Подключается к комнате и начинает периодически отправлять запрос на вход. */
  async startGuest(): Promise<void> {
    if (this.state !== 'new') throw new Error('Сессия уже запущена');
    this.state = 'connecting';
    await this.connectAndSubscribe();
    if ((this.state as SessionState) === 'closed') throw new Error('Сессия закрыта');
    this.state = 'joining';

    const sendJoin = (): void => {
      if (this.state === 'joining') this.publish({ t: 'join' }, { qos: 1 });
    };
    sendJoin();
    this.joinTimer = window.setInterval(sendJoin, JOIN_RETRY_MS);
    this.joinTimeout = window.setTimeout(() => {
      if (this.state !== 'joining') return;
      this.failBeforeConnect('Не удалось войти в комнату. Проверьте код и попробуйте ещё раз.');
    }, JOIN_TIMEOUT_MS);
  }

  /** Отправляет игровое сообщение сопернику. */
  send(message: NetMessage, qos: 0 | 1 = 0): boolean {
    if (this.state !== 'connected' || !this.client) return false;
    return this.publish(message, { qos });
  }

  /** Закрывает сессию. С notify=true соперник получит сообщение о выходе. */
  close(options: { notify?: boolean } = {}): void {
    const notify = Boolean(options.notify);
    const hadPeer = Boolean(this.peerId) && this.state === 'connected';
    const client = this.client;
    this.clearJoinTimers();
    this.state = 'closed';
    this.peerId = null;
    this.client = null;
    if (!client) return;

    if (notify && hadPeer) {
      let finished = false;
      const finish = (): void => {
        if (finished) return;
        finished = true;
        try {
          client.end(true);
        } catch {
          // Соединение уже закрыто.
        }
      };
      try {
        client.publish(
          this.topic,
          JSON.stringify({ t: 'leave', sender: this.clientId, role: this.role, reason: 'leave' }),
          { qos: 1 },
          () => window.setTimeout(finish, 80),
        );
      } catch {
        finish();
      }
      window.setTimeout(finish, 1000);
    } else {
      try {
        client.end(true);
      } catch {
        // Соединение уже закрыто.
      }
    }
  }

  private async connectAndSubscribe(): Promise<void> {
    let client: MqttClient;
    try {
      client = await this.openBroker();
    } catch {
      this.state = 'closed';
      throw new Error('broker-unreachable');
    }

    if (this.state === 'closed') {
      try {
        client.end(true);
      } catch {
        // ignore
      }
      throw new Error('closed');
    }
    this.client = client;

    client.on('message', (topic, payload) => {
      if (topic === this.topic) this.handleIncoming(payload.toString());
    });
    client.on('error', () => this.handleTransportClosed());
    client.on('close', () => this.handleTransportClosed());

    try {
      await this.subscribe();
    } catch {
      this.handleTransportClosed();
      throw new Error('broker-unreachable');
    }
  }

  private async openBroker(): Promise<MqttClient> {
    let mqtt: MqttModule;
    try {
      mqtt = (await import('mqtt')) as unknown as MqttModule;
    } catch {
      throw new Error('broker-unreachable');
    }
    for (const url of ONLINE_BROKERS) {
      try {
        return await this.tryBroker(mqtt, url);
      } catch {
        // Пробуем резервный брокер.
      }
    }
    throw new Error('broker-unreachable');
  }

  private tryBroker(mqtt: MqttModule, url: string): Promise<MqttClient> {
    return new Promise<MqttClient>((resolve, reject) => {
      let settled = false;
      let client: MqttClient;
      try {
        client = mqtt.connect(url, {
          clientId: this.clientId,
          clean: true,
          keepalive: 25,
          reconnectPeriod: 0,
          connectTimeout: 6000,
          protocolVersion: 4,
          resubscribe: false,
          will: {
            topic: this.topic,
            payload: JSON.stringify({
              t: 'leave',
              sender: this.clientId,
              role: this.role,
              reason: 'disconnect',
            }),
            qos: 0,
            retain: false,
          },
        });
      } catch (error) {
        reject(error);
        return;
      }

      function cleanup(): void {
        window.clearTimeout(timer);
        client.removeListener('connect', onConnect);
        client.removeListener('error', onError);
        client.removeListener('close', onClose);
      }

      function fail(error: Error): void {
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
        // Защита от необработанного события error в микрозадаче до подписки обработчиков.
        client.on('error', () => undefined);
        resolve(client);
      }

      function onError(): void {
        fail(new Error('broker-error'));
      }

      function onClose(): void {
        fail(new Error('broker-closed'));
      }

      const timer = window.setTimeout(() => fail(new Error('broker-timeout')), 7500);
      client.once('connect', onConnect);
      client.once('error', onError);
      client.once('close', onClose);
    });
  }

  private subscribe(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const client = this.client;
      if (!client) {
        reject(new Error('no-client'));
        return;
      }
      let settled = false;
      const timer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error('subscribe-timeout'));
      }, 7000);
      client.subscribe(this.topic, { qos: 0 }, (error) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (error) reject(error);
        else resolve();
      });
    });
  }

  private publish(payload: Record<string, unknown>, options: { qos?: 0 | 1 } = {}): boolean {
    const client = this.client;
    if (!client) return false;
    try {
      client.publish(
        this.topic,
        JSON.stringify({ ...payload, sender: this.clientId, role: this.role }),
        { qos: options.qos ?? 0, retain: false },
      );
      return true;
    } catch {
      return false;
    }
  }

  private handleIncoming(text: string): void {
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      return;
    }
    if (!raw || typeof raw !== 'object') return;
    const record = raw as Record<string, unknown>;
    // Важно: поле sender — служебное. Поле from в сообщении о ходе занято клеткой.
    const sender = record.sender;
    if (typeof sender !== 'string' || sender === this.clientId) return;

    const type = record.t;
    if (type === 'join') {
      this.handleJoin(sender);
      return;
    }
    if (type === 'busy') {
      if (this.role === 'guest' && record.to === this.clientId) {
        this.failBeforeConnect('Комната уже занята. Попросите друга создать новую комнату.');
      }
      return;
    }
    if (type === 'leave') {
      if (this.state === 'connected' && sender === this.peerId) {
        this.handlePeerLeft(sender, record.reason === 'disconnect' ? 'disconnect' : 'leave');
      }
      return;
    }

    const message = parseNetMessage(raw);
    if (!message) return;

    if (this.state === 'connected') {
      if (sender === this.peerId) this.events.onMessage?.(message);
      return;
    }

    if (this.role === 'guest' && this.state === 'joining' && message.t === 'init') {
      this.peerId = sender;
      this.state = 'connected';
      this.clearJoinTimers();
      this.events.onMessage?.(message);
    }
  }

  private handleJoin(from: string): void {
    if (this.role !== 'host') return;
    if (this.state === 'waiting') {
      this.peerId = from;
      this.state = 'connected';
      this.events.onPeerJoined?.();
      return;
    }
    if (this.state === 'connected' && from !== this.peerId) {
      this.publish({ t: 'busy', to: from });
    }
  }

  private handlePeerLeft(from: string, reason: PeerLeftReason): void {
    if (this.peerId !== from || this.state !== 'connected') return;
    this.state = 'closed';
    this.peerId = null;
    this.clearJoinTimers();
    const client = this.client;
    this.client = null;
    try {
      client?.end(true);
    } catch {
      // ignore
    }
    this.events.onPeerLeft?.(reason);
  }

  private handleTransportClosed(): void {
    if (this.state === 'closed' || this.state === 'new') return;
    const previousState = this.state;
    const hadPeer = Boolean(this.peerId);
    this.state = 'closed';
    this.clearJoinTimers();
    const client = this.client;
    this.client = null;
    this.peerId = null;
    try {
      client?.end(true);
    } catch {
      // ignore
    }
    if (previousState === 'connected' && hadPeer) {
      this.events.onPeerLeft?.('connection');
    } else {
      this.events.onError?.('Связь с сервером комнат потеряна. Проверьте интернет и попробуйте ещё раз.');
    }
  }

  private failBeforeConnect(message: string): void {
    if (this.state === 'closed') return;
    this.state = 'closed';
    this.clearJoinTimers();
    const client = this.client;
    this.client = null;
    this.peerId = null;
    try {
      client?.end(true);
    } catch {
      // ignore
    }
    this.events.onError?.(message);
  }

  private clearJoinTimers(): void {
    if (this.joinTimer !== null) {
      window.clearInterval(this.joinTimer);
      this.joinTimer = null;
    }
    if (this.joinTimeout !== null) {
      window.clearTimeout(this.joinTimeout);
      this.joinTimeout = null;
    }
  }
}

export { ROOM_ALPHABET };
