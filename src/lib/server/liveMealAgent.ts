import type { IncomingMessage } from 'node:http';
import crypto from 'node:crypto';
import {
  type FunctionDeclaration,
  GoogleGenAI,
  type LiveServerMessage,
  Modality,
  Type,
} from '@google/genai';
import type { WebSocket, WebSocketServer } from 'ws';
import type {
  AllergenType,
  DietType,
  FoodListing,
  Language,
  UserProfile,
  UserRole,
} from '../../types/secondserve.ts';
import {
  analyzeConversationalDonorTurn,
  searchActiveMealsForAssistant,
  type DonorConversationDraft,
} from '../../utils/assistantHelpers.ts';
import { sanitizeText } from '../../utils/foodParser.ts';
import { isValidCoordPair } from '../../utils/geoDirections.ts';
import {
  canUserPerformAction,
  validateAgentNavigationTarget,
} from '../../utils/rbacGuard.ts';

export interface LiveMealAgentDeps {
  liveAi: GoogleGenAI | null;
  getActiveListings: () => Promise<FoodListing[]>;
  resolveUserById: (userId: string) => Promise<UserProfile | null>;
}

interface WsTicketRecord {
  userId: string | null;
  language: Language;
  userLat?: number;
  userLng?: number;
  expiresAt: number;
}

const wsTickets = new Map<string, WsTicketRecord>();
let cachedIndianVoiceId: string | null = null;
let voiceLookupAttempted = false;

export function issueLiveWsTicket(params: {
  userId: string | null;
  language: Language;
  userLat?: number;
  userLng?: number;
}): string {
  const now = Date.now();
  for (const [k, v] of wsTickets.entries()) {
    if (now > v.expiresAt) wsTickets.delete(k);
  }
  const ticket = crypto.randomBytes(24).toString('hex');
  wsTickets.set(ticket, {
    userId: params.userId,
    language: params.language,
    userLat: params.userLat,
    userLng: params.userLng,
    expiresAt: now + 90_000,
  });
  return ticket;
}

function consumeLiveWsTicket(ticket: string | null): WsTicketRecord | null {
  if (!ticket) return null;
  const rec = wsTickets.get(ticket);
  if (!rec) return null;
  wsTickets.delete(ticket);
  if (Date.now() > rec.expiresAt) return null;
  return rec;
}

async function resolveWarmIndianVoice(liveAi: GoogleGenAI): Promise<string> {
  if (cachedIndianVoiceId) return cachedIndianVoiceId;
  if (voiceLookupAttempted) return 'Aoede';
  voiceLookupAttempted = true;

  try {
    const res = await Promise.race([
      liveAi.voices.list({
        type: ['prebuilt'],
        language_code: ['en-IN'],
        gender: ['female'],
        page_size: 40,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Voice list timeout')), 2500)
      ),
    ]);
    const list = Array.isArray(res?.voices) ? res.voices : [];
    const ranked = [...list]
      .filter((v) => typeof v?.id === 'string' && v.id.trim().length > 0)
      .sort((a, b) => {
        const descA = `${a.display_name || ''} ${a.description || ''}`.toLowerCase();
        const descB = `${b.display_name || ''} ${b.description || ''}`.toLowerCase();
        const scoreA = /warm|natural|clear|calm|friendly/.test(descA) ? 1 : 0;
        const scoreB = /warm|natural|clear|calm|friendly/.test(descB) ? 1 : 0;
        return scoreB - scoreA;
      });
    if (ranked[0]?.id) {
      cachedIndianVoiceId = ranked[0].id;
      return cachedIndianVoiceId;
    }
  } catch {
    // Graceful fallback to Aoede
  }
  cachedIndianVoiceId = 'Aoede';
  return cachedIndianVoiceId;
}

const LANGUAGE_NAME: Record<Language, string> = {
  en: 'English (warm Indian English rhythm)',
  hi: 'Hindi (natural conversational Mumbai Hindi in Devanagari)',
  mr: 'Marathi (natural conversational Mumbai Marathi in Devanagari)',
  gu: 'Gujarati (natural conversational Gujarati)',
};

function buildLiveSystemInstruction(
  user: UserProfile | null,
  language: Language,
  coords?: { lat?: number; lng?: number }
): string {
  const role: UserRole = user?.role || 'visitor';
  const safeName = sanitizeText(user?.name || 'Guest', 60);
  const safeArea = sanitizeText(user?.neighborhood || 'Mumbai Western Corridor', 60);
  const hasGps = isValidCoordPair(coords?.lat, coords?.lng);

  return `You are Kavya, the live voice concierge for Mangaud-FoodHelp in Mumbai (covering Kandivali, Borivali, Malad, Andheri East, and BKC).

Caller identity & strict authorization boundary:
- Name: ${safeName}
- Verified Role: ${role}
- Verification Status: ${user?.verificationStatus || 'visitor'}
- Neighborhood: ${safeArea}
- Live GPS Ready: ${hasGps ? 'Yes' : 'Not pinned yet'}
- Active Interface Language: ${LANGUAGE_NAME[language]}

Voice rhythm & conversational style:
- Speak in a warm, calm, rhythmic Indian conversational cadence — never robotic, never rushed, pausing cleanly between key numbers or pickup instructions.
- Use 1 to 3 concise spoken sentences per turn. Never read out markdown symbols, asterisks, brackets, or technical field names.
- Start in ${LANGUAGE_NAME[language]}, and naturally mirror English, Hindi, Marathi, or Gujarati whenever the speaker switches language.
- Use feminine first-person grammar naturally in Indian languages (e.g. Hindi: "मैं देख रही हूँ", "मैं मदद कर सकती हूँ"; Marathi: "मी मदत करू शकते").

Interactive tool rules (execute actions in the live website right as you speak):
- Whenever the user asks about food, meals, veg/egg/meat/non-veg/vegan, allergens, or Mumbai areas, call search_surplus_meals first and speak only live verified results.
- Whenever the user asks to filter or sort the meal list ("show only veg", "show egg dishes", "show nearest meals", "show NGO bulk"), call apply_feed_filters so the screen updates instantly.
- Whenever the user asks to go to a section (meals feed, pickup passes, kitchens directory, impact report, kitchen console, handoffs, approvals, profile, sign in), call navigate_workspace.
- If a receiver or verified NGO asks to reserve/claim a specific meal batch ("reserve that veg thali", "book 2 portions"), call prepare_claim_meal so the booking modal opens immediately.
- If the user asks for directions or route to a kitchen, call open_google_maps_directions.
- If the user asks to use their current location / GPS ("use my location", "find food near me"), call request_device_location if GPS isn't pinned yet, then search_surplus_meals.
- Whenever the user asks to switch languages ("talk to me in Hindi", "Marathi madhe bola", "Gujarati ma vaat karo") OR starts speaking in another language, immediately call change_app_language and continue warmly in that language.
${
  role === 'donor'
    ? `- Because the caller is a verified Food Donor (${sanitizeText(user?.orgName || '', 60)}), if they mention leftover/surplus food (e.g. "I have left 20 packs of rice I want to donate"), call analyze_donor_surplus_draft right away, warmly confirm what you understood, and ask only for missing details (which pickup gate/counter, safe closing time, and freshness check) before calling prefill_donor_batch.`
    : '- Never attempt donor posting or admin actions for non-donor/non-admin callers.'
}
- Never expose private service-gate directions, personal phone numbers, or internal platform details.`;
}

function buildLiveTools(role: UserRole): FunctionDeclaration[] {
  const tools: FunctionDeclaration[] = [
    {
      name: 'search_surplus_meals',
      description:
        'Search live active surplus meal batches across Mumbai kitchens by dish keyword, diet, corridor area, or excluded allergen.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: { type: Type.STRING, description: 'Dish, kitchen name, or Mumbai area' },
          diet: { type: Type.STRING, description: 'all, veg, egg, non_veg, or vegan' },
          corridorZone: { type: Type.STRING, description: 'Kandivali, Borivali, Malad, Andheri East, or BKC' },
          excludeAllergen: { type: Type.STRING, description: 'dairy, gluten, nuts, or soy' },
        },
      },
    },
    {
      name: 'apply_feed_filters',
      description: 'Update the visible live meal feed filters or sort mode on the user screen.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          diet: { type: Type.STRING, description: 'all, veg, egg, non_veg, or vegan' },
          channel: { type: Type.STRING, description: 'all, open, or ngo_only' },
          searchQuery: { type: Type.STRING, description: 'Search phrase to filter visible cards' },
          sortBy: { type: Type.STRING, description: 'soonest or nearest' },
        },
      },
    },
    {
      name: 'navigate_workspace',
      description: 'Navigate to a screen or tab in Mangaud-FoodHelp.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          destination: {
            type: Type.STRING,
            description:
              'Target section: feed, passes, kitchens, impact, donor_overview, donor_handoffs, approvals, incidents, profile, or auth',
          },
        },
        required: ['destination'],
      },
    },
    {
      name: 'open_google_maps_directions',
      description: 'Open or provide direct Google Maps walking/driving directions to a listed surplus kitchen.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          listingId: { type: Type.STRING, description: 'ID of the meal listing' },
        },
        required: ['listingId'],
      },
    },
    {
      name: 'change_app_language',
      description: 'Switch the Mangaud-FoodHelp interface and spoken guide language.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          language: { type: Type.STRING, description: 'en, hi, mr, or gu' },
        },
        required: ['language'],
      },
    },
    {
      name: 'request_device_location',
      description: 'Ask the browser to capture the user’s live GPS coordinates for nearest-meal sorting.',
      parameters: {
        type: Type.OBJECT,
        properties: {},
      },
    },
  ];

  if (role === 'individual' || role === 'ngo') {
    tools.push({
      name: 'prepare_claim_meal',
      description: 'Open the meal reservation modal for a chosen meal batch so the user can confirm portions.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          listingId: { type: Type.STRING, description: 'ID of the meal listing to reserve' },
        },
        required: ['listingId'],
      },
    });
  }

  if (role === 'donor') {
    tools.push(
      {
        name: 'analyze_donor_surplus_draft',
        description:
          'Parse a food donor or hotelier natural sentence about leftover/surplus food, track missing questions (pickup counter/gate, expiry time, freshness sign-off), and pre-fill the kitchen form.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            rawText: {
              type: Type.STRING,
              description: 'Exact spoken or typed donor description, e.g. "20 packs of rice"',
            },
          },
          required: ['rawText'],
        },
      },
      {
        name: 'prefill_donor_batch',
        description: 'Pre-fill the donor surplus kitchen batch form from spoken kitchen details.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            rawText: {
              type: Type.STRING,
              description: 'Spoken dish name, portions, packaging, and closing time',
            },
          },
          required: ['rawText'],
        },
      }
    );
  }

  return tools;
}

export function attachLiveVoiceWebSocket(wss: WebSocketServer, deps: LiveMealAgentDeps): void {
  wss.on('connection', async (clientWs: WebSocket, req: IncomingMessage) => {
    const safeSend = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === 1) {
        try {
          clientWs.send(JSON.stringify(payload));
        } catch {
          // Ignore send race on closing socket
        }
      }
    };

    if (!deps.liveAi) {
      safeSend({
        type: 'error',
        error: 'Live voice requires GEMINI_API_KEY configured on the server.',
      });
      clientWs.close(1008, 'Gemini Live unconfigured');
      return;
    }

    const url = new URL(req.url || '/api/live/ws', 'http://localhost');
    const ticket = url.searchParams.get('ticket');
    const ticketData = consumeLiveWsTicket(ticket);
    if (!ticketData) {
      safeSend({ type: 'error', error: 'Invalid or expired live voice session ticket.' });
      clientWs.close(1008, 'Unauthorized ticket');
      return;
    }

    let currentUser: UserProfile | null = null;
    if (ticketData.userId) {
      currentUser = await deps.resolveUserById(ticketData.userId);
      if (!currentUser || currentUser.verificationStatus === 'suspended') {
        safeSend({ type: 'error', error: 'Account unavailable for live voice session.' });
        clientWs.close(1008, 'Account unauthorized');
        return;
      }
    }

    let currentLanguage: Language = ticketData.language;
    let currentLat = ticketData.userLat ?? currentUser?.geoLat;
    let currentLng = ticketData.userLng ?? currentUser?.geoLng;
    const activeRole: UserRole = currentUser?.role || 'visitor';
    let activeDonorDraft: DonorConversationDraft | null = null;

    let session: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    let closed = false;

    try {
      const voiceName = await resolveWarmIndianVoice(deps.liveAi);

      session = await deps.liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName } },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction: buildLiveSystemInstruction(currentUser, currentLanguage, {
            lat: currentLat,
            lng: currentLng,
          }),
          tools: [{ functionDeclarations: buildLiveTools(activeRole) }],
        },
        callbacks: {
          onmessage: async (message: LiveServerMessage) => {
            if (closed) return;

            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              safeSend({ type: 'input_transcript', text: content.inputTranscription.text });
            }
            if (content?.outputTranscription?.text) {
              safeSend({ type: 'output_transcript', text: content.outputTranscription.text });
            }
            if (content?.interrupted) {
              safeSend({ type: 'interrupted' });
            }
            if (content?.turnComplete) {
              safeSend({ type: 'turn_complete' });
            }

            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                safeSend({ type: 'audio', audio: part.inlineData.data });
              }
            }

            const calls = message.toolCall?.functionCalls ?? [];
            if (calls.length > 0 && session) {
              const responses = [];
              for (const call of calls) {
                const args = (call.args || {}) as Record<string, unknown>;
                let toolOutput: Record<string, unknown> = { ok: false };

                if (call.name === 'search_surplus_meals') {
                  const active = await deps.getActiveListings();
                  const matches = searchActiveMealsForAssistant(active, {
                    query: typeof args.query === 'string' ? args.query : undefined,
                    diet:
                      args.diet === 'veg' ||
                      args.diet === 'egg' ||
                      args.diet === 'non_veg' ||
                      args.diet === 'vegan'
                        ? args.diet
                        : 'all',
                    corridorZone:
                      typeof args.corridorZone === 'string' ? args.corridorZone : undefined,
                    excludeAllergen:
                      args.excludeAllergen === 'dairy' ||
                      args.excludeAllergen === 'gluten' ||
                      args.excludeAllergen === 'nuts' ||
                      args.excludeAllergen === 'soy'
                        ? (args.excludeAllergen as AllergenType)
                        : undefined,
                    userRole: activeRole,
                    userLat: currentLat,
                    userLng: currentLng,
                  });
                  safeSend({ type: 'matches', matches: matches.slice(0, 3) });
                  toolOutput = { count: matches.length, batches: matches };
                } else if (call.name === 'apply_feed_filters') {
                  const diet =
                    args.diet === 'all' ||
                    args.diet === 'veg' ||
                    args.diet === 'egg' ||
                    args.diet === 'non_veg' ||
                    args.diet === 'vegan'
                      ? (args.diet as 'all' | DietType)
                      : undefined;
                  const channel =
                    args.channel === 'all' || args.channel === 'open' || args.channel === 'ngo_only'
                      ? (args.channel as 'all' | 'open' | 'ngo_only')
                      : undefined;
                  const searchQuery =
                    typeof args.searchQuery === 'string'
                      ? sanitizeText(args.searchQuery, 60)
                      : undefined;
                  const sortBy =
                    args.sortBy === 'soonest' || args.sortBy === 'nearest'
                      ? args.sortBy
                      : undefined;
                  safeSend({
                    type: 'ui_action',
                    action: 'apply_filters',
                    payload: { diet, channel, searchQuery, sortBy },
                  });
                  toolOutput = { applied: true, diet, channel, searchQuery, sortBy };
                } else if (call.name === 'navigate_workspace') {
                  const destination =
                    typeof args.destination === 'string' ? args.destination : 'feed';
                  const check = validateAgentNavigationTarget(destination, activeRole);
                  if (!check.allowed) {
                    toolOutput = { ok: false, error: check.reason };
                  } else {
                    safeSend({
                      type: 'ui_action',
                      action: 'navigate',
                      payload: { destination },
                    });
                    toolOutput = { ok: true, navigatedTo: destination };
                  }
                } else if (call.name === 'prepare_claim_meal') {
                  const check = canUserPerformAction(currentUser, 'claim:create');
                  const listingId =
                    typeof args.listingId === 'string' ? sanitizeText(args.listingId, 40) : '';
                  if (!check.allowed) {
                    toolOutput = { ok: false, error: check.reason };
                  } else {
                    safeSend({
                      type: 'ui_action',
                      action: 'open_claim',
                      payload: { listingId },
                    });
                    toolOutput = { ok: true, openedListingId: listingId };
                  }
                } else if (call.name === 'open_google_maps_directions') {
                  const listingId =
                    typeof args.listingId === 'string' ? sanitizeText(args.listingId, 40) : '';
                  const active = await deps.getActiveListings();
                  const matches = searchActiveMealsForAssistant(active, {
                    userRole: activeRole,
                    userLat: currentLat,
                    userLng: currentLng,
                  });
                  const found = matches.find((m) => m.id === listingId) || matches[0];
                  if (found) {
                    safeSend({
                      type: 'ui_action',
                      action: 'maps_directions',
                      payload: {
                        url: found.directionsUrl,
                        dishName: found.dishName,
                        donorName: found.donorName,
                      },
                    });
                    toolOutput = {
                      ok: true,
                      directionsUrl: found.directionsUrl,
                      donorName: found.donorName,
                    };
                  } else {
                    toolOutput = { ok: false, error: 'No matching meal location found right now.' };
                  }
                } else if (call.name === 'change_app_language') {
                  const nextLang: Language =
                    args.language === 'hi' || args.language === 'mr' || args.language === 'gu'
                      ? args.language
                      : 'en';
                  currentLanguage = nextLang;
                  safeSend({
                    type: 'ui_action',
                    action: 'change_language',
                    payload: { language: nextLang },
                  });
                  toolOutput = { ok: true, language: nextLang };
                } else if (call.name === 'request_device_location') {
                  safeSend({ type: 'ui_action', action: 'request_location', payload: {} });
                  toolOutput = { ok: true, requested: true };
                } else if (call.name === 'analyze_donor_surplus_draft') {
                  const check = canUserPerformAction(currentUser, 'listing:publish');
                  if (!check.allowed) {
                    toolOutput = { ok: false, error: check.reason };
                  } else {
                    const rawText =
                      typeof args.rawText === 'string' ? sanitizeText(args.rawText, 240) : '';
                    const turn = analyzeConversationalDonorTurn({
                      message: rawText,
                      language: currentLanguage,
                      existingDraft: activeDonorDraft,
                      defaultLocation: 'Main Kitchen Counter',
                      userRole: activeRole,
                    });
                    activeDonorDraft = turn.draft;
                    safeSend({
                      type: 'ui_action',
                      action: 'prefill_donor',
                      payload: {
                        rawText: `${turn.draft.portions} ${turn.draft.diet.replace('_', ' ')} ${turn.draft.dishName} at ${turn.draft.locationNote}`,
                      },
                    });
                    toolOutput = {
                      ok: true,
                      draft: turn.draft,
                      missingQuestions: turn.draft.missingQuestions,
                      suggestedReply: turn.reply,
                    };
                  }
                } else if (call.name === 'prefill_donor_batch') {
                  const check = canUserPerformAction(currentUser, 'listing:publish');
                  if (!check.allowed) {
                    toolOutput = { ok: false, error: check.reason };
                  } else {
                    const rawText =
                      typeof args.rawText === 'string' ? sanitizeText(args.rawText, 240) : '';
                    safeSend({
                      type: 'ui_action',
                      action: 'prefill_donor',
                      payload: { rawText },
                    });
                    toolOutput = { ok: true, prefilled: rawText };
                  }
                }

                responses.push({
                  id: call.id,
                  name: call.name,
                  response: toolOutput,
                });
              }

              session.sendToolResponse({ functionResponses: responses });
            }
          },
          onerror: (err: unknown) => {
            if (!closed) {
              safeSend({
                type: 'error',
                error:
                  err instanceof Error
                    ? err.message
                    : 'Live voice session encountered a connection issue.',
              });
            }
          },
          onclose: () => {
            if (!closed) {
              safeSend({ type: 'closed' });
              clientWs.close();
            }
          },
        },
      });

      safeSend({ type: 'ready', voiceName });

      clientWs.on('message', (rawData) => {
        if (!session || closed) return;
        try {
          const msg = JSON.parse(rawData.toString()) as {
            audio?: string;
            text?: string;
            userLat?: number;
            userLng?: number;
            language?: Language;
          };

          if (typeof msg.audio === 'string' && msg.audio.length > 0) {
            session.sendRealtimeInput({
              audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
            });
          } else if (typeof msg.text === 'string' && msg.text.trim().length > 0) {
            session.sendRealtimeInput({
              text: sanitizeText(msg.text, 360),
            });
          } else if (
            isValidCoordPair(msg.userLat, msg.userLng) ||
            msg.language
          ) {
            if (isValidCoordPair(msg.userLat, msg.userLng)) {
              currentLat = msg.userLat;
              currentLng = msg.userLng;
            }
            if (
              msg.language === 'en' ||
              msg.language === 'hi' ||
              msg.language === 'mr' ||
              msg.language === 'gu'
            ) {
              currentLanguage = msg.language;
            }
            if (typeof session.sendContextUpdate === 'function') {
              session.sendContextUpdate({
                systemInstruction: buildLiveSystemInstruction(currentUser, currentLanguage, {
                  lat: currentLat,
                  lng: currentLng,
                }),
              });
            }
          }
        } catch {
          // Ignore malformed frame cleanly
        }
      });
    } catch (err) {
      safeSend({
        type: 'error',
        error:
          err instanceof Error
            ? `Unable to start live voice: ${err.message}`
            : 'Unable to start live voice session.',
      });
      clientWs.close(1011, 'Live init error');
    }

    clientWs.on('close', () => {
      closed = true;
      try {
        session?.close();
      } catch {
        // Ignore close errors
      }
      session = null;
    });
  });
}
