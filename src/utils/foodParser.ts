import type {
  AllergenType,
  DietType,
  FoodListing,
  PackagingType,
  ParsedFoodDraft,
} from '../types/secondserve';

export interface DishPreset {
  id: string;
  label: string;
  dishName: string;
  diet: DietType;
  defaultPortions: number;
  kgPerPortion: number;
  defaultPackaging: PackagingType;
  allergens: AllergenType[];
}

export const DISH_PRESETS: DishPreset[] = [
  {
    id: 'veg-thali',
    label: 'Veg Thali Batch',
    dishName: 'Vegetarian Thali (Dal, Sabzi, Roti, Rice)',
    diet: 'veg',
    defaultPortions: 40,
    kgPerPortion: 0.42,
    defaultPackaging: 'pre_packed',
    allergens: ['dairy', 'gluten'],
  },
  {
    id: 'pulao-dal',
    label: 'Saffron Pulao & Dal',
    dishName: 'Saffron Vegetable Pulao & Dal Tadka',
    diet: 'veg',
    defaultPortions: 80,
    kgPerPortion: 0.38,
    defaultPackaging: 'bulk_vessels',
    allergens: ['dairy', 'nuts'],
  },
  {
    id: 'poha-breakfast',
    label: 'Kanda Poha / Upma',
    dishName: 'Kanda Poha & Chai Snack Boxes',
    diet: 'vegan',
    defaultPortions: 30,
    kgPerPortion: 0.25,
    defaultPackaging: 'dabba',
    allergens: ['nuts'],
  },
  {
    id: 'chicken-biryani',
    label: 'Chicken Biryani Trays',
    dishName: 'Banquet Chicken Dum Biryani & Raita',
    diet: 'non_veg',
    defaultPortions: 120,
    kgPerPortion: 0.45,
    defaultPackaging: 'bulk_vessels',
    allergens: ['dairy'],
  },
  {
    id: 'paneer-combo',
    label: 'Paneer Roti Combo',
    dishName: 'Paneer Makhani & Tandoori Roti Packs',
    diet: 'veg',
    defaultPortions: 35,
    kgPerPortion: 0.4,
    defaultPackaging: 'pre_packed',
    allergens: ['dairy', 'gluten', 'nuts'],
  },
  {
    id: 'egg-bhurji',
    label: 'Masala Egg Bhurji',
    dishName: 'Masala Egg Bhurji & Chapati Packs',
    diet: 'egg',
    defaultPortions: 30,
    kgPerPortion: 0.35,
    defaultPackaging: 'pre_packed',
    allergens: ['gluten'],
  },
];

const DISH_ALLERGEN_TEMPLATES: Array<{ keywords: RegExp; allergens: AllergenType[]; diet?: DietType }> = [
  { keywords: /paneer|makhan|ghee|raita|curd|dahi|kheer|lassi|cheese|butter|kadhi/i, allergens: ['dairy'] },
  { keywords: /roti|chapati|naan|paratha|bread|sandwich|pasta|pav|bhakri|thali|phulka/i, allergens: ['gluten'] },
  { keywords: /poha|biryani|pulao|korma|halwa|barfi|laddu|peanut|kaju|cashew|almond/i, allergens: ['nuts'] },
  { keywords: /manchurian|chilli|noodles|fried rice|tofu|soy/i, allergens: ['soy'] },
  { keywords: /\b(?:eggs?|omelette|omelet|bhurji|anda|eggetarian)\b/i, allergens: [], diet: 'egg' },
  { keywords: /chicken|mutton|fish|keema|prawns|meat|non[- ]?veg|murgh/i, allergens: [], diet: 'non_veg' },
];

const INDIC_DIGIT_MAP: Record<string, string> = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
  '૦': '0', '૧': '1', '૨': '2', '૩': '3', '૪': '4',
  '૫': '5', '૬': '6', '૭': '7', '૮': '8', '૯': '9',
};

const INDIC_TERM_REPLACEMENTS: Array<[RegExp, string]> = [
  // Multi-word dishes first
  [/वरण[\s-]*भात/g, 'Dal & Rice'],
  [/दाल[\s-]*चावल/g, 'Dal & Rice'],
  [/દાળ[\s-]*ભાત/g, 'Dal & Rice'],
  [/कांदा[\s-]*पोहे|कांदे[\s-]*पोहे/g, 'Kanda Poha'],
  [/कांदा[\s-]*पोहा/g, 'Kanda Poha'],
  [/કાંદા[\s-]*પૌઆ/g, 'Kanda Poha'],
  [/राजमा[\s-]*चावल/g, 'Rajma Chawal'],
  [/पनीर[\s-]*(?:मखनी|बटर\s*मसाला|मसाला)/g, 'Paneer Makhani'],
  [/मुग[\s-]*डाळ[\s-]*खिचडी|मूंग[\s-]*दाल[\s-]*खिचड़ी/g, 'Moong Dal Khichdi'],
  [/मग[\s-]*દાળ[\s-]*ખીચડી/g, 'Moong Dal Khichdi'],
  // Single dishes & ingredients
  [/तांदूळ|भात|चावल|ચોખા|ભાત/g, 'Steamed Rice'],
  [/वरण|डाळ|दाल|દાળ/g, 'Dal'],
  [/पोळ्या|पोळी|चपात्या|चपाती|रोट्या|रोटी|रोटियाँ|રોટલી/g, 'Chapati Roti'],
  [/भाकरी|ભાખરી/g, 'Bhakri'],
  [/भाजी|सब्जी|सब्ज़ी|શાક/g, 'Vegetable Sabzi'],
  [/खिचडी|खिचड़ी|ખીચડી/g, 'Khichdi'],
  [/थाळी|थाली|થાળી/g, 'Thali'],
  [/पुलाव|पलाव|પુલાવ/g, 'Vegetable Pulao'],
  [/बिर्याणी|बिरयानी|બિરયાની/g, 'Biryani'],
  [/पोहे|पोहा|પૌઆ/g, 'Poha'],
  [/पनीर|પનીર/g, 'Paneer'],
  [/राजमा|રાજમા/g, 'Rajma'],
  [/अंडी|अंडा|अंडे|ईंडा|ઈંડા/g, 'Egg Bhurji'],
  [/चिकन|ચિકન/g, 'Chicken'],
  [/मटण|मटन/g, 'Mutton'],
  [/मासे|मच्छी/g, 'Fish'],
  // Diet keywords
  [/शाकाहारी|व्हेज|શાકાહારી/g, 'veg'],
  [/मांसाहारी|नॉन[\s-]*व्हेज|માંસાહારી/g, 'non-veg'],
  [/वीगन|व्हेगन|વીગન/g, 'vegan'],
  // Quantities & packaging
  [/किलो|किग्रॅ|કિલો/g, 'kg'],
  [/ताटे|ताट|प्लेट्स|प्लेट|थालियां|થाली|થાળીઓ|वाट्या|वाटी|डबे|डबा|पॅकेट्स|पॅकेट|बॉक्स|पॅक्स|पाकीट|ભાગ|પેકેટ/g, 'plates'],
  [/डब्बा|टिफिन|ટિફિન/g, 'dabba'],
  // Time & filler words
  [/तासांपर्यंत|तास|घंटे|घंटा|કલાક/g, 'hrs'],
  [/मिनिटे|मिनिटांत|मिनट|મિનિટ/g, 'mins'],
  [/वाजेपर्यंत|पर्यंत|बजे तक|तक|સુધી|વાગ્યા સુધી/g, 'till'],
  [/शिल्लक आहे|शिल्लक आहेत|शिल्लक|उरलेले|बचा है|बची है|बचे हैं|उपलब्ध आहे|उपलब्ध है|बाकी छे|વધેલું છે/g, 'leftover'],
  [/आणि|और|तथा|अने|व/g, 'and'],
  [/मला|माझ्याकडे|माझ्या कडे|आमच्याकडे|आमच्या कडे|मेरे पास|हमारे पास|મારી પાસે|અમારી પાસે/g, 'we have'],
  [/दान करायचे आहे|दान करायचे|वाटायचे आहे|दान करना है|बांटना है|દાન કરવું છે|વહેંચવું છે/g, 'to donate'],
  [/गेट|ગેટ/g, 'Gate'],
  [/काउंटर|काउंटर/g, 'Counter'],
  [/हॉल|હોલ/g, 'Hall'],
  [/हॉटेल|होटल|હોટલ/g, 'Hotel'],
  [/कॅन्टीन|कैंटीन|કેન્ટીન/g, 'Canteen'],
  [/येथे|जवळ|के पास|नज़दीक|पासे/g, 'at'],
];

export function containsIndicScript(text: string): boolean {
  return /[\u0900-\u097F\u0A80-\u0AFF]/.test(text || '');
}

export function normalizeIndicDigits(raw: string): string {
  return raw.replace(/[०-९૦-૯]/g, (ch) => INDIC_DIGIT_MAP[ch] ?? ch);
}

export function canonicalizeIndicFoodText(raw: string): string {
  let out = normalizeIndicDigits(raw);
  for (const [pattern, replacement] of INDIC_TERM_REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }
  return out.replace(/\s+/g, ' ').trim();
}

export function sanitizeText(raw: string, maxLength = 240): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/(?:javascript|data|vbscript):/gi, '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function inferAllergensForDish(dishName: string): AllergenType[] {
  const normalized = canonicalizeIndicFoodText(dishName);
  const found = new Set<AllergenType>();
  for (const rule of DISH_ALLERGEN_TEMPLATES) {
    if (rule.keywords.test(normalized)) {
      for (const a of rule.allergens) found.add(a);
    }
  }
  return Array.from(found);
}

function parseTargetTimeMinutes(text: string, nowDate: Date): number {
  const inHours = text.match(/(?:\bin\s+)?(\d{1,2})\s*(?:hr|hrs|hour|hours|ghante)\b/i);
  if (inHours) {
    return Math.min(360, Math.max(30, Number(inHours[1]) * 60));
  }
  const inMins = text.match(/(?:\bin\s+)?(\d{2,3})\s*(?:min|mins|minutes|m)\b/i);
  if (inMins) {
    return Math.min(360, Math.max(25, Number(inMins[1])));
  }
  const tillMatch = text.match(/(?:till|until|by|before|tak)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm|baje)?/i);
  if (tillMatch) {
    let hour = Number(tillMatch[1]);
    const minute = tillMatch[2] ? Number(tillMatch[2]) : 0;
    const meridiem = tillMatch[3]?.toLowerCase();
    if (meridiem === 'pm' && hour < 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;
    if (!meridiem && hour >= 1 && hour <= 11 && nowDate.getHours() >= 12) {
      hour += 12;
    }
    const target = new Date(nowDate);
    target.setHours(hour, minute, 0, 0);
    let diffMin = Math.round((target.getTime() - nowDate.getTime()) / 60000);
    if (diffMin < 20) {
      diffMin += diffMin < -60 ? 24 * 60 : 120;
    }
    return Math.min(360, Math.max(30, diffMin));
  }
  return 120;
}

export function parseSurplusFoodLocal(
  rawInput: string,
  defaultLocation = 'Main Kitchen Counter',
  nowDate: Date = new Date()
): ParsedFoodDraft {
  const rawSanitized = sanitizeText(rawInput, 320);
  const clean = sanitizeText(canonicalizeIndicFoodText(rawSanitized), 320);

  let portions = 25;
  let weightKg = 10;
  const kgMatch = clean.match(/(\d+(?:\.\d+)?)\s*(?:kg|kilo|kgs)\b/i);
  const portionMatch = clean.match(/\b(\d{1,4})\s*(?:portions?|plates?|thalis?|dabbas?|boxes?|packs?|packets?|meals?|trays?|logon|logo)?\b/i);

  if (kgMatch && !clean.match(/\b(\d{1,4})\s*(?:portions?|plates?|thalis?|boxes?|packs?|packets?|meals?)\b/i)) {
    weightKg = Math.max(1, Math.min(300, Number(kgMatch[1])));
    portions = Math.max(5, Math.round(weightKg / 0.4));
  } else if (portionMatch) {
    portions = Math.max(1, Math.min(500, Number(portionMatch[1])));
    weightKg = Number((portions * 0.4).toFixed(1));
  }

  // Diet detection (including Egg & Hinglish/Indic canonicalized)
  let diet: DietType = 'veg';
  if (/\b(non[- ]?veg|chicken|mutton|fish|keema|murgh|prawns|meat|biryani non)\b/i.test(clean)) {
    diet = 'non_veg';
  } else if (/\b(eggs?|omelette|omelet|bhurji|anda|eggetarian)\b/i.test(clean)) {
    diet = 'egg';
  } else if (/\b(vegan|plant[- ]?based|dairy[- ]?free)\b/i.test(clean)) {
    diet = 'vegan';
  }

  // Packaging detection
  let packaging: PackagingType = portions >= 50 ? 'bulk_vessels' : 'pre_packed';
  if (/\b(dabba|own container|byoc|tiffin|balti|bartan)\b/i.test(clean)) {
    packaging = 'dabba';
  } else if (/\b(bulk|vessel|vessels|chafing|patila|handi|crate|trays?)\b/i.test(clean)) {
    packaging = 'bulk_vessels';
  } else if (/\b(pre[- ]?packed|packed|box|boxes|parcel|packs?|packets?)\b/i.test(clean)) {
    packaging = 'pre_packed';
  }

  // Location extraction
  let locationNote = sanitizeText(canonicalizeIndicFoodText(defaultLocation), 100);
  const locMatch = clean.match(/\b(?:at|near|from|gate|hall|counter)\s+([A-Za-z0-9\s-]{2,36}?)(?=,|\.|good|till|until|by|for|$)/i);
  if (locMatch && locMatch[1]) {
    locationNote = sanitizeText(locMatch[1], 80);
  }

  // Dish name cleanup into canonical English
  let dishCandidate = clean
    .replace(/\b(?:i\s+have\s+left|we\s+have\s+left|i\s+have|we\s+have|there\s+are|mere\s+paas|hamare\s+paas)\b/gi, '')
    .replace(/\b(?:i\s+want\s+to\s+donate|i\s+want\s+donate|want\s+to\s+donate|to\s+donate|donate\s+karna\s+hai|donate|for\s+donation)\b/gi, '')
    .replace(/\b(?:at|near|from)\s+[A-Za-z0-9\s-]{2,36}/gi, '')
    .replace(/\b(?:good\s+)?(?:till|until|by|before|tak)\s+\d{1,2}(?::\d{2})?\s*(?:am|pm|baje)?/gi, '')
    .replace(/(?:\bin\s+)?\d{1,3}\s*(?:hr|hrs|hour|hours|min|mins|minutes)\b/gi, '')
    .replace(/\b\d{1,4}\s*(?:portions?|plates?|packs?|packets?|boxes?|kg|kgs)\s*(?:of)?\b/gi, '')
    .replace(/\b(?:pre[- ]?packed|dabba|bulk\s*vessels?|ready|fresh|surplus|leftover|left|hai|bacha|bachi)\b/gi, '')
    .replace(/^[\s,.-]+|[\s,.-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip leftover Indic script if dish already contains translated English words
  if (/[A-Za-z]{3,}/.test(dishCandidate) && containsIndicScript(dishCandidate)) {
    dishCandidate = dishCandidate.replace(/[\u0900-\u097F\u0A80-\u0AFF]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  if (dishCandidate.length < 3 || containsIndicScript(dishCandidate)) {
    dishCandidate =
      diet === 'non_veg'
        ? 'Fresh Non-Veg Meal Batch'
        : diet === 'egg'
        ? 'Masala Egg Meal Batch'
        : 'Fresh Vegetarian Meal Batch';
  } else {
    dishCandidate = dishCandidate.charAt(0).toUpperCase() + dishCandidate.slice(1);
  }

  const allergens = inferAllergensForDish(clean);
  if (diet === 'vegan') {
    const idx = allergens.indexOf('dairy');
    if (idx !== -1) allergens.splice(idx, 1);
  }

  return {
    dishName: sanitizeText(dishCandidate, 90),
    portions,
    weightKg,
    diet,
    packaging,
    locationNote,
    expiresInMinutes: parseTargetTimeMinutes(clean, nowDate),
    allergens,
    confidence: 'local_backup',
    sanitizedSource: rawSanitized,
  };
}

export function getUrgencyLevel(expiresAtMs: number, nowMs: number): 'critical' | 'amber' | 'fresh' {
  const minsRemaining = (expiresAtMs - nowMs) / 60000;
  if (minsRemaining <= 45) return 'critical';
  if (minsRemaining <= 120) return 'amber';
  return 'fresh';
}

export function isListingClaimable(listing: FoodListing, nowMs: number): boolean {
  if (listing.status !== 'active') return false;
  if (!listing.freshnessAttested || !listing.chefAllergenConfirmed) return false;
  if (listing.remainingPortions <= 0) return false;
  if (listing.expiresAt <= nowMs) return false;
  return true;
}

export function sortListingsByUrgency(listings: FoodListing[], nowMs: number): FoodListing[] {
  return [...listings]
    .filter((l) => isListingClaimable(l, nowMs))
    .sort((a, b) => a.expiresAt - b.expiresAt);
}
