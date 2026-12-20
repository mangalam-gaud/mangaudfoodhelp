import type { AllergenType, DietType, Language, PackagingType, UserRole } from '../types/secondserve';

export const LANGUAGE_LABELS: Record<Language, { code: string; native: string; label: string }> = {
  en: { code: 'EN', native: 'English', label: 'English' },
  hi: { code: 'हिं', native: 'हिन्दी', label: 'Hindi' },
  mr: { code: 'मर', native: 'मराठी', label: 'Marathi' },
  gu: { code: 'ગુ', native: 'ગુજરાતી', label: 'Gujarati' },
};

export interface Dictionary {
  brandTitle: string;
  navFeed: string;
  navConsole: string;
  navImpact: string;
  signInJoin: string;
  signOut: string;
  profileLabel: string;
  heroEyebrow: string;
  heroHeadline: string;
  heroSubheadline: string;
  heroPrimaryCta: string;
  heroSecondaryCta: string;
  freeForeverBadge: string;
  sloganFoodForEveryone: string;
  openAllMeals: string;
  backToHome: string;
  portionsAvailableNow: string;
  mealsSaved: string;
  weightRescued: string;
  co2Prevented: string;
  activeVenues: string;
  liveFeedTitle: string;
  liveFeedSubtitle: string;
  filterAll: string;
  filterOpen: string;
  filterBulk: string;
  dietAll: string;
  dietVeg: string;
  dietEgg: string;
  dietNonVeg: string;
  dietVegan: string;
  excludeAllergens: string;
  portionsLeft: string;
  expiresIn: string;
  claimMeal: string;
  signInToClaim: string;
  ngoOnlyLocked: string;
  gateLockedBanner: string;
  gateHiddenNote: string;
  gateUnlockedNote: string;
  openMapsDirections: string;
  myPassesTitle: string;
  donorConsoleTitle: string;
  ngoConsoleTitle: string;
  adminConsoleTitle: string;
  quickPresets: string;
  smartPostLabel: string;
  smartPostPlaceholder: string;
  extractDetails: string;
  manualFormToggle: string;
  voiceSpeak: string;
  reviewSignOffTitle: string;
  freshnessCheckLabel: string;
  allergenCheckLabel: string;
  publishBatch: string;
  verifyHandoffTitle: string;
  markCollected: string;
  earlySoldOut: string;
  onMyWay: string;
  cancelGracefully: string;
  transferPass: string;
  tempCheckLabel: string;
  rejectTemp: string;
  breakdownReassign: string;
  roleLabel: string;
  activeBatchesLabel: string;
  containerLabel: string;
  allFormatsLabel: string;
  chefVerifiedLabel: string;
  allergensLabel: string;
  noneDeclaredLabel: string;
  workspaceGuestTitle: string;
  workspaceGuestSubtitle: string;
  impactTitle: string;
  impactSubtitle: string;
  partnerCol: string;
  corridorCol: string;
  mealsCol: string;
  weightCol: string;
  assistantTitle: string;
  assistantPlaceholder: string;
  roleNames: Record<UserRole, string>;
  dietLabels: Record<DietType, string>;
  packagingLabels: Record<PackagingType, string>;
  allergenLabels: Record<AllergenType, string>;
}

export const TRANSLATIONS: Record<Language, Dictionary> = {
  en: {
    brandTitle: 'Mangaud-FoodHelp',
    navFeed: 'Meals',
    navConsole: 'Workspace',
    navImpact: 'Impact',
    signInJoin: 'Sign In',
    signOut: 'Sign Out',
    profileLabel: 'Profile',
    heroEyebrow: 'Food for Everyone · Mumbai',
    heroHeadline: 'Surplus meals, shared before closing.',
    heroSubheadline: 'Fresh kitchens, relief NGOs, and neighbors connected live.',
    heroPrimaryCta: 'Browse Meals',
    heroSecondaryCta: 'Share Surplus',
    freeForeverBadge: 'Food for Everyone',
    sloganFoodForEveryone: 'Food for Everyone',
    openAllMeals: 'Open All Meals',
    backToHome: 'Back to Home',
    portionsAvailableNow: 'Portions Available Now',
    mealsSaved: 'Meals Shared',
    weightRescued: 'Food Saved (kg)',
    co2Prevented: 'CO2 Prevented (kg)',
    activeVenues: 'Active Kitchens',
    liveFeedTitle: 'Available Meals',
    liveFeedSubtitle: 'Soonest closing first.',
    filterAll: 'All',
    filterOpen: 'Community',
    filterBulk: 'NGO Bulk',
    dietAll: 'All Diets',
    dietVeg: 'Veg',
    dietEgg: 'Egg',
    dietNonVeg: 'Meat',
    dietVegan: 'Vegan',
    excludeAllergens: 'Exclude',
    portionsLeft: 'left',
    expiresIn: 'Closes in',
    claimMeal: 'Reserve',
    signInToClaim: 'Sign In to Reserve',
    ngoOnlyLocked: 'Verified NGOs Only',
    gateLockedBanner: 'Closing Soon (<15m)',
    gateHiddenNote: 'Pickup point unlocks after booking.',
    gateUnlockedNote: 'Pickup Point',
    openMapsDirections: 'Google Maps Directions',
    myPassesTitle: 'Pickup Passes',
    donorConsoleTitle: 'Kitchen Console',
    ngoConsoleTitle: 'NGO Dispatch',
    adminConsoleTitle: 'Trust Console',
    quickPresets: 'Quick Dish Presets',
    smartPostLabel: 'Describe surplus food (English or Hinglish)',
    smartPostPlaceholder: 'e.g. 40 veg thalis at Hall B, till 11 pm',
    extractDetails: 'Fill Form',
    manualFormToggle: 'Quick Entry',
    voiceSpeak: 'Voice',
    reviewSignOffTitle: 'Freshness & Allergen Check',
    freshnessCheckLabel: 'I confirm this food is untouched surplus held at safe temperature.',
    allergenCheckLabel: 'Allergens verified with kitchen staff.',
    publishBatch: 'Publish Meal Batch',
    verifyHandoffTitle: 'Verify Pickup Code',
    markCollected: 'Confirm Handoff',
    earlySoldOut: 'Sold Out Early',
    onMyWay: 'On My Way (7m)',
    cancelGracefully: 'Cancel',
    transferPass: 'Transfer Once',
    tempCheckLabel: 'Arrival Temp (°C)',
    rejectTemp: 'Reject Temp',
    breakdownReassign: 'Reassign Van',
    roleLabel: 'Account',
    activeBatchesLabel: 'batches',
    containerLabel: 'Format',
    allFormatsLabel: 'All Formats',
    chefVerifiedLabel: 'Chef Verified',
    allergensLabel: 'Allergens',
    noneDeclaredLabel: 'None',
    workspaceGuestTitle: 'Your Workspace',
    workspaceGuestSubtitle: 'Sign in to reserve meals, list surplus food, or review community partners.',
    impactTitle: 'Mumbai Impact',
    impactSubtitle: 'Verified meals shared across Mumbai neighborhoods.',
    partnerCol: 'Kitchen Partner',
    corridorCol: 'Area',
    mealsCol: 'Meals',
    weightCol: 'Weight',
    assistantTitle: 'FoodHelp Voice Guide',
    assistantPlaceholder: 'Ask about veg meals, nearby kitchens, or directions...',
    roleNames: {
      visitor: 'Guest Visitor',
      individual: 'Food Receiver',
      ngo: 'Verified NGO',
      donor: 'Food Donor',
      admin: 'Trust Coordinator',
    },
    dietLabels: {
      veg: 'Veg',
      egg: 'Egg',
      non_veg: 'Meat / Non-Veg',
      vegan: 'Vegan',
    },
    packagingLabels: {
      pre_packed: 'Pre-Packed',
      dabba: 'Bring Own Dabba',
      bulk_vessels: 'Bulk NGO Vessels',
    },
    allergenLabels: {
      dairy: 'Dairy',
      gluten: 'Gluten',
      nuts: 'Nuts',
      soy: 'Soy',
    },
  },
  hi: {
    brandTitle: 'Mangaud-FoodHelp',
    navFeed: 'भोजन',
    navConsole: 'कार्यक्षेत्र',
    navImpact: 'प्रभाव',
    signInJoin: 'साइन इन',
    signOut: 'साइन आउट',
    profileLabel: 'प्रोफ़ाइल',
    heroEyebrow: 'सभी के लिए भोजन · मुंबई',
    heroHeadline: 'रसोई बंद होने से पहले ताज़ा भोजन साझा करें।',
    heroSubheadline: 'मुंबई की रसोइयां, NGO और नागरिक एक साथ।',
    heroPrimaryCta: 'भोजन देखें',
    heroSecondaryCta: 'भोजन दान करें',
    freeForeverBadge: 'सभी के लिए भोजन · मुंबई',
    sloganFoodForEveryone: 'सभी के लिए भोजन',
    openAllMeals: 'सभी भोजन देखें',
    backToHome: 'होम पर लौटें',
    portionsAvailableNow: 'अभी उपलब्ध भोजन',
    mealsSaved: 'साझा किए भोजन',
    weightRescued: 'भोजन बचत (kg)',
    co2Prevented: 'CO2 बचत (kg)',
    activeVenues: 'सक्रिय रसोइयां',
    liveFeedTitle: 'उपलब्ध भोजन',
    liveFeedSubtitle: 'जल्द बंद होने वाले बैच पहले।',
    filterAll: 'सभी',
    filterOpen: 'सामुदायिक',
    filterBulk: 'NGO बल्क',
    dietAll: 'सभी',
    dietVeg: 'शाकाहारी',
    dietEgg: 'अंडा',
    dietNonVeg: 'मांसाहारी',
    dietVegan: 'वीगन',
    excludeAllergens: 'हटाएं',
    portionsLeft: 'शेष',
    expiresIn: 'शेष समय',
    claimMeal: 'आरक्षित करें',
    signInToClaim: 'आरक्षण के लिए साइन इन करें',
    ngoOnlyLocked: 'केवल सत्यापित NGO',
    gateLockedBanner: 'शीघ्र बंद (<15 मि)',
    gateHiddenNote: 'बुकिंग के बाद पिकअप स्थान दिखेगा।',
    gateUnlockedNote: 'पिकअप स्थान',
    openMapsDirections: 'Google Maps दिशा-निर्देश',
    myPassesTitle: 'पिकअप पास',
    donorConsoleTitle: 'रसोई कंसोल',
    ngoConsoleTitle: 'NGO डिस्पैच',
    adminConsoleTitle: 'ट्रस्ट कंसोल',
    quickPresets: 'त्वरित व्यंजन',
    smartPostLabel: 'भोजन विवरण लिखें (हिंदी / हिंग्लिश)',
    smartPostPlaceholder: 'उदा. 40 veg thalis at Hall B, till 11 pm',
    extractDetails: 'फॉर्म भरें',
    manualFormToggle: 'त्वरित प्रविष्टि',
    voiceSpeak: 'आवाज़',
    reviewSignOffTitle: 'ताज़गी और एलर्जी जांच',
    freshnessCheckLabel: 'मैं प्रमाणित करता हूँ कि यह भोजन ताज़ा और सुरक्षित तापमान पर रखा गया है।',
    allergenCheckLabel: 'रसोई की जानकारी के अनुसार एलर्जी की पुष्टि हो गई है।',
    publishBatch: 'भोजन साझा करें',
    verifyHandoffTitle: 'पिकअप कोड जांचें',
    markCollected: 'सुपुर्दगी पुष्टि',
    earlySoldOut: 'जल्दी समाप्त',
    onMyWay: 'आ रहा हूँ (7 मि)',
    cancelGracefully: 'रद्द करें',
    transferPass: 'पास ट्रांसफ़र',
    tempCheckLabel: 'तापमान (°C)',
    rejectTemp: 'अस्वीकार करें',
    breakdownReassign: 'पुनर्आवंटन',
    roleLabel: 'खाता',
    activeBatchesLabel: 'बैच',
    containerLabel: 'प्रारूप',
    allFormatsLabel: 'सभी प्रारूप',
    chefVerifiedLabel: 'शेफ सत्यापित',
    allergensLabel: 'एलर्जी',
    noneDeclaredLabel: 'कोई नहीं',
    workspaceGuestTitle: 'आपका कार्यक्षेत्र',
    workspaceGuestSubtitle: 'भोजन आरक्षित करने या साझा करने के लिए साइन इन करें।',
    impactTitle: 'मुंबई प्रभाव',
    impactSubtitle: 'मुंबई के क्षेत्रों में साझा किए गए सत्यापित भोजन।',
    partnerCol: 'रसोई भागीदार',
    corridorCol: 'क्षेत्र',
    mealsCol: 'भोजन',
    weightCol: 'वज़न',
    assistantTitle: 'FoodHelp आवाज़ सहायक',
    assistantPlaceholder: 'शाकाहारी भोजन, नज़दीकी रसोई या रास्ते के बारे में पूछें...',
    roleNames: {
      visitor: 'अतिथि',
      individual: 'भोजन प्राप्तकर्ता',
      ngo: 'सत्यापित NGO',
      donor: 'भोजन दाता',
      admin: 'ट्रस्ट समन्वयक',
    },
    dietLabels: {
      veg: 'शाकाहारी',
      egg: 'अंडा',
      non_veg: 'मांसाहारी',
      vegan: 'वीगन',
    },
    packagingLabels: {
      pre_packed: 'प्री-पैक्ड',
      dabba: 'अपना डब्बा लाएं',
      bulk_vessels: 'NGO बर्तन',
    },
    allergenLabels: {
      dairy: 'डेयरी',
      gluten: 'ग्लूटेन',
      nuts: 'मेवे',
      soy: 'सोया',
    },
  },
  mr: {
    brandTitle: 'Mangaud-FoodHelp',
    navFeed: 'जेवणे',
    navConsole: 'कार्यक्षेत्र',
    navImpact: 'प्रभाव',
    signInJoin: 'साइन इन',
    signOut: 'साइन आउट',
    profileLabel: 'प्रोफाइल',
    heroEyebrow: 'सर्वांसाठी अन्न · मुंबई',
    heroHeadline: 'स्वयंपाकघर बंद होण्यापूर्वी ताजे अन्न वाटा.',
    heroSubheadline: 'मुंबईची स्वयंपाकघरे, NGO आणि नागरिक एकत्र.',
    heroPrimaryCta: 'जेवणे पहा',
    heroSecondaryCta: 'अन्न दान करा',
    freeForeverBadge: 'सर्वांसाठी अन्न · मुंबई',
    sloganFoodForEveryone: 'सर्वांसाठी अन्न',
    openAllMeals: 'सर्व जेवणे पहा',
    backToHome: 'मुख्य पृष्ठावर जा',
    portionsAvailableNow: 'सध्या उपलब्ध जेवणे',
    mealsSaved: 'वाटलेली जेवणे',
    weightRescued: 'वजन बचत (kg)',
    co2Prevented: 'CO2 बचत (kg)',
    activeVenues: 'सक्रिय स्वयंपाकघरे',
    liveFeedTitle: 'उपलब्ध जेवणे',
    liveFeedSubtitle: 'लवकर बंद होणारे बॅच प्रथम.',
    filterAll: 'सर्व',
    filterOpen: 'समुदाय',
    filterBulk: 'NGO बल्क',
    dietAll: 'सर्व',
    dietVeg: 'शाकाहारी',
    dietEgg: 'अंडी',
    dietNonVeg: 'मांसाहारी',
    dietVegan: 'वीगन',
    excludeAllergens: 'वगळा',
    portionsLeft: 'शिल्लक',
    expiresIn: 'शिल्लक वेळ',
    claimMeal: 'आरक्षित करा',
    signInToClaim: 'बुक करण्यासाठी साइन इन करा',
    ngoOnlyLocked: 'फक्त सत्यापित NGO',
    gateLockedBanner: 'लवकरच बंद (<15 मि)',
    gateHiddenNote: 'आरक्षणानंतर पिकअप ठिकाण दिसते.',
    gateUnlockedNote: 'पिकअप ठिकाण',
    openMapsDirections: 'Google Maps मार्ग',
    myPassesTitle: 'पिकअप पास',
    donorConsoleTitle: 'दाता कन्सोल',
    ngoConsoleTitle: 'NGO डिस्पॅच',
    adminConsoleTitle: 'ट्रस्ट कन्सोल',
    quickPresets: 'जलद पदार्थ',
    smartPostLabel: 'अन्न माहिती लिहा (मराठी / हिंग्लिश)',
    smartPostPlaceholder: 'उदा. 40 veg thalis at Hall B, till 11 pm',
    extractDetails: 'फॉर्म भरा',
    manualFormToggle: 'जलद नोंद',
    voiceSpeak: 'आवाज',
    reviewSignOffTitle: 'ताजेपणा आणि अ‍ॅलर्जी तपासणी',
    freshnessCheckLabel: 'हे अन्न ताजे आणि सुरक्षित तापमानात साठवलेले आहे याची मी खात्री देतो.',
    allergenCheckLabel: 'अ‍ॅलर्जी घटकांची पडताळणी झाली आहे.',
    publishBatch: 'अन्न प्रकाशित करा',
    verifyHandoffTitle: 'पिकअप कोड तपासा',
    markCollected: 'हस्तांतरण पूर्ण करा',
    earlySoldOut: 'लवकर संपले',
    onMyWay: 'येत आहे (7 मि)',
    cancelGracefully: 'रद्द करा',
    transferPass: 'हस्तांतरित करा',
    tempCheckLabel: 'तापमान (°C)',
    rejectTemp: 'नाकारा',
    breakdownReassign: 'पुनर्वाटप',
    roleLabel: 'खाते',
    activeBatchesLabel: 'बॅच',
    containerLabel: 'प्रकार',
    allFormatsLabel: 'सर्व प्रकार',
    chefVerifiedLabel: 'शेफ प्रमाणित',
    allergensLabel: 'अ‍ॅलर्जी',
    noneDeclaredLabel: 'काहीही नाही',
    workspaceGuestTitle: 'तुमचे कार्यक्षेत्र',
    workspaceGuestSubtitle: 'अन्न आरक्षण किंवा मदतीसाठी साइन इन करा.',
    impactTitle: 'मुंबई प्रभाव',
    impactSubtitle: 'मुंबईतील विविध भागांत वाटलेली प्रमाणित जेवणे.',
    partnerCol: 'स्वयंपाकघर भागीदार',
    corridorCol: 'विभाग',
    mealsCol: 'जेवणे',
    weightCol: 'वजन',
    assistantTitle: 'FoodHelp आवाज सहाय्यक',
    assistantPlaceholder: 'शाकाहारी जेवण, जवळचे स्वयंपाकघर किंवा मार्गाबद्दल विचारा...',
    roleNames: {
      visitor: 'पाहुणे',
      individual: 'अन्न प्राप्तकर्ता',
      ngo: 'सत्यापित NGO',
      donor: 'अन्न दाता',
      admin: 'ट्रस्ट समन्वयक',
    },
    dietLabels: {
      veg: 'शाकाहारी',
      egg: 'अंडी',
      non_veg: 'मांसाहारी',
      vegan: 'वीगन',
    },
    packagingLabels: {
      pre_packed: 'प्री-पॅक्ड',
      dabba: 'स्वतःचा डबा आणा',
      bulk_vessels: 'NGO भांडी',
    },
    allergenLabels: {
      dairy: 'दुग्धजन्य',
      gluten: 'ग्लूटेन',
      nuts: 'सुका मेवा',
      soy: 'सोया',
    },
  },
  gu: {
    brandTitle: 'Mangaud-FoodHelp',
    navFeed: 'ભોજન',
    navConsole: 'કાર્યક્ષેત્ર',
    navImpact: 'અસર',
    signInJoin: 'સાઇન ઇન',
    signOut: 'સાઇન આઉટ',
    profileLabel: 'પ્રોફાઇલ',
    heroEyebrow: 'સૌ માટે ભોજન · મુંબઈ',
    heroHeadline: 'રસોડું બંધ થાય તે પહેલાં તાજું ભોજન વહેંચો.',
    heroSubheadline: 'મુંબઈના રસોડાં, NGO અને નાગરિકો સાથે.',
    heroPrimaryCta: 'ભોજન જુઓ',
    heroSecondaryCta: 'ભોજન દાન કરો',
    freeForeverBadge: 'સૌ માટે ભોજન · મુંબઈ',
    sloganFoodForEveryone: 'સૌ માટે ભોજન',
    openAllMeals: 'બધા ભોજન જુઓ',
    backToHome: 'હોમ પર જાઓ',
    portionsAvailableNow: 'હાલમાં ઉપલબ્ધ ભોજન',
    mealsSaved: 'વહેંચેલા ભોજન',
    weightRescued: 'વજન બચત (kg)',
    co2Prevented: 'CO2 બચત (kg)',
    activeVenues: 'સક્રિય રસોડાં',
    liveFeedTitle: 'ઉપલબ્ધ ભોજન',
    liveFeedSubtitle: 'સૌથી વહેલા બંધ થનાર બેચ પ્રથમ.',
    filterAll: 'બધા',
    filterOpen: 'સમુદાય',
    filterBulk: 'NGO બલ્ક',
    dietAll: 'બધા',
    dietVeg: 'શાકાહારી',
    dietEgg: 'ઈંડા',
    dietNonVeg: 'માંસાહારી',
    dietVegan: 'વીગન',
    excludeAllergens: 'દૂર કરો',
    portionsLeft: 'બાકી',
    expiresIn: 'બાકી સમય',
    claimMeal: 'આરક્ષિત કરો',
    signInToClaim: 'બુક કરવા સાઇન ઇન કરો',
    ngoOnlyLocked: 'ફક્ત ચકાસાયેલ NGO',
    gateLockedBanner: 'ટૂંક સમયમાં બંધ (<15 મિ)',
    gateHiddenNote: 'બુકિંગ પછી પિકઅપ સ્થળ દેખાય છે.',
    gateUnlockedNote: 'પિકઅપ સ્થળ',
    openMapsDirections: 'Google Maps રસ્તો',
    myPassesTitle: 'પિકઅપ પાસ',
    donorConsoleTitle: 'રસોડું કન્સોલ',
    ngoConsoleTitle: 'NGO ડિસ્પેચ',
    adminConsoleTitle: 'ટ્રસ્ટ કન્સોલ',
    quickPresets: 'ઝડપી વાનગીઓ',
    smartPostLabel: 'ભોજનની વિગત લખો (ગુજરાતી / હિંગ્લિશ)',
    smartPostPlaceholder: 'દા.ત. 40 veg thalis at Hall B, till 11 pm',
    extractDetails: 'ફોર્મ ભરો',
    manualFormToggle: 'ઝડપી નોંધ',
    voiceSpeak: 'અવાજ',
    reviewSignOffTitle: 'તાજગી અને એલર્જી તપાસ',
    freshnessCheckLabel: 'હું ખાતરી આપું છું કે આ ભોજન તાજું અને સુરક્ષિત તાપમાને રાખેલું છે.',
    allergenCheckLabel: 'એલર્જીની વિગતો રસોડા મુજબ ચકાસાયેલ છે.',
    publishBatch: 'ભોજન પ્રકાશિત કરો',
    verifyHandoffTitle: 'પિકઅપ કોડ ચકાસો',
    markCollected: 'વિતરણ પૂર્ણ કરો',
    earlySoldOut: 'વહેલા સમાપ્ત',
    onMyWay: 'આવી રહ્યો છું (7 મિ)',
    cancelGracefully: 'રદ કરો',
    transferPass: 'ટ્રાન્સફર કરો',
    tempCheckLabel: 'તાપમાન (°C)',
    rejectTemp: 'નકારો',
    breakdownReassign: 'રીઅસાઇન',
    roleLabel: 'ખાતું',
    activeBatchesLabel: 'બેચ',
    containerLabel: 'પ્રકાર',
    allFormatsLabel: 'બધા પ્રકાર',
    chefVerifiedLabel: 'શેફ ચકાસાયેલ',
    allergensLabel: 'એલર્જી',
    noneDeclaredLabel: 'કોઈ નહીં',
    workspaceGuestTitle: 'તમારું કાર્યક્ષેત્ર',
    workspaceGuestSubtitle: 'ભોજન બુક કરવા અથવા દાન કરવા સાઇન ઇન કરો.',
    impactTitle: 'મુંબઈ અસર',
    impactSubtitle: 'મુંબઈના વિસ્તારોમાં વહેંચાયેલ ચકાસાયેલ ભોજન.',
    partnerCol: 'રસોડું ભાગીદાર',
    corridorCol: 'વિસ્તાર',
    mealsCol: 'ભોજન',
    weightCol: 'વજન',
    assistantTitle: 'FoodHelp અવાજ સહાયક',
    assistantPlaceholder: 'શાકાહારી ભોજન, નજીકનું રસોડું કે રસ્તા વિશે પૂછો...',
    roleNames: {
      visitor: 'મુલાકાતી',
      individual: 'ભોજન પ્રાપ્તકર્તા',
      ngo: 'ચકાસાયેલ NGO',
      donor: 'ભોજન દાતા',
      admin: 'ટ્રસ્ટ સંયોજક',
    },
    dietLabels: {
      veg: 'શાકાહારી',
      egg: 'ઈંડા',
      non_veg: 'માંસાહારી',
      vegan: 'વીગન',
    },
    packagingLabels: {
      pre_packed: 'પ્રી-પેક્ડ',
      dabba: 'પોતાનો ડબ્બો લાવો',
      bulk_vessels: 'NGO વાસણો',
    },
    allergenLabels: {
      dairy: 'ડેરી',
      gluten: 'ગ્લુટેન',
      nuts: 'સૂકો મેવો',
      soy: 'સોયા',
    },
  },
};
