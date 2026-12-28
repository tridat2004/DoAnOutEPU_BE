import 'dotenv/config';
import type { IncomingMessage } from 'http';

/** The only site that may call the API or open a socket from a browser. */
export const WEB_ORIGIN = new URL(process.env.APP_WEB_URL || 'http://localhost:5173').origin;

/**
 * CORS does not cover the WebSocket transport, so the handshake checks the origin itself.
 * Clients that are not browsers send no origin; they still need a valid access token.
 */
export const SOCKET_OPTIONS = {
  namespace: '/notifications',
  cors: { origin: WEB_ORIGIN, credentials: true },
  allowRequest: (
    request: IncomingMessage,
    callback: (error: string | null | undefined, allowed: boolean) => void,
  ) => {
    const { origin } = request.headers;
    callback(null, !origin || origin === WEB_ORIGIN);
  },
};
