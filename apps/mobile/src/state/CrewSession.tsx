import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  consentActive,
  isAcceptedServer,
  CONSENT_REFRESH_MS,
  isUuid,
  parseLiveMessage,
  publishCandidate,
  sameConsent,
  REQUEST_TIMEOUT_MS,
  PUBLISH_CONSERVE_MS,
  PUBLISH_EVERY_MS,
  toUploadConsent,
  type BoatSample,
  type Category,
  type Precision,
  type ReceivedShare,
  type RecentFix,
  type ServerConsent,
  type ShareCategory,
} from '../crew/model';
import { createCrewSender, type prepareShare } from '../sync/crew';
import { useConserve } from '../ui/motion';
import { useActivity } from './Activity';
import { usePosition } from './Position';

export interface CrewConfig {
  readonly url: string;
  readonly token: string;
  readonly crewId: string;
}

interface CrewSessionValue {
  readonly config: CrewConfig;
  setConfig(config: CrewConfig): void;
  /** server address and token are acceptable (screen 29 validates them) */
  readonly configured: boolean;
  readonly consent: ServerConsent | null;
  readonly active: boolean;
  readonly shares: readonly ReceivedShare[];
  readonly boats: Readonly<Record<string, BoatSample>>;
  /** the last request outcome, as plain text */
  readonly message: string;
  /** the action in flight, by its button label, or null */
  readonly busy: string | null;
  readonly liveOn: boolean;
  /** why the last publish attempt did not send, or null */
  readonly pause: string | null;
  /** runs a request; `done` is what the outcome message says (default: saved on the dev server) */
  run(label: string, action: () => Promise<void>, done?: string): Promise<void>;
  request(method: string, path: string, data?: object): Promise<unknown>;
  load(crewId?: string): Promise<void>;
  share(id: string, category: ShareCategory, input: Parameters<typeof prepareShare>[2]): Promise<void>;
  setLive(on: boolean): void;
}

const CrewContext = createContext<CrewSessionValue | null>(null);


/**
 * One crew session for the whole app (decision D17, option B): the live boat marker keeps
 * publishing while the user looks at the chart, with SHARING in the status rail throughout.
 * It stops when switched off, when consent lapses, when a send fails, and whenever the app
 * leaves the foreground (no background publishing exists). Restart never resumes it (R20):
 * nothing here is persisted.
 */
export function CrewSessionProvider({ children }: { children: React.ReactNode }) {
  const { fix, state: positionState } = usePosition();
  const { setSharing } = useActivity();
  // Conserving power sends the live marker less often; it never stops it silently.
  const publishEveryMs = useConserve() ? PUBLISH_CONSERVE_MS : PUBLISH_EVERY_MS;
  const [config, setConfig] = useState<CrewConfig>({ url: '', token: '', crewId: '' });
  const [consent, setConsent] = useState<ServerConsent | null>(null);
  const [shares, setShares] = useState<readonly ReceivedShare[]>([]);
  const [boats, setBoats] = useState<Readonly<Record<string, BoatSample>>>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [liveOn, setLiveOn] = useState(false);
  const [pause, setPause] = useState<string | null>(null);
  const [foreground, setForeground] = useState(true);
  const recent = useRef<RecentFix[]>([]);
  const [clock, setClock] = useState(() => Date.now());
  const configured = isAcceptedServer(config.url) && config.token.length > 0;
  const active = configured && isUuid(config.crewId) && consentActive(consent, clock);

  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const request = useCallback(
    async (method: string, path: string, data?: object): Promise<unknown> => {
      if (!configured) throw new Error('Enter an HTTPS or loopback server and dev token.');
      // A stalled request must not leave every crew control disabled behind 'Loading…'.
      const abort = new AbortController();
      const timer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
      try {
        const response = await fetch(`${new URL(config.url).origin}${path}`, {
          method,
          signal: abort.signal,
          headers: { authorization: `Bearer ${config.token}`, 'content-type': 'application/json' },
          ...(data === undefined ? {} : { body: JSON.stringify(data) }),
        });
        if (!response.ok) throw new Error(`${response.status}: request refused or access ended`);
        return response.status === 204 ? null : response.json();
      } catch (error) {
        if (abort.signal.aborted) throw new Error(`No answer from the crew service within ${REQUEST_TIMEOUT_MS / 1000} s; nothing was confirmed.`);
        throw error;
      } finally {
        clearTimeout(timer);
      }
    },
    [configured, config.url, config.token],
  );

  const run = useCallback(async (label: string, action: () => Promise<void>, done = 'Saved on the dev server.') => {
    setBusy(label);
    try {
      await action();
      setMessage(done);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Request failed.');
    } finally {
      setBusy(null);
    }
  }, []);

  const load = useCallback(
    async (crewId = config.crewId) => {
      const next = (await request('GET', `/v1/crew/${crewId}/consent`)) as ServerConsent;
      // An unchanged re-read keeps the held object so the publish timer keeps its cadence.
      setConsent((held) => (sameConsent(held, next) ? held : next));
      const inbox = (await request('GET', `/v1/crew/${crewId}/inbox`)) as { shares: ReceivedShare[] };
      setShares(inbox.shares);
    },
    [config.crewId, request],
  );

  const share = useCallback(
    async (id: string, category: ShareCategory, input: Parameters<typeof prepareShare>[2]) => {
      await createCrewSender(config.url, config.token).share(config.crewId, id, category, toUploadConsent(consent, Date.now()), input);
    },
    [config, consent],
  );

  const setLive = useCallback((on: boolean) => {
    recent.current = [];
    setPause(null);
    setLiveOn(on);
  }, []);

  // Publishing never outlives the foreground or the consent that allowed it.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      setForeground(state === 'active');
      if (state !== 'active') setLive(false);
    });
    return () => sub.remove();
  }, [setLive]);
  // Turning position off stops the marker too: delayed mode would otherwise keep sending
  // fixes recorded before it was switched off.
  const canPublish = active && consent?.publisher === true && consent.flags.position && consent.precision !== null && positionState.kind === 'on';
  useEffect(() => {
    if (liveOn && !canPublish) setLive(false);
  }, [liveOn, canPublish, setLive]);

  // SHARING in the rail for exactly as long as the marker is on (rule R15).
  useEffect(() => {
    setSharing(liveOn && canPublish && consent?.precision != null ? { precision: consent.precision, untilMs: consent.expires_at * 1000 } : null);
    return () => setSharing(null);
  }, [liveOn, canPublish, consent?.precision, consent?.expires_at, setSharing]);

  useEffect(() => {
    if (!liveOn || fix === null) return;
    const observedAt = Math.floor(Date.parse(fix.observedAt) / 1000);
    if (!recent.current.some((p) => p.observedAt === observedAt)) recent.current.push({ lat: fix.lat, lon: fix.lon, observedAt });
    recent.current = recent.current.filter((p) => Date.now() / 1000 - p.observedAt <= 1200);
  }, [fix, liveOn]);

  useEffect(() => {
    if (!liveOn || !canPublish || consent === null || consent.precision === null) return;
    const precision: Precision = consent.precision;
    const publish = async () => {
      const now = Date.now();
      const candidate = publishCandidate(recent.current, precision, now);
      if (!candidate.ok) {
        setPause(candidate.reason);
        return;
      }
      setPause(null);
      try {
        await createCrewSender(config.url, config.token).position(config.crewId, toUploadConsent(consent, now), candidate.fix, now);
      } catch (error) {
        setLive(false);
        setMessage(error instanceof Error ? error.message : 'Position share failed.');
      }
    };
    void publish();
    const timer = setInterval(() => void publish(), publishEveryMs);
    return () => clearInterval(timer);
  }, [liveOn, canPublish, consent, config, setLive, publishEveryMs]);

  // While publishing, re-read consent so an owner-side revoke or expiry stops the marker
  // without waiting for a send to fail.
  useEffect(() => {
    if (!liveOn) return;
    const timer = setInterval(() => {
      load().catch((error: unknown) => {
        setLive(false);
        setMessage(error instanceof Error ? error.message : 'Crew consent could not be re-read; publishing stopped.');
      });
    }, CONSENT_REFRESH_MS);
    return () => clearInterval(timer);
  }, [liveOn, load, setLive]);

  // Incoming boats and shares, only while a session is active.
  useEffect(() => {
    // Nothing is received in the background either: the socket closes and reopens on return.
    if (!active || !foreground) return;
    const NativeSocket = WebSocket as unknown as new (url: string, protocols: string[], options: { headers: Record<string, string> }) => WebSocket;
    const socket = new NativeSocket(`${new URL(config.url).origin.replace(/^http/, 'ws')}/v1/crew/${config.crewId}/live`, [], {
      headers: { authorization: `Bearer ${config.token}` },
    });
    let closing = false;
    socket.onmessage = (event) => {
      const item = parseLiveMessage(String(event.data));
      if (item === null) {
        setMessage('An incoming update could not be read and was ignored.');
        return;
      }
      if (item.kind === 'position') setBoats((old) => ({ ...old, [item.publisherId]: { ...item.sample, receivedMs: Date.now() } }));
      else setShares((old) => [...old.filter((s) => s.id !== item.share.id), item.share]);
    };
    // A dead socket must not look like nobody publishing.
    socket.onclose = () => {
      if (!closing) setMessage('Incoming updates stopped: the connection closed. Load again to reconnect.');
    };
    socket.onerror = () => setMessage('Incoming updates failed: the connection reported an error.');
    return () => {
      closing = true;
      socket.close();
      setBoats({});
    };
  }, [active, foreground, config.url, config.token, config.crewId]);

  const value = useMemo<CrewSessionValue>(
    () => ({ config, setConfig, configured, consent, active, shares, boats, message, busy, liveOn, pause, run, request, load, share, setLive }),
    [config, configured, consent, active, shares, boats, message, busy, liveOn, pause, run, request, load, share, setLive],
  );
  return <CrewContext.Provider value={value}>{children}</CrewContext.Provider>;
}

export function useCrewSession(): CrewSessionValue {
  const ctx = useContext(CrewContext);
  if (ctx === null) throw new Error('useCrewSession used outside CrewSessionProvider');
  return ctx;
}

export type { Category };
