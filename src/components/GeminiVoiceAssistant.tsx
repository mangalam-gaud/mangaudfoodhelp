import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  LocateFixed,
  MessageSquare,
  Mic,
  MicOff,
  Navigation,
  PhoneOff,
  Radio,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { Dictionary } from '../i18n/translations';
import { LiveAudioEngine, type LiveVoiceStatus } from '../lib/liveAudioEngine';
import type { DietType, FoodListing, Language, UserProfile } from '../types/secondserve';
import type { AssistantListingMatch, DonorConversationDraft } from '../utils/assistantHelpers';
import { DietBadge } from './ui/DietBadge';

interface GeminiVoiceAssistantProps {
  t: Dictionary;
  language: Language;
  user: UserProfile | null;
  listings: FoodListing[];
  userCoords: { lat: number; lng: number } | null;
  launchVoiceSignal?: number;
  authHeaders: () => HeadersInit;
  onClaimListing: (listing: FoodListing) => void;
  onOpenAuth: () => void;
  onRequestLocation: () => Promise<{ lat: number; lng: number } | null>;
  onLiveUiAction: (action: { name: string; args: Record<string, unknown> }) => void;
  onApplySuggestedFilter: (filter: {
    diet?: 'all' | DietType;
    channel?: 'all' | 'open' | 'ngo_only';
  }) => void;
  onListingPublished?: () => void;
}

interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  matches?: AssistantListingMatch[];
  donorDraft?: DonorConversationDraft | null;
  publishedListing?: FoodListing;
}

const BCP47_MAP: Record<Language, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  mr: 'mr-IN',
  gu: 'gu-IN',
};

const QUICK_PROMPTS: Record<Language, string[]> = {
  en: ['Veg meals near me', 'Soonest closing', 'NGO bulk trays'],
  hi: ['नज़दीकी शाकाहारी भोजन', 'जल्द बंद होने वाले', 'NGO बल्क बैच'],
  mr: ['जवळचे शाकाहारी जेवण', 'लवकर बंद होणारे', 'NGO बल्क बॅच'],
  gu: ['નજીકનું શાકાહારી ભોજન', 'વહેલા બંધ થનાર', 'NGO બલ્ક બેચ'],
};

const GREETING_BY_LANG: Record<Language, string> = {
  en: 'Start a Live Voice call or ask in English, Hindi, Marathi, or Gujarati to search meals, filter diets, and get Google Maps directions.',
  hi: 'नज़दीकी ताज़ा भोजन खोजने, फ़िल्टर लगाने या Google Maps रास्ता पाने के लिए Live Voice शुरू करें या लिखें।',
  mr: 'जवळचे जेवण शोधण्यासाठी, फिल्टर लावण्यासाठी किंवा Google Maps मार्ग मिळवण्यासाठी Live Voice सुरू करा किंवा विचारा.',
  gu: 'નજીકનું ભોજન શોધવા, ફિલ્ટર કરવા કે Google Maps રસ્તો મેળવવા Live Voice શરૂ કરો અથવા લખો.',
};

const EQUALIZER_WEIGHTS = [0.45, 0.72, 1, 0.85, 0.62, 0.94, 0.55];

export function GeminiVoiceAssistant({
  t,
  language,
  user,
  listings,
  userCoords,
  launchVoiceSignal = 0,
  authHeaders,
  onClaimListing,
  onOpenAuth,
  onRequestLocation,
  onLiveUiAction,
  onApplySuggestedFilter,
  onListingPublished,
}: GeminiVoiceAssistantProps) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([
    { id: 'welcome', sender: 'assistant', text: GREETING_BY_LANG[language] },
  ]);
  const [sending, setSending] = useState(false);
  const [voiceOutputEnabled, setVoiceOutputEnabled] = useState(true);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [interactionId, setInteractionId] = useState<string | null>(null);
  const [activeDonorDraft, setActiveDonorDraft] = useState<DonorConversationDraft | null>(null);

  // Bidirectional Gemini Live state
  const [liveStatus, setLiveStatus] = useState<LiveVoiceStatus>('idle');
  const [liveMuted, setLiveMuted] = useState(false);
  const [hasMicStream, setHasMicStream] = useState(false);
  const [liveNotice, setLiveNotice] = useState<string | null>(null);
  const [micPermissionState, setMicPermissionState] = useState<
    'unknown' | 'granted' | 'denied' | 'unavailable'
  >('unknown');
  const [audioLevels, setAudioLevels] = useState<{ mic: number; speaker: number }>({
    mic: 0,
    speaker: 0,
  });
  const [liveMatches, setLiveMatches] = useState<AssistantListingMatch[]>([]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const engineRef = useRef<LiveAudioEngine | null>(null);
  const liveUserMsgIdRef = useRef<string | null>(null);
  const liveAssistantMsgIdRef = useRef<string | null>(null);
  const listEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id === 'welcome') {
        return [{ id: 'welcome', sender: 'assistant', text: GREETING_BY_LANG[language] }];
      }
      return prev;
    });
  }, [language]);

  useEffect(() => {
    if (open) {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open, liveMatches]);

  // Sync live context updates (language & GPS) to active voice session
  useEffect(() => {
    engineRef.current?.sendContext({
      language,
      coords: userCoords,
    });
  }, [language, userCoords]);

  const stopOneShotAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingId(null);
  }, []);

  const endLiveSession = useCallback(() => {
    if (engineRef.current) {
      engineRef.current.stop();
      engineRef.current = null;
    }
    liveUserMsgIdRef.current = null;
    liveAssistantMsgIdRef.current = null;
    setLiveStatus('idle');
    setLiveMuted(false);
    setHasMicStream(false);
    setAudioLevels({ mic: 0, speaker: 0 });
  }, []);

  useEffect(() => {
    return () => {
      stopOneShotAudio();
      endLiveSession();
    };
  }, [stopOneShotAudio, endLiveSession]);

  const appendLiveTranscript = useCallback((sender: 'user' | 'assistant', chunk: string) => {
    const clean = chunk.trim();
    if (!clean) return;
    const ref = sender === 'user' ? liveUserMsgIdRef : liveAssistantMsgIdRef;
    if (sender === 'user') {
      liveAssistantMsgIdRef.current = null;
    } else {
      liveUserMsgIdRef.current = null;
    }

    setMessages((prev) => {
      const targetId = ref.current;
      if (targetId) {
        const idx = prev.findIndex((m) => m.id === targetId);
        if (idx >= 0) {
          const updated = [...prev];
          const existing = updated[idx].text;
          updated[idx] = {
            ...updated[idx],
            text: existing.endsWith(clean) ? existing : `${existing} ${clean}`.trim(),
          };
          return updated;
        }
      }
      const nextId = `live-${sender}-${Date.now()}`;
      ref.current = nextId;
      return [...prev, { id: nextId, sender, text: clean }];
    });
  }, []);

  const acquireMicStream = useCallback(async (): Promise<{
    stream: MediaStream | null;
    state: 'granted' | 'denied' | 'unavailable';
    notice: string | null;
  }> => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return {
        stream: null,
        state: 'unavailable',
        notice: 'No live microphone API detected. Listen & Type mode is ready below.',
      };
    }

    if (typeof navigator.permissions?.query === 'function') {
      try {
        const perm = await navigator.permissions.query({
          name: 'microphone' as PermissionName,
        });
        if (perm.state === 'denied') {
          return {
            stream: null,
            state: 'denied',
            notice:
              'Mic access is blocked in browser settings. Enable mic or use Listen & Type below.',
          };
        }
      } catch {
        // Permissions API query unsupported on some browsers; proceed to getUserMedia
      }
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      return { stream, state: 'granted', notice: null };
    } catch (firstErr) {
      const firstName = firstErr instanceof DOMException ? firstErr.name : '';
      // Retry plain { audio: true } for devices rejecting audio constraints
      if (firstName === 'OverconstrainedError' || firstName === 'AbortError' || firstName === 'NotReadableError') {
        try {
          const fallbackStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          return { stream: fallbackStream, state: 'granted', notice: null };
        } catch (secondErr) {
          const secondName = secondErr instanceof DOMException ? secondErr.name : '';
          if (secondName === 'NotFoundError' || secondName === 'DevicesNotFoundError') {
            return {
              stream: null,
              state: 'unavailable',
              notice: 'No microphone found on this device. Listen & Type voice mode is ready below.',
            };
          }
          return {
            stream: null,
            state: 'denied',
            notice:
              'Mic access is blocked in browser settings. Enable mic or use Listen & Type below.',
          };
        }
      }

      if (firstName === 'NotFoundError' || firstName === 'DevicesNotFoundError') {
        return {
          stream: null,
          state: 'unavailable',
          notice: 'No microphone found on this device. Listen & Type voice mode is ready below.',
        };
      }

      return {
        stream: null,
        state: 'denied',
        notice: 'Mic access is blocked in browser settings. Enable mic or use Listen & Type below.',
      };
    }
  }, []);

  const startLiveSession = useCallback(
    async (options?: { allowTextOnly?: boolean }) => {
      stopOneShotAudio();
      endLiveSession();
      setLiveNotice(null);
      setLiveStatus('connecting');

      let micStream: MediaStream | null = null;
      if (!options?.allowTextOnly) {
        const micResult = await acquireMicStream();
        setMicPermissionState(micResult.state);
        if (micResult.notice) {
          setLiveNotice(micResult.notice);
        }
        micStream = micResult.stream;
      }

      setHasMicStream(Boolean(micStream));

      // Request non-blocking geolocation if we don't already have coordinates
      let coords = userCoords;
      if (!coords) {
        coords = await onRequestLocation().catch(() => null);
      }

      try {
        const ticketRes = await fetch('/api/live/ticket', {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({
            language,
            userLat: coords?.lat,
            userLng: coords?.lng,
          }),
        });
        const ticketBody = (await ticketRes.json().catch(() => ({}))) as {
          ticket?: string;
          geminiConfigured?: boolean;
          error?: string;
        };

        if (!ticketRes.ok || !ticketBody.ticket) {
          if (micStream) {
            for (const track of micStream.getTracks()) track.stop();
          }
          throw new Error(ticketBody.error || 'Unable to authorize live voice session.');
        }

        // If mic wasn't obtained AND Gemini Live WS isn't available, drop calmly into Text + Voice Output mode
        if (!micStream && !ticketBody.geminiConfigured) {
          setHasMicStream(false);
          setLiveStatus('idle');
          setVoiceOutputEnabled(true);
          inputRef.current?.focus();
          return;
        }

        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${proto}//${window.location.host}/api/live/ws?ticket=${encodeURIComponent(ticketBody.ticket)}`;

        const engine = new LiveAudioEngine({
          onStatus: (nextStatus) => {
            setLiveStatus(nextStatus);
          },
          onUserTranscript: (text) => {
            appendLiveTranscript('user', text);
          },
          onAssistantTranscript: (text) => {
            appendLiveTranscript('assistant', text);
          },
          onTurnComplete: () => {
            liveUserMsgIdRef.current = null;
            liveAssistantMsgIdRef.current = null;
          },
          onLevels: (levels) => {
            setAudioLevels(levels);
          },
          onMatches: (rawMatches) => {
            setLiveMatches(rawMatches as AssistantListingMatch[]);
          },
          onUiAction: (action) => {
            if (action.name === 'request_location' || action.name === 'request_device_location') {
              void onRequestLocation();
              return;
            }
            onLiveUiAction(action);
          },
          onError: (message) => {
            setLiveNotice(message);
          },
        });

        engineRef.current = engine;
        await engine.start({ wsUrl, micStream });
      } catch (err) {
        if (micStream) {
          for (const track of micStream.getTracks()) track.stop();
        }
        setHasMicStream(false);
        setLiveNotice(
          err instanceof Error
            ? err.message
            : 'Voice stream paused — Listen & Type chat remains active below.'
        );
        setLiveStatus('idle');
        inputRef.current?.focus();
      }
    },
    [
      acquireMicStream,
      appendLiveTranscript,
      authHeaders,
      endLiveSession,
      language,
      onLiveUiAction,
      onRequestLocation,
      stopOneShotAudio,
      userCoords,
    ]
  );

  // Allow hero "Voice" CTA to open the drawer cleanly
  const prevSignalRef = useRef(launchVoiceSignal);
  useEffect(() => {
    if (launchVoiceSignal > prevSignalRef.current) {
      prevSignalRef.current = launchVoiceSignal;
      setOpen(true);
      window.setTimeout(() => {
        inputRef.current?.focus();
      }, 150);
    }
  }, [launchVoiceSignal]);

  const speakText = async (msgId: string, text: string, langOverride?: Language) => {
    const speakLang = langOverride || language;
    stopOneShotAudio();
    setSpeakingId(msgId);
    try {
      const res = await fetch('/api/assistant/tts', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ text, language: speakLang }),
      });
      if (res.ok) {
        const body = (await res.json()) as {
          audioBase64?: string;
          mimeType?: string;
          fallbackToBrowserSpeech?: boolean;
        };
        if (body.audioBase64 && !body.fallbackToBrowserSpeech) {
          const audio = new Audio(
            `data:${body.mimeType || 'audio/wav'};base64,${body.audioBase64}`
          );
          audioRef.current = audio;
          audio.onended = () => setSpeakingId(null);
          audio.onerror = () => setSpeakingId(null);
          await audio.play().catch(() => setSpeakingId(null));
          return;
        }
      }
    } catch {
      // Fallback smoothly to browser speech synthesis below
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = BCP47_MAP[speakLang];
      utterance.rate = 0.98;
      utterance.onend = () => setSpeakingId(null);
      utterance.onerror = () => setSpeakingId(null);
      window.speechSynthesis.speak(utterance);
    } else {
      setSpeakingId(null);
    }
  };

  const sendMessage = async (textOverride?: string) => {
    const query = (textOverride ?? input).trim();
    if (!query || sending) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: query,
    };
    setMessages((prev) => [...prev, userMsg]);
    if (!textOverride) setInput('');

    // If Live Voice session is currently active, forward typed message straight into live call
    if (liveStatus === 'listening' || liveStatus === 'speaking') {
      engineRef.current?.sendText(query);
      return;
    }

    setSending(true);
    try {
      const res = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          message: query,
          language,
          userLat: userCoords?.lat,
          userLng: userCoords?.lng,
          previousInteractionId: interactionId || undefined,
          donorDraft: activeDonorDraft,
        }),
      });
      const body = (await res.json()) as {
        reply?: string;
        matches?: AssistantListingMatch[];
        suggestedFilter?: { diet?: 'all' | DietType; channel?: 'all' | 'open' | 'ngo_only' };
        suggestedLanguage?: Language;
        donorDraft?: DonorConversationDraft | null;
        publishedListing?: FoodListing;
        interactionId?: string | null;
        error?: string;
      };

      const replyText =
        body.reply || body.error || 'Please try asking about nearby meals or Mumbai areas.';
      if (body.interactionId) {
        setInteractionId(body.interactionId);
      }
      if (body.suggestedFilter) {
        onApplySuggestedFilter(body.suggestedFilter);
      }

      const effectiveReplyLang = body.suggestedLanguage || language;
      if (body.suggestedLanguage && body.suggestedLanguage !== language) {
        onLiveUiAction({
          name: 'change_language',
          args: { language: body.suggestedLanguage },
        });
      }

      if (body.publishedListing) {
        setActiveDonorDraft(null);
        onListingPublished?.();
      } else if (body.donorDraft !== undefined) {
        setActiveDonorDraft(body.donorDraft);
      }

      const botMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        sender: 'assistant',
        text: replyText,
        matches: body.matches,
        donorDraft: body.donorDraft ?? null,
        publishedListing: body.publishedListing,
      };
      setMessages((prev) => [...prev, botMsg]);

      if (voiceOutputEnabled) {
        speakText(botMsg.id, replyText, effectiveReplyLang).catch(() => undefined);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `a-err-${Date.now()}`,
          sender: 'assistant',
          text: 'Unable to connect right now. Please retry.',
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleReserveFromAssistant = (matchId: string) => {
    if (!user || user.role === 'visitor') {
      setOpen(false);
      onOpenAuth();
      return;
    }
    const found = listings.find((l) => l.id === matchId);
    if (found) {
      setOpen(false);
      onClaimListing(found);
    }
  };

  const isLiveConnected = liveStatus === 'listening' || liveStatus === 'speaking';
  const isSpeakingOutput = liveStatus === 'speaking' || Boolean(speakingId);
  const activeAudioMagnitude =
    liveStatus === 'speaking'
      ? Math.max(0.32, audioLevels.speaker)
      : liveStatus === 'listening'
      ? hasMicStream
        ? Math.max(0.18, audioLevels.mic)
        : 0.22
      : speakingId
      ? 0.45
      : 0.14;
  const orbScale = 1 + activeAudioMagnitude * 0.24;

  return (
    <>
      {!open && (
        <button
          type="button"
          data-testid="assistant-toggle-btn"
          onClick={() => setOpen(true)}
          aria-label={t.assistantTitle}
          title={t.assistantTitle}
          className="cursor-pointer fixed right-5 bottom-5 z-40 flex h-12 w-12 items-center justify-center rounded-full border border-[var(--accent-gold-bright)]/65 bg-[var(--bg-obsidian)] text-[var(--accent-gold-bright)] shadow-lg hover:scale-105 hover:bg-[var(--bg-obsidian-hover)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-gold-bright)]/50 transition-transform"
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M4 11.5C4 7.35786 7.58172 4 12 4C16.4183 4 20 7.35786 20 11.5C20 15.6421 16.4183 19 12 19C10.5625 19 9.21349 18.6442 8.04688 18.0211L4.5 19.5L5.61224 16.0937C4.59746 14.8195 4 13.2266 4 11.5Z"
              stroke="#C8A252"
              strokeWidth="1.75"
              strokeLinejoin="round"
            />
            <path
              d="M12 8.2V14.8M8.7 11.5H15.3"
              stroke="#FAF7F2"
              strokeWidth="1.75"
              strokeLinecap="round"
            />
          </svg>
        </button>
      )}

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="assistant-dialog-title"
          data-testid="assistant-panel"
          className="modal-panel-enter fixed right-3 bottom-3 z-50 flex h-[620px] max-h-[88vh] w-[calc(100vw-24px)] max-w-md flex-col overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-2xl sm:right-5 sm:bottom-5"
        >
          {/* Obsidian & Gold Gemini Live Acoustic Stage */}
          <div className="bg-[var(--bg-obsidian)] px-4 pt-3.5 pb-4 text-white">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-gold-bright)]/45 bg-[#24201C]">
                  {isLiveConnected ? (
                    <Radio className="h-4 w-4 text-[var(--accent-gold-bright)]" />
                  ) : (
                    <MessageSquare className="h-4 w-4 text-[var(--accent-gold-bright)]" />
                  )}
                </div>
                <div className="min-w-0">
                  <h2
                    id="assistant-dialog-title"
                    className="font-display text-base font-bold leading-tight truncate"
                  >
                    {t.assistantTitle}
                  </h2>
                  <div className="text-[11px] text-white/65 truncate">
                    EN · हिं · मर · गु · Gemini Live
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  data-testid="assistant-gps-btn"
                  onClick={() => void onRequestLocation()}
                  aria-label={userCoords ? 'Location pinned' : 'Enable GPS location'}
                  title={userCoords ? 'GPS Pinned' : 'Pin GPS Location'}
                  className={`cursor-pointer rounded-lg p-2 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center ${
                    userCoords
                      ? 'text-[var(--accent-gold-bright)] bg-white/10'
                      : 'text-white/75 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <LocateFixed className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (voiceOutputEnabled) stopOneShotAudio();
                    setVoiceOutputEnabled((v) => !v);
                  }}
                  aria-label={voiceOutputEnabled ? 'Mute voice replies' : 'Enable voice replies'}
                  title={voiceOutputEnabled ? 'Voice replies on' : 'Voice replies muted'}
                  className="cursor-pointer rounded-lg p-2 text-white/80 hover:bg-white/10 hover:text-white min-h-[44px] min-w-[44px] flex items-center justify-center"
                >
                  {voiceOutputEnabled ? (
                    <Volume2 className="h-4 w-4 text-[var(--accent-gold-bright)]" />
                  ) : (
                    <VolumeX className="h-4 w-4" />
                  )}
                </button>

                <button
                  type="button"
                  data-testid="assistant-close-btn"
                  onClick={() => {
                    stopOneShotAudio();
                    endLiveSession();
                    setOpen(false);
                  }}
                  aria-label="Close voice guide"
                  className="cursor-pointer rounded-lg p-2 text-white/80 hover:bg-white/10 hover:text-white min-h-[44px] min-w-[44px] flex items-center justify-center"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Centered Gemini Live Talking Acoustic Orb */}
            <div
              data-testid="gemini-live-stage"
              className="mt-3 flex flex-col items-center rounded-xl border border-white/10 bg-white/[0.04] px-3 py-3 text-center"
            >
              <div className="relative flex h-20 w-20 items-center justify-center">
                {(isLiveConnected || isSpeakingOutput) && (
                  <>
                    <span
                      aria-hidden="true"
                      className="live-orb-ring pointer-events-none absolute inset-0 rounded-full border border-[var(--accent-gold-bright)]/55"
                    />
                    <span
                      aria-hidden="true"
                      style={{ animationDelay: '0.85s' }}
                      className="live-orb-ring pointer-events-none absolute inset-1 rounded-full border border-[var(--accent-gold-bright)]/40"
                    />
                  </>
                )}

                <div
                  aria-hidden="true"
                  style={{ transform: `scale(${orbScale.toFixed(3)})` }}
                  className="relative flex h-14 w-14 items-center justify-center rounded-full border border-[var(--accent-gold-bright)]/65 bg-gradient-to-br from-[#2B251D] via-[#1C1814] to-[#12100E] shadow-[0_0_24px_rgba(200,162,82,0.28)] transition-transform duration-150"
                >
                  <div className="flex h-6 items-end gap-[3px]">
                    {EQUALIZER_WEIGHTS.slice(0, 5).map((weight, idx) => {
                      const scale =
                        isLiveConnected || isSpeakingOutput
                          ? Math.min(1, Math.max(0.24, activeAudioMagnitude * weight))
                          : 0.28;
                      return (
                        <span
                          key={idx}
                          className={`voice-bar w-[3px] rounded-full ${
                            isLiveConnected || isSpeakingOutput
                              ? 'bg-[var(--accent-gold-bright)]'
                              : 'bg-white/45'
                          } ${isSpeakingOutput ? 'voice-bar-ambient' : ''}`}
                          style={{
                            height: '18px',
                            transform: `scaleY(${scale.toFixed(2)})`,
                            animationDelay: `${idx * 95}ms`,
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="mt-1 text-xs font-semibold text-white">
                {liveStatus === 'connecting'
                  ? 'Connecting Kavya Live...'
                  : liveStatus === 'speaking'
                  ? 'Kavya speaking...'
                  : liveStatus === 'listening'
                  ? hasMicStream
                    ? liveMuted
                      ? 'Mic muted · Speak or type below'
                      : 'Listening live · Speak naturally'
                    : 'Live Listen & Type · Audio active'
                  : speakingId
                  ? 'Speaking reply...'
                  : 'Tap Live Voice or write below'}
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
                {isLiveConnected ? (
                  <>
                    {hasMicStream ? (
                      <button
                        type="button"
                        data-testid="assistant-mute-mic-btn"
                        onClick={() => {
                          const next = !liveMuted;
                          setLiveMuted(next);
                          engineRef.current?.setMuted(next);
                        }}
                        aria-label={liveMuted ? 'Unmute microphone' : 'Mute microphone'}
                        className="cursor-pointer inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-4 text-xs font-semibold text-white hover:bg-white/20"
                      >
                        {liveMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                        {liveMuted ? 'Muted' : 'Mute Mic'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        data-testid="assistant-stage-retry-mic-btn"
                        onClick={() => void startLiveSession()}
                        className="cursor-pointer inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--accent-gold-bright)]/50 bg-white/10 px-4 text-xs font-semibold text-[var(--accent-gold-bright)] hover:bg-white/20"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Retry Mic
                      </button>
                    )}

                    <button
                      type="button"
                      data-testid="assistant-end-voice-btn"
                      onClick={endLiveSession}
                      aria-label="End live voice session"
                      className="cursor-pointer inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--accent-crimson)] px-4 text-xs font-semibold text-white hover:opacity-90"
                    >
                      <PhoneOff className="h-4 w-4" />
                      End Live
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    data-testid="assistant-start-voice-btn"
                    disabled={liveStatus === 'connecting'}
                    onClick={() => void startLiveSession()}
                    className="cursor-pointer inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--accent-gold-bright)] px-5 text-xs font-bold text-[var(--bg-obsidian)] hover:brightness-105 disabled:opacity-60"
                  >
                    <Mic className="h-4 w-4" />
                    {liveStatus === 'connecting' ? 'Connecting...' : 'Start Live Voice'}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Non-blocking Microphone & Session Notice */}
          {(liveNotice || micPermissionState === 'denied' || micPermissionState === 'unavailable') && (
            <div
              data-testid="assistant-mic-notice"
              className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--accent-primary)]/30 bg-[var(--accent-primary-tint)] px-3.5 py-2 text-[11px] text-[var(--text-primary)]"
            >
              <span className="flex-1 font-medium leading-snug">
                {liveNotice || 'Mic unavailable. Enable it in browser settings or write below.'}
              </span>
              {!isLiveConnected && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-testid="assistant-retry-mic-btn"
                    onClick={() => void startLiveSession()}
                    className="cursor-pointer inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Retry Mic
                  </button>
                  <button
                    type="button"
                    data-testid="assistant-listen-type-btn"
                    onClick={() => void startLiveSession({ allowTextOnly: true })}
                    className="cursor-pointer rounded-md bg-[var(--bg-obsidian)] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[var(--bg-obsidian-hover)]"
                  >
                    Listen & Type
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Conversation History */}
          <div
            role="log"
            aria-live="polite"
            className="flex-1 space-y-3 overflow-y-auto bg-[var(--bg-canvas)] p-4"
          >
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    msg.sender === 'user'
                      ? 'bg-[var(--bg-obsidian)] text-white'
                      : 'border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                  }`}
                >
                  <p>{msg.text}</p>
                  {msg.sender === 'assistant' && msg.id !== 'welcome' && !isLiveConnected && (
                    <button
                      type="button"
                      onClick={() =>
                        speakingId === msg.id ? stopOneShotAudio() : speakText(msg.id, msg.text)
                      }
                      className="cursor-pointer mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-primary)] hover:underline"
                    >
                      <Volume2 className="h-3 w-3" />
                      {speakingId === msg.id ? 'Stop' : 'Listen'}
                    </button>
                  )}
                </div>

                {/* Conversational Donor NLA Draft Preview Card */}
                {msg.donorDraft && !msg.publishedListing && (
                  <div
                    data-testid="assistant-donor-draft-card"
                    className="mt-2 w-full rounded-xl border border-[var(--accent-primary)]/45 bg-[var(--bg-surface)] p-3 text-xs space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[var(--accent-primary)]">
                          <Sparkles className="h-3 w-3" />
                          Surplus Donation Draft
                        </div>
                        <div className="mt-0.5 font-semibold text-[var(--text-primary)]">
                          {msg.donorDraft.dishName} ({msg.donorDraft.portions} portions · ~{msg.donorDraft.weightKg} kg)
                        </div>
                      </div>
                      <DietBadge diet={msg.donorDraft.diet} label={t.dietLabels[msg.donorDraft.diet]} />
                    </div>

                    <div className="text-[11px] text-[var(--text-muted)]">
                      Pickup Gate: <strong className="text-[var(--text-primary)]">{msg.donorDraft.locationNote}</strong> · Safe {msg.donorDraft.expiresInMinutes}m
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {user?.role === 'donor' ? (
                        <>
                          {msg.donorDraft.readyToPublish && (
                            <button
                              type="button"
                              onClick={() => void sendMessage('Yes, publish it now')}
                              className="cursor-pointer rounded-md bg-[var(--bg-obsidian)] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[var(--bg-obsidian-hover)]"
                            >
                              Publish Batch Live
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const d = msg.donorDraft!;
                              onLiveUiAction({
                                name: 'prefill_donor',
                                args: {
                                  rawText: `${d.portions} ${d.diet.replace('_', ' ')} ${d.dishName} at ${d.locationNote}`,
                                },
                              });
                              setOpen(false);
                            }}
                            className="cursor-pointer rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                          >
                            Open in Kitchen Form
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            onOpenAuth();
                          }}
                          className="cursor-pointer rounded-md bg-[var(--bg-obsidian)] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[var(--bg-obsidian-hover)]"
                        >
                          Sign In as Food Donor
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {msg.publishedListing && (
                  <div
                    data-testid="assistant-published-card"
                    className="mt-2 w-full rounded-xl border border-[var(--accent-green)]/45 bg-[var(--accent-green-tint)] p-3 text-xs text-[var(--accent-green)]"
                  >
                    <div className="flex items-center justify-between gap-2 font-semibold">
                      <span className="inline-flex items-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4" />
                        Live on Feed: {msg.publishedListing.dishName} ({msg.publishedListing.remainingPortions} portions)
                      </span>
                      <DietBadge diet={msg.publishedListing.diet} showLabel={false} />
                    </div>
                  </div>
                )}

                {/* Live Matched Meal Cards */}
                {msg.matches && msg.matches.length > 0 && (
                  <div className="mt-2 w-full space-y-2">
                    {msg.matches.map((m) => (
                      <div
                        key={m.id}
                        className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2">
                            <DietBadge diet={m.diet} showLabel={false} />
                            <div>
                              <div className="font-semibold text-[var(--text-primary)]">
                                {m.dishName}
                              </div>
                              <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                                {m.donorName} · {m.neighborhood}
                                {m.distanceKm !== null
                                  ? ` · ${m.distanceKm === 0 ? '< 0.2 km' : `${m.distanceKm} km`}`
                                  : ''}
                              </div>
                            </div>
                          </div>
                          <span className="font-mono-tabular shrink-0 rounded bg-[var(--accent-primary-tint)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-primary)]">
                            {m.remainingPortions} left · {m.minutesLeft}m
                          </span>
                        </div>
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          {m.eligibleForUser && user?.role !== 'donor' && user?.role !== 'admin' && (
                            <button
                              type="button"
                              onClick={() => handleReserveFromAssistant(m.id)}
                              className="cursor-pointer rounded-md bg-[var(--bg-obsidian)] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[var(--bg-obsidian-hover)]"
                            >
                              {!user ? t.signInJoin : t.claimMeal}
                            </button>
                          )}
                          <a
                            href={m.directionsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="cursor-pointer inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                          >
                            <Navigation className="h-3 w-3 text-[var(--accent-primary)]" />
                            Maps
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {/* Matches returned dynamically during Live Voice tool calls */}
            {liveMatches.length > 0 && (
              <div className="space-y-2 pt-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-primary)]">
                  Live Voice Matches
                </div>
                {liveMatches.map((m) => (
                  <div
                    key={`live-${m.id}`}
                    className="rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--bg-surface)] p-3 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2">
                        <DietBadge diet={m.diet} showLabel={false} />
                        <div>
                          <div className="font-semibold text-[var(--text-primary)]">{m.dishName}</div>
                          <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                            {m.donorName} · {m.neighborhood}
                            {m.distanceKm !== null
                              ? ` · ${m.distanceKm === 0 ? '< 0.2 km' : `${m.distanceKm} km`}`
                              : ''}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono-tabular shrink-0 rounded bg-[var(--accent-primary-tint)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-primary)]">
                        {m.remainingPortions} left · {m.minutesLeft}m
                      </span>
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      {m.eligibleForUser && user?.role !== 'donor' && user?.role !== 'admin' && (
                        <button
                          type="button"
                          onClick={() => handleReserveFromAssistant(m.id)}
                          className="cursor-pointer rounded-md bg-[var(--bg-obsidian)] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[var(--bg-obsidian-hover)]"
                        >
                          {!user ? t.signInJoin : t.claimMeal}
                        </button>
                      )}
                      <a
                        href={m.directionsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="cursor-pointer inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                      >
                        <Navigation className="h-3 w-3 text-[var(--accent-primary)]" />
                        Maps
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {sending && (
              <div className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-muted)]">
                Searching live Mumbai kitchens...
              </div>
            )}
            <div ref={listEndRef} />
          </div>

          {/* Quick Suggested Queries */}
          <div className="flex flex-wrap gap-1.5 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2">
            {QUICK_PROMPTS[language].map((q) => (
              <button
                key={q}
                type="button"
                disabled={sending}
                onClick={() => void sendMessage(q)}
                className="cursor-pointer rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)]"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Text & Voice Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="flex items-center gap-2 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3"
          >
            <input
              ref={inputRef}
              type="text"
              data-testid="assistant-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                isLiveConnected
                  ? 'Type into live call or speak naturally...'
                  : t.assistantPlaceholder
              }
              className="h-11 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
            <button
              type="submit"
              data-testid="assistant-send-btn"
              disabled={sending || !input.trim()}
              aria-label="Send message"
              className="cursor-pointer flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-obsidian)] text-white hover:bg-[var(--bg-obsidian-hover)] disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
