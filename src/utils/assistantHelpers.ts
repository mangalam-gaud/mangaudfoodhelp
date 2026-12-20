import type {
  AllergenType,
  DietType,
  FoodListing,
  Language,
  PackagingType,
  UserRole,
} from '../types/secondserve';
import {
  inferAllergensForDish,
  isListingClaimable,
  parseSurplusFoodLocal,
  sanitizeText,
  sortListingsByUrgency,
} from './foodParser.ts';
import { buildGoogleMapsDirectionsUrl, haversineDistanceKm } from './geoDirections.ts';

export interface AssistantSearchArgs {
  query?: string;
  diet?: 'all' | DietType;
  corridorZone?: string;
  excludeAllergen?: AllergenType;
  maxPortionsNeeded?: number;
  userRole?: UserRole;
  userLat?: number | null;
  userLng?: number | null;
}

export interface AssistantListingMatch {
  id: string;
  dishName: string;
  donorName: string;
  neighborhood: string;
  corridorZone: string;
  venueMode: 'open' | 'ngo_only';
  diet: DietType;
  packaging: string;
  allergens: AllergenType[];
  remainingPortions: number;
  minutesLeft: number;
  distanceKm: number | null;
  directionsUrl: string;
  eligibleForUser: boolean;
}

export interface DonorConversationDraft {
  dishName: string;
  portions: number;
  weightKg: number;
  diet: DietType;
  packaging: PackagingType;
  locationNote: string;
  expiresInMinutes: number;
  allergens: AllergenType[];
  freshnessAttested: boolean;
  chefAllergenConfirmed: boolean;
  hasTimeWindow: boolean;
  hasGateLocation: boolean;
  readyToPublish: boolean;
  missingQuestions: string[];
}

export function detectMessageLanguage(
  rawMessage: string,
  fallbackLanguage: Language
): { language: Language; explicitSwitch: boolean } {
  const msg = (rawMessage || '').trim();
  if (!msg) return { language: fallbackLanguage, explicitSwitch: false };

  // 1. Explicit request to switch language
  if (
    /(?:talk|speak|reply|chat|switch|change|write|converse|bat|baat)\b.*\b(hindi|हिन्दी|हिंदी)\b|\b(hindi|हिन्दी|हिंदी)\b\s*(?:mein|me|me baat|mein baat|me bolo|mein bolo|bolo|boliye|please|plz)\b|हिंदी में|हिन्दी में/i.test(
      msg
    )
  ) {
    return { language: 'hi', explicitSwitch: true };
  }
  if (
    /(?:talk|speak|reply|chat|switch|change|write|bol|bola)\b.*\b(marathi|मराठी)\b|\b(marathi|मराठी)\b\s*(?:madhe|madhye|mein|me|bola|bol|please)\b|मराठीत|मराठी मध्ये/i.test(
      msg
    )
  ) {
    return { language: 'mr', explicitSwitch: true };
  }
  if (
    /(?:talk|speak|reply|chat|switch|change|write|bolo|vaat)\b.*\b(gujarati|ગુજરાતી)\b|\b(gujarati|ગુજરાતી)\b\s*(?:ma|maa|mein|me|bolo|vaat|please)\b|ગુજરાતીમાં/i.test(
      msg
    )
  ) {
    return { language: 'gu', explicitSwitch: true };
  }
  if (
    /(?:talk|speak|reply|chat|switch|change|write)\b.*\benglish\b|\benglish\s+(?:mein|me|please|plz)\b/i.test(
      msg
    )
  ) {
    return { language: 'en', explicitSwitch: true };
  }

  // 2. Native script auto-detection
  if (/[\u0A80-\u0AFF]/.test(msg)) {
    return { language: 'gu', explicitSwitch: false };
  }
  if (/[\u0900-\u097F]/.test(msg)) {
    const isMarathi =
      /\u0933|\b(?:आहे|आहेत|नाही|माझ्या|मला|तुम्ही|बोला|जेवण|कुठे|किती|शिल्लक|द्या|मदत करा)\b/.test(
        msg
      );
    return { language: isMarathi ? 'mr' : 'hi', explicitSwitch: false };
  }

  // 3. Romanized conversational Hindi / Marathi / Gujarati sentences
  if (
    /\b(?:mujhe|chahiye|kaha milega|kahan milega|bacha hai|bachi hai|karna hai|kitne baje|batao|boliye|namaste|dhanyawad|shukriya|mera naam|aap kaise)\b/i.test(
      msg
    )
  ) {
    return { language: 'hi', explicitSwitch: false };
  }
  if (
    /\b(?:majhya kade|mala pahije|kuthe aahe|jevan aahe|kasa aahat|dhanyavad)\b/i.test(msg)
  ) {
    return { language: 'mr', explicitSwitch: false };
  }
  if (/\b(?:mara pase|mane joie|kya chhe|ketla vage|kem cho|aabhar)\b/i.test(msg)) {
    return { language: 'gu', explicitSwitch: false };
  }

  return { language: fallbackLanguage, explicitSwitch: false };
}

export function isLanguageSwitchOnlyCommand(rawMessage: string): boolean {
  const clean = rawMessage.trim();
  if (clean.length > 85) return false;
  return /^(?:please\s+)?(?:can you\s+|could you\s+)?(?:talk|speak|chat|reply|switch|change|bolo|bola)(?:\s+(?:to me|with me|now))?\s*(?:to|in|into|mein|me|madhe|ma)?\s*(?:hindi|english|marathi|gujarati|हिन्दी|हिंदी|मराठी|ગુજરાતી)(?:\s*(?:mein|me|madhe|ma|please|plz|now|karo|bolo|boliye|bola))?[?!.]*$/i.test(
    clean
  ) || /^(?:hindi|marathi|gujarati|english)\s*(?:mein|me|madhe|ma)?\s*(?:baat karo|bolo|boliye|bola|vaat karo|please)[?!.]*$/i.test(
    clean
  );
}

export function isDonorDonationMessage(rawMessage: string, hasActiveDraft: boolean): boolean {
  const lower = rawMessage.toLowerCase();
  const explicitDonate =
    /\b(donate|surplus|leftover|have left|left with|extra food|extra meals|share meals|post a batch|create donation|list food|bacha hai|bachi hai|bacha hua|दान|वाटप|દાન)\b/i.test(
      lower
    );
  if (explicitDonate) return true;

  if (hasActiveDraft) {
    const switchingAway =
      /\b(find meals|search meals|near me|directions|show feed|who is open|veg meals near|close draft|cancel draft)\b/i.test(
        lower
      );
    return !switchingAway;
  }
  return false;
}

export function analyzeConversationalDonorTurn(params: {
  message: string;
  language: Language;
  existingDraft?: DonorConversationDraft | null;
  defaultLocation?: string;
  userRole: UserRole;
}): {
  draft: DonorConversationDraft;
  reply: string;
  shouldAutoPublish: boolean;
} {
  const { message, language, existingDraft, defaultLocation = 'Main Kitchen Counter', userRole } = params;
  const clean = sanitizeText(message, 320);
  const lower = clean.toLowerCase();
  const prev = existingDraft ?? null;

  const parsed = parseSurplusFoodLocal(clean, prev?.locationNote || defaultLocation);

  // Detect explicit slot details in this turn
  const hasExplicitTime =
    /\b(?:till|until|by|before|tak)\s+\d{1,2}|\bin\s+\d{1,3}\s*(?:hr|hrs|hour|hours|min|mins|minutes|ghante)\b|\b\d{1,2}\s*(?:am|pm|baje)\b/i.test(
      clean
    );
  const hasExplicitGate =
    /\b(?:at|near|from|gate|hall|counter|dock|bay|window|canteen|reception|kitchen)\b/i.test(clean) &&
    !/\b(?:at home|for donate)\b/i.test(lower);

  const confirmsSafety =
    /\b(fresh|safe|no allergen|allergen|verified|confirm|confirmed|attest|attested|clean|hot|taaza|ताज़ा|तैयार|सुरक्षित|स्वच्छ|તાજું|સુરક્ષित|yes fresh|yes it is fresh|haan)\b/i.test(
      lower
    );
  const confirmsPublish =
    /\b(yes|yeah|yep|sure|ok|okay|publish|create|post|go ahead|do it|haan|ha|kar do|banao|publish karo|करा|પ્રકાશિત)\b/i.test(
      lower
    );
  const rejectsAllergenFree = /\b(contains?|has|with)\s+(dairy|milk|paneer|ghee|gluten|wheat|nuts|cashew|peanut|soy)\b/i.test(
    lower
  );

  // Preserve good dish name & portions across multi-turn answers ("Gate 2 till 11 pm, yes fresh")
  const hasDishSignals =
    /\b\d+\s*(?:packs?|plates?|thalis?|portions?|boxes?|kg|trays?)\b/i.test(clean) ||
    /\b(rice|dal|roti|thali|poha|biryani|pulao|khichdi|paneer|sabzi|egg|chicken|chapati|bhakri|idli|dosa|food|meal|meals|curry)\b/i.test(
      lower
    );

  const hasExplicitQuantity =
    /\b\d+(?:\.\d+)?\s*(?:portions?|plates?|thalis?|dabbas?|boxes?|packs?|packets?|meals?|trays?|kg|kgs|logon)\b/i.test(
      clean
    );

  const dishName = prev && !hasDishSignals ? prev.dishName : parsed.dishName;
  const portions = prev && !hasExplicitQuantity ? prev.portions : parsed.portions;
  const weightKg = Number((portions * 0.4).toFixed(1));
  const diet: DietType =
    prev && !/\b(veg|non[- ]?veg|chicken|mutton|fish|egg|anda|bhurji|vegan)\b/i.test(lower)
      ? prev.diet
      : parsed.diet;
  const packaging: PackagingType =
    prev && !/\b(pack|packed|dabba|vessel|bulk|tray|box)\b/i.test(lower)
      ? prev.packaging
      : parsed.packaging;

  let locationNote = prev ? prev.locationNote : defaultLocation;
  if (hasExplicitGate && parsed.locationNote !== defaultLocation) {
    locationNote = parsed.locationNote;
  } else if (prev && !hasDishSignals && !hasExplicitTime && clean.length >= 4 && clean.length <= 60 && !confirmsPublish && !confirmsSafety) {
    // Direct short answer to "Which pickup counter?" like "Banquet Gate 2"
    locationNote = clean;
  }

  const expiresInMinutes = hasExplicitTime
    ? parsed.expiresInMinutes
    : prev?.expiresInMinutes ?? 120;

  const combinedAllergens = Array.from(
    new Set([
      ...(prev?.allergens || []),
      ...inferAllergensForDish(dishName),
      ...(rejectsAllergenFree ? inferAllergensForDish(clean) : []),
    ])
  );

  const hasTimeWindow = Boolean(prev?.hasTimeWindow || hasExplicitTime);
  const hasGateLocation = Boolean(
    prev?.hasGateLocation || hasExplicitGate || (prev && locationNote !== defaultLocation)
  );
  const freshnessAttested = Boolean(prev?.freshnessAttested || confirmsSafety);
  const chefAllergenConfirmed = Boolean(
    prev?.chefAllergenConfirmed || confirmsSafety || (prev && confirmsPublish && prev.hasTimeWindow)
  );

  const missingQuestions: string[] = [];
  if (!hasGateLocation) missingQuestions.push('gate');
  if (!hasTimeWindow) missingQuestions.push('time');
  if (!freshnessAttested || !chefAllergenConfirmed) missingQuestions.push('safety');

  const readyToPublish = freshnessAttested && chefAllergenConfirmed;
  const shouldAutoPublish = Boolean(
    userRole === 'donor' && readyToPublish && confirmsPublish
  );

  const draft: DonorConversationDraft = {
    dishName,
    portions,
    weightKg,
    diet,
    packaging,
    locationNote,
    expiresInMinutes,
    allergens: combinedAllergens,
    freshnessAttested,
    chefAllergenConfirmed,
    hasTimeWindow,
    hasGateLocation,
    readyToPublish,
    missingQuestions,
  };

  let reply = '';
  if (userRole !== 'donor') {
    const guestReplies: Record<Language, string> = {
      en: `I'd love to help share those ${portions} portions of ${dishName} (~${weightKg} kg)! I've prepared the batch draft here — sign in with a Food Donor kitchen account so I can ask for your gate time and publish it live for nearby receivers.`,
      hi: `यह बहुत अच्छी पहल है — ${dishName} के ${portions} हिस्से (~${weightKg} kg) ज़रूरतमंदों तक पहुँच सकते हैं! मैंने ड्राफ्ट तैयार कर दिया है, कृपया अपने रसोई दाता (Food Donor) खाते से साइन इन करें ताकि मैं इसे लाइव कर सकूँ।`,
      mr: `खूप छान — ${dishName} चे ${portions} भाग (~${weightKg} kg) आपण नक्की शेअर करू शकतो! मी मसुदा तयार केला आहे, कृपया तुमच्या किचन डोनर खात्यातून साइन इन करा म्हणजे मी हा बॅच थेट प्रकाशित करू शकेन.`,
      gu: `ખૂબ સરસ — ${dishName} ના ${portions} ભાગ (~${weightKg} kg) આપણે જરૂર વહેંચી શકીએ છીએ! મેં ડ્રાફ્ટ તૈયાર કર્યો છે, કૃપા કરીને તમારા ફૂડ ડોનર ખાતાથી સાઇન ઇન કરો જેથી હું તેને લાઇવ પ્રકાશિત કરી શકું.`,
    };
    return { draft, reply: guestReplies[language], shouldAutoPublish: false };
  }

  if (shouldAutoPublish) {
    const doneReplies: Record<Language, string> = {
      en: `Done! I've published your ${portions} portions of ${dishName} at ${locationNote} (safe for ${expiresInMinutes} min) to the live Mumbai feed.`,
      hi: `हो गया! मैंने ${locationNote} से ${dishName} के ${portions} हिस्से (${expiresInMinutes} मिनट के लिए सुरक्षित) लाइव मुंबई फ़ीड पर प्रकाशित कर दिए हैं।`,
      mr: `झाले! मी ${locationNote} येथून ${dishName} चे ${portions} भाग (${expiresInMinutes} मिनिटांसाठी सुरक्षित) थेट मुंबई फीडवर प्रकाशित केले आहेत.`,
      gu: `થઈ ગયું! મેં ${locationNote} ખાતેથી ${dishName} ના ${portions} ભાગ (${expiresInMinutes} મિનિટ માટે સુરક્ષિત) લાઇવ મુંબઈ ફીડ પર પ્રકાશિત કર્યા છે.`,
    };
    return { draft, reply: doneReplies[language], shouldAutoPublish: true };
  }

  if (missingQuestions.length === 0) {
    const confirmReplies: Record<Language, string> = {
      en: `Everything looks great for ${portions} portions of ${dishName} at ${locationNote} (safe ${expiresInMinutes}m). Say "Yes, publish it" or tap Publish Live below and I'll send it to nearby receivers right away.`,
      hi: `सब तैयार है — ${locationNote} से ${dishName} के ${portions} हिस्से (${expiresInMinutes} मिनट तक)। बस "हाँ, प्रकाशित करें" कहें या नीचे Publish Live पर टैप करें।`,
      mr: `सर्व तपशील तयार आहेत — ${locationNote} येथून ${dishName} चे ${portions} भाग (${expiresInMinutes} मिनिटांसाठी). फक्त "हो, प्रकाशित करा" म्हणा किंवा खाली टॅप करा.`,
      gu: `બધી વિગતો તૈયાર છે — ${locationNote} ખાતેથી ${dishName} ના ${portions} ભાગ (${expiresInMinutes} મિનિટ સુધી). બસ "હા, પ્રકાશિત કરો" કહો અથવા નીચે ટેપ કરો.`,
    };
    reply = confirmReplies[language];
  } else {
    const askListEn: string[] = [];
    if (!hasGateLocation) askListEn.push('which counter or gate receivers should use');
    if (!hasTimeWindow) askListEn.push('until what time it is safe to serve (e.g. till 11 PM)');
    if (!freshnessAttested || !chefAllergenConfirmed) {
      askListEn.push('confirmation that it is freshly held with allergens checked');
    }

    const joinedEn =
      askListEn.length === 1
        ? askListEn[0]
        : `${askListEn.slice(0, -1).join(', ')}, and ${askListEn[askListEn.length - 1]}`;

    const slotReplies: Record<Language, string> = {
      en: `Wonderful — ${portions} portions of ${dishName} (~${weightKg} kg, ${diet.replace('_', '-')}) can help neighbors tonight! Before I publish it, please tell me ${joinedEn}.`,
      hi: `बहुत बढ़िया — ${dishName} के ${portions} हिस्से (~${weightKg} kg) आज कई लोगों की मदद कर सकते हैं! इसे लाइव करने से पहले कृपया बताएं: ${
        !hasGateLocation ? 'पिकअप काउंटर/गेट कौन सा है, ' : ''
      }${!hasTimeWindow ? 'यह कितने बजे तक सुरक्षित रहेगा, ' : ''}और क्या आप पुष्टि करते हैं कि भोजन ताज़ा व सुरक्षित है?`,
      mr: `खूप छान — ${dishName} चे ${portions} भाग (~${weightKg} kg) आज गरजूंना मदत करू शकतात! प्रकाशित करण्यापूर्वी कृपया सांगा: ${
        !hasGateLocation ? 'पिकअप गेट/काउंटर कोणता आहे, ' : ''
      }${!hasTimeWindow ? 'जेवण किती वाजेपर्यंत सुरक्षित राहील, ' : ''}आणि ते ताजे व सुरक्षित असल्याची खात्री देता का?`,
      gu: `ખૂબ સરસ — ${dishName} ના ${portions} ભાગ (~${weightKg} kg) આજે જરૂરિયાતમંદોને મદદ કરી શકે છે! પ્રકાશિત કરતાં પહેલાં કૃપા કરીને જણાવો: ${
        !hasGateLocation ? 'પિકઅપ કાઉન્ટર/ગેટ કયો છે, ' : ''
      }${!hasTimeWindow ? 'તે કેટલા વાગ્યા સુધી સુરક્ષિત રહેશે, ' : ''}અને શું તમે તેની તાજગી અને એલર્જીની પુષ્ટિ કરો છો?`,
    };
    reply = slotReplies[language];
  }

  return { draft, reply, shouldAutoPublish: false };
}

export function searchActiveMealsForAssistant(
  listings: FoodListing[],
  args: AssistantSearchArgs,
  nowMs = Date.now()
): AssistantListingMatch[] {
  const active = sortListingsByUrgency(listings, nowMs);
  const q = (args.query || '').toLowerCase().trim();
  const zone = (args.corridorZone || '').toLowerCase().trim();

  const filtered = active.filter((item) => {
    if (args.diet && args.diet !== 'all' && item.diet !== args.diet) return false;
    if (args.excludeAllergen && item.allergens.includes(args.excludeAllergen)) return false;
    if (
      zone &&
      !item.corridorZone.toLowerCase().includes(zone) &&
      !item.neighborhood.toLowerCase().includes(zone)
    ) {
      return false;
    }
    if (q) {
      const hay = `${item.dishName} ${item.donorName} ${item.neighborhood} ${item.corridorZone} ${item.diet}`.toLowerCase();
      const tokens = q.split(/\s+/).filter((t) => t.length >= 2);
      const anyHit = tokens.some((tok) => hay.includes(tok));
      if (!anyHit && tokens.length > 0) return false;
    }
    return isListingClaimable(item, nowMs);
  });

  const mapped: AssistantListingMatch[] = filtered.map((item) => {
    const distanceKm = haversineDistanceKm(
      args.userLat,
      args.userLng,
      item.geoLat,
      item.geoLng
    );
    const eligibleForUser =
      item.venueMode === 'open' || args.userRole === 'ngo' || args.userRole === 'admin';
    return {
      id: item.id,
      dishName: item.dishName,
      donorName: item.donorName,
      neighborhood: item.neighborhood,
      corridorZone: item.corridorZone,
      venueMode: item.venueMode,
      diet: item.diet,
      packaging: item.packaging,
      allergens: item.allergens,
      remainingPortions: item.remainingPortions,
      minutesLeft: Math.max(1, Math.round((item.expiresAt - nowMs) / 60_000)),
      distanceKm,
      directionsUrl: buildGoogleMapsDirectionsUrl({
        destLat: item.geoLat,
        destLng: item.geoLng,
        destLabel: `${item.donorName}, ${item.neighborhood}`,
        originLat: args.userLat,
        originLng: args.userLng,
      }),
      eligibleForUser,
    };
  });

  if (args.userLat && args.userLng) {
    mapped.sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
  }

  return mapped.slice(0, 5);
}

export function buildLocalAssistantFallback(
  message: string,
  language: Language,
  listings: FoodListing[],
  userRole: UserRole,
  userLat?: number | null,
  userLng?: number | null,
  existingDonorDraft?: DonorConversationDraft | null,
  defaultKitchenLocation?: string
): {
  reply: string;
  matches: AssistantListingMatch[];
  suggestedFilter?: { diet?: 'all' | DietType; channel?: 'all' | 'open' | 'ngo_only' };
  suggestedLanguage?: Language;
  donorDraft?: DonorConversationDraft;
  shouldAutoPublish?: boolean;
} {
  const detected = detectMessageLanguage(message, language);
  const activeLang = detected.language;
  const suggestedLanguage = activeLang !== language || detected.explicitSwitch ? activeLang : undefined;

  if (isLanguageSwitchOnlyCommand(message)) {
    const confirmLang: Record<Language, string> = {
      en: "Of course! I'll speak with you in English from now on. How can I help you find or donate meals today?",
      hi: 'बिल्कुल! अब से मैं आपसे हिंदी में बात करूँगी। बताइए, क्या आप नज़दीकी भोजन ढूँढ रहे हैं या अतिरिक्त खाना साझा करना चाहते हैं?',
      mr: 'नक्कीच! आतापासून मी तुमच्याशी मराठीत बोलेन. सांगा, तुम्हाला जवळचे जेवण शोधायचे आहे की अतिरिक्त अन्न दान करायचे आहे?',
      gu: 'ચોક્કસ! હવેથી હું તમારી સાથે ગુજરાતીમાં વાત કરીશ. કહો, તમારે નજીકનું ભોજન શોધવું છે કે વધારાનું ભોજન વહેંચવું છે?',
    };
    return {
      reply: confirmLang[activeLang],
      matches: [],
      suggestedLanguage: activeLang,
    };
  }

  if (isDonorDonationMessage(message, Boolean(existingDonorDraft))) {
    const turn = analyzeConversationalDonorTurn({
      message,
      language: activeLang,
      existingDraft: existingDonorDraft,
      defaultLocation: defaultKitchenLocation,
      userRole,
    });
    return {
      reply: turn.reply,
      matches: [],
      suggestedLanguage,
      donorDraft: turn.draft,
      shouldAutoPublish: turn.shouldAutoPublish,
    };
  }

  const lower = message.toLowerCase();
  let diet: 'all' | DietType = 'all';
  if (/\b(vegan|plant)\b/i.test(lower)) diet = 'vegan';
  else if (/\b(eggs?|anda|bhurji|omelette|अंडा|अंडी)\b/i.test(lower)) diet = 'egg';
  else if (/\b(non[- ]?veg|chicken|biryani|mutton|meat|fish|मांसाहारी)\b/i.test(lower)) diet = 'non_veg';
  else if (/\b(veg|vegetarian|thali|khichdi|poha|shakahari|शाकाहारी|શાકાહારી)\b/i.test(lower)) diet = 'veg';

  let zone = '';
  for (const candidate of ['kandivali', 'borivali', 'malad', 'andheri', 'bkc', 'bandra']) {
    if (lower.includes(candidate)) {
      zone = candidate;
      break;
    }
  }

  let matches = searchActiveMealsForAssistant(
    listings,
    {
      query: lower,
      diet,
      corridorZone: zone || undefined,
      userRole,
      userLat,
      userLng,
    },
    Date.now()
  );

  if (matches.length === 0) {
    matches = searchActiveMealsForAssistant(
      listings,
      { diet, userRole, userLat, userLng },
      Date.now()
    );
  }

  if (matches.length === 0) {
    const emptyMsgs: Record<Language, string> = {
      en: 'No active surplus batches matched right now. Check back shortly as evening kitchens close.',
      hi: 'अभी कोई सक्रिय भोजन बैच उपलब्ध नहीं मिला। कृपया थोड़ी देर में दोबारा देखें।',
      mr: 'सध्या कोणतेही सक्रिय अन्न बॅच उपलब्ध नाहीत. कृपया थोड्या वेळाने पुन्हा पहा.',
      gu: 'હાલ કોઈ સક્રિય ભોજન બેચ ઉપલબ્ધ નથી. કૃપા કરીને થોડી વારમાં ફરી જુઓ.',
    };
    return { reply: emptyMsgs[activeLang], matches: [], suggestedLanguage };
  }

  const top = matches[0];
  const distText =
    top.distanceKm === null
      ? ''
      : top.distanceKm === 0
      ? ' · nearby'
      : ` · ${top.distanceKm} km away`;
  const portionWord = top.remainingPortions === 1 ? 'portion' : 'portions';
  const replies: Record<Language, string> = {
    en: `Here is what's fresh right now: ${top.dishName} at ${top.donorName} in ${top.neighborhood}${distText} — ${top.remainingPortions} ${portionWord} left for ${top.minutesLeft} min.`,
    hi: `अभी ${top.donorName} (${top.neighborhood}${distText}) पर ${top.dishName} ताज़ा उपलब्ध है — ${top.remainingPortions} हिस्से अगले ${top.minutesLeft} मिनट के लिए बाकी हैं।`,
    mr: `सध्या ${top.donorName} (${top.neighborhood}${distText}) येथे ${top.dishName} उपलब्ध आहे — ${top.remainingPortions} वाट्या पुढील ${top.minutesLeft} मिनिटांसाठी शिल्लक आहेत.`,
    gu: `હાલ ${top.donorName} (${top.neighborhood}${distText}) ખાતે ${top.dishName} ઉપલબ્ધ છે — ${top.remainingPortions} ભાગ આગામી ${top.minutesLeft} મિનિટ માટે બાકી છે.`,
  };

  return {
    reply: replies[activeLang],
    matches: matches.slice(0, 3),
    suggestedFilter: diet !== 'all' ? { diet } : undefined,
    suggestedLanguage,
  };
}
