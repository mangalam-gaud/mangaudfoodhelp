import type { Language, TranslatedFields } from '../types/secondserve';
import { canonicalizeIndicFoodText, sanitizeText } from './foodParser.ts';

type TargetLang = Exclude<Language, 'en'>;

const NEIGHBORHOOD_MAP: Array<[RegExp, Record<TargetLang, string>]> = [
  [/Kandivali West/i, { hi: 'कांदिवली पश्चिम', mr: 'कांदिवली पश्चिम', gu: 'કાંદિવલી પશ્ચિમ' }],
  [/Kandivali East/i, { hi: 'कांदिवली पूर्व', mr: 'कांदिवली पूर्व', gu: 'કાંદિવલી પૂર્વ' }],
  [/Kandivali/i, { hi: 'कांदिवली', mr: 'कांदिवली', gu: 'કાંદિવલી' }],
  [/Borivali West/i, { hi: 'बोरीवली पश्चिम', mr: 'बोरिवली पश्चिम', gu: 'બોરીવલી પશ્ચિમ' }],
  [/Borivali/i, { hi: 'बोरीवली', mr: 'बोरिवली', gu: 'બોરીવલી' }],
  [/Malad West/i, { hi: 'मलाड पश्चिम', mr: 'मालाड पश्चिम', gu: 'મલાડ પશ્ચિમ' }],
  [/Malad/i, { hi: 'मलाड', mr: 'मालाड', gu: 'મલાડ' }],
  [/Andheri East/i, { hi: 'अंधेरी पूर्व', mr: 'अंधेरी पूर्व', gu: 'અંધેરી પૂર્વ' }],
  [/Andheri/i, { hi: 'अंधेरी', mr: 'अंधेरी', gu: 'અંધેરી' }],
  [/Bandra Kurla Complex|BKC/i, { hi: 'बीकेसी (BKC)', mr: 'बीकेसी (BKC)', gu: 'BKC બાંદ્રા' }],
  [/Goregaon/i, { hi: 'गोरेगांव', mr: 'गोरेगाव', gu: 'ગોરેગાંવ' }],
];

const DISH_PHRASE_MAP: Array<[RegExp, Record<TargetLang, string>]> = [
  [/Vegetarian Thali/gi, { hi: 'शाकाहारी थाली', mr: 'शाकाहारी थाळी', gu: 'શાકાહારી થાળી' }],
  [/Dal Tadka/gi, { hi: 'दाल तड़का', mr: 'डाळ तडका', gu: 'દાળ તડકા' }],
  [/Aloo Gobhi/gi, { hi: 'आलू गोभी', mr: 'बटाटा फ्लॉवर', gu: 'બટાકા ફ્લાવર' }],
  [/Jeera Rice/gi, { hi: 'जीरा राइस', mr: 'जिरा भात', gu: 'જીરા રાઇસ' }],
  [/Steamed Rice/gi, { hi: 'उबले चावल', mr: 'गरम भात', gu: 'બાફેલા ભાત' }],
  [/Dal & Rice/gi, { hi: 'दाल और चावल', mr: 'वरण आणि भात', gu: 'દાળ અને ભાત' }],
  [/Kanda Poha/gi, { hi: 'कांदा पोहा', mr: 'कांदा पोहे', gu: 'કાંદા પૌઆ' }],
  [/Rajma Chawal/gi, { hi: 'राजमा चावल', mr: 'राजमा भात', gu: 'રાજમા ભાત' }],
  [/Moong Dal Khichdi/gi, { hi: 'मूंग दाल खिचड़ी', mr: 'मुग डाळ खिचडी', gu: 'મગ દાળ ખીચડી' }],
  [/Saffron Vegetable Pulao/gi, { hi: 'केसरी वेज पुलाव', mr: 'केशरी व्हेज पुलाव', gu: 'કેસરી વેજ પુલાવ' }],
  [/Paneer Makhani/gi, { hi: 'पनीर मखनी', mr: 'पनीर मखनी', gu: 'પનીર મખની' }],
  [/Banquet Chicken Dum Biryani/gi, { hi: 'चिकन दम बिरयानी', mr: 'चिकन दम बिर्याणी', gu: 'ચિકન દમ બિરયાની' }],
  [/Burhani Raita/gi, { hi: 'बुरहानी रायता', mr: 'बुरहाणी रायता', gu: 'બુરહાની રાયતા' }],
  [/Masala Egg Bhurji/gi, { hi: 'मसाला अंडा भुर्जी', mr: 'मसाला अंडी भुर्जी', gu: 'મસાલા ઈંડા ભુરજી' }],
  [/Egg Bhurji/gi, { hi: 'अंडा भुर्जी', mr: 'अंडी भुर्जी', gu: 'ઈંડા ભુરજી' }],
  [/Tandoori Roti/gi, { hi: 'तंदूरी रोटी', mr: 'तंदूरी रोटी', gu: 'તંદૂરી રોટી' }],
  [/Chapati \/ Roti/gi, { hi: 'चपाती / रोटी', mr: 'पोळी / चपाती', gu: 'રોટલી' }],
  [/Home-Style/gi, { hi: 'घर जैसा', mr: 'घरगुती', gu: 'ઘર જેવું' }],
  [/Fresh Vegetarian Meal Batch/gi, { hi: 'ताज़ा शाकाहारी भोजन बैच', mr: 'ताजे शाकाहारी जेवण बॅच', gu: 'તાજું શાકાહારી ભોજન બેચ' }],
  [/Roasted Papad/gi, { hi: 'भुना पापड़', mr: 'भाजलेला पापड', gu: 'શેકેલો પાપડ' }],
  [/Kadhi/gi, { hi: 'कढ़ी', mr: 'कढी', gu: 'કઢી' }],
  [/Bhakri Dabba Meal Pack/gi, { hi: 'भाकरी डब्बा भोजन पैक', mr: 'भाकरी डबा जेवण पॅक', gu: 'ભાખરી ડબ્બા ભોજન પેક' }],
  [/Meal Boxes/gi, { hi: 'भोजन बॉक्स', mr: 'जेवण बॉक्स', gu: 'ભોજન બોક્સ' }],
  [/Chapati Packs/gi, { hi: 'चपाती पैक', mr: 'पोळी पॅक', gu: 'રોટલી પેક' }],
  [/Trays/gi, { hi: 'ट्रे', mr: 'ट्रे', gu: 'ટ્રે' }],
  [/Vessels/gi, { hi: 'बर्तन', mr: 'भांडी', gu: 'વાસણો' }],
  [/Bowls/gi, { hi: 'कटोरे', mr: 'वाट्या', gu: 'વાટકા' }],
  [/Chicken/gi, { hi: 'चिकन', mr: 'चिकन', gu: 'ચિકન' }],
  [/Paneer/gi, { hi: 'पनीर', mr: 'पनीर', gu: 'પનીર' }],
  [/Veg/gi, { hi: 'शाकाहारी', mr: 'शाकाहारी', gu: 'શાકાહારી' }],
  [/Rotis?/gi, { hi: 'रोटी', mr: 'पोळी', gu: 'રોટલી' }],
  [/Phulka/gi, { hi: 'फुल्का रोटी', mr: 'फुलका पोळी', gu: 'ફુલકા રોટલી' }],
  [/Rice/gi, { hi: 'चावल', mr: 'भात', gu: 'ભાત' }],
  [/Dal/gi, { hi: 'दाल', mr: 'वरण', gu: 'દાળ' }],
  [/Sabzi/gi, { hi: 'सब्जी', mr: 'भाजी', gu: 'શાક' }],
  [/Khichdi/gi, { hi: 'खिचड़ी', mr: 'खिचडी', gu: 'ખીચડી' }],
  [/Thali/gi, { hi: 'थाली', mr: 'थाळी', gu: 'થાળી' }],
  [/and/gi, { hi: 'और', mr: 'आणि', gu: 'અને' }],
];

const PICKUP_PHRASE_MAP: Array<[RegExp, Record<TargetLang, string>]> = [
  [/Show Pickup Code to Counter Staff/gi, {
    hi: 'काउंटर स्टाफ को पिकअप कोड दिखाएं',
    mr: 'काउंटर कर्मचाऱ्यांना पिकअप कोड दाखवा',
    gu: 'કાઉન્ટર સ્ટાફને પિકઅપ કોડ બતાવો',
  }],
  [/Bring clean steel dabba/gi, {
    hi: 'साफ़ स्टील का डब्बा साथ लाएं',
    mr: 'स्वच्छ स्टीलचा डबा सोबत आणा',
    gu: 'સ્વચ્છ સ્ટીલનો ડબ્બો સાથે લાવો',
  }],
  [/Present NGO QR Pass to Security/gi, {
    hi: 'सुरक्षा कर्मी को NGO QR पास दिखाएं',
    mr: 'सुरक्षा रक्षकाला NGO QR पास दाखवा',
    gu: 'સુરક્ષા ગાર્ડને NGO QR પાસ બતાવો',
  }],
  [/Guard Desk Ping Required/gi, {
    hi: 'गार्ड डेस्क पर सूचना आवश्यक',
    mr: 'गार्ड डेस्कवर नोंदणी आवश्यक',
    gu: 'ગાર્ડ ડેસ્ક પર જાણ કરવી જરૂરી',
  }],
  [/Main Kitchen Counter|Kitchen Pickup Counter/gi, {
    hi: 'मुख्य रसोई पिकअप काउंटर',
    mr: 'मुख्य स्वयंपाकघर पिकअप काउंटर',
    gu: 'મુખ્ય રસોડું પિકઅપ કાઉન્ટર',
  }],
  [/Side Window/gi, { hi: 'साइड खिड़की', mr: 'बाजूची खिडकी', gu: 'સાઇડ બારી' }],
  [/Dabba Window beside Gate B/gi, {
    hi: 'गेट B के पास डब्बा खिड़की',
    mr: 'गेट B जवळील डबा खिडकी',
    gu: 'ગેટ B પાસે ડબ્બા બારી',
  }],
  [/Counter/gi, { hi: 'काउंटर', mr: 'काउंटर', gu: 'કાઉન્ટર' }],
  [/Gate/gi, { hi: 'गेट', mr: 'गेट', gu: 'ગેટ' }],
  [/Ground Floor Canteen/gi, {
    hi: 'भूतल कैंटीन',
    mr: 'तळमजला कॅन्टीन',
    gu: 'ગ્રાઉન્ડ ફ્લોર કેન્ટીન',
  }],
  [/Basement B1 Service Bay/gi, {
    hi: 'बेसमेंट B1 सर्विस बे',
    mr: 'बेसमेंट B1 सर्व्हिस बे',
    gu: 'બેઝમેન્ટ B1 સર્વિસ બે',
  }],
];

function applyReplacementTable(
  source: string,
  table: Array<[RegExp, Record<TargetLang, string>]>,
  lang: TargetLang
): string {
  let out = canonicalizeIndicFoodText(source);
  for (const [pattern, dict] of table) {
    out = out.replace(pattern, dict[lang]);
  }
  return out.replace(/\s+/g, ' ').trim();
}

export function translateListingFallback(
  listing: {
    dishName: string;
    neighborhood: string;
    serviceGateInstructions?: string;
  },
  targetLanguage: TargetLang
): TranslatedFields {
  const dishName = sanitizeText(
    applyReplacementTable(listing.dishName, DISH_PHRASE_MAP, targetLanguage),
    120
  );
  const neighborhood = sanitizeText(
    applyReplacementTable(listing.neighborhood, NEIGHBORHOOD_MAP, targetLanguage),
    60
  );
  const baseGate = listing.serviceGateInstructions || 'Kitchen Pickup Counter';
  const pickupNote = sanitizeText(
    applyReplacementTable(baseGate, PICKUP_PHRASE_MAP, targetLanguage),
    120
  );

  return {
    dishName: dishName || listing.dishName,
    neighborhood: neighborhood || listing.neighborhood,
    pickupNote,
  };
}
