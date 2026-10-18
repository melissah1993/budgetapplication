import type { CategoryKey } from "./categories";

/**
 * The default merchant dictionary (ONB-6): keyword patterns matched against
 * a normalized merchant key (`normalizeMerchant`), whole words only, first
 * match wins. Static code, versioned, no AI — statement content never leaves
 * this function (rules.md Security #16).
 *
 * Order matters: specific entries come before general ones ("UBER EATS"
 * before "UBER", "GAS COMPANY" before "GAS").
 *
 * Bump the version whenever an entry changes, so a suggestion can say which
 * dictionary it came from.
 */
export const DICTIONARY_VERSION = "mc-dictionary-v1";

const ENTRIES: ReadonlyArray<readonly [CategoryKey, readonly string[]]> = [
  [
    "subscriptions",
    [
      "NETFLIX",
      "SPOTIFY",
      "HULU",
      "DISNEY PLUS",
      "YOUTUBE PREMIUM",
      "APPLE BILL",
      "PATREON",
      "SUBSCRIPTION",
    ],
  ],
  [
    "dining_coffee",
    [
      "UBER EATS",
      "DOORDASH",
      "GRUBHUB",
      "STARBUCKS",
      "DUNKIN",
      "COFFEE",
      "CAFE",
      "ESPRESSO",
      "RESTAURANT",
      "PIZZA",
      "PIZZERIA",
      "GRILL",
      "DINER",
      "BISTRO",
      "BAKERY",
      "TAQUERIA",
      "SUSHI",
      "BURGER",
      "DELI",
    ],
  ],
  [
    "groceries",
    [
      "GROCERY",
      "GROCER",
      "GROCERIES",
      "SUPERMARKET",
      "FOOD MART",
      "SAFEWAY",
      "KROGER",
      "TRADER JOES",
      "WHOLE FOODS",
      "ALDI",
      "PUBLIX",
      "WEGMANS",
      "FARMERS MARKET",
    ],
  ],
  [
    "utilities",
    [
      "GAS COMPANY",
      "GAS & ELECTRIC",
      "NATURAL GAS",
      "ELECTRIC",
      "POWER",
      "WATER",
      "SEWER",
      "TRASH",
      "UTILITY",
      "UTILITIES",
      "INTERNET",
      "BROADBAND",
      "WIRELESS",
      "MOBILE",
      "TELECOM",
      "PHONE",
    ],
  ],
  [
    "transportation",
    [
      "UBER",
      "LYFT",
      "TAXI",
      "PARKING",
      "TOLL",
      "TRANSIT",
      "METRO",
      "RAILWAY",
      "FUEL",
      "GAS",
      "GAS STATION",
      "PETROL",
      "AUTO REPAIR",
      "CAR WASH",
      "DMV",
    ],
  ],
  [
    "travel",
    [
      "AIRLINE",
      "AIRLINES",
      "AIRWAYS",
      "HOTEL",
      "HOTELS",
      "MOTEL",
      "INN",
      "AIRBNB",
      "EXPEDIA",
      "CAR RENTAL",
      "RENTAL CAR",
      "RENT A CAR",
    ],
  ],
  [
    "housing",
    [
      "RENT",
      "APARTMENT",
      "APARTMENTS",
      "PROPERTY MANAGEMENT",
      "PROPERTY MGMT",
      "HOA",
      "LANDLORD",
    ],
  ],
  ["insurance", ["INSURANCE", "INSUR", "ASSURANCE"]],
  [
    "health_fitness",
    [
      "PHARMACY",
      "CLINIC",
      "DENTAL",
      "DENTIST",
      "MEDICAL",
      "HOSPITAL",
      "OPTOMETRY",
      "GYM",
      "FITNESS",
      "YOGA",
      "PILATES",
    ],
  ],
  [
    "childcare_education",
    [
      "DAYCARE",
      "CHILDCARE",
      "TUITION",
      "SCHOOL",
      "COLLEGE",
      "UNIVERSITY",
      "TUTORING",
    ],
  ],
  [
    "home_maintenance",
    [
      "HARDWARE",
      "HOME DEPOT",
      "LOWES",
      "PLUMBING",
      "PLUMBER",
      "ELECTRICIAN",
      "LAWN",
      "LANDSCAPING",
      "PEST CONTROL",
    ],
  ],
  [
    "entertainment",
    [
      "CINEMA",
      "THEATER",
      "THEATRE",
      "MOVIES",
      "CONCERT",
      "TICKETS",
      "MUSEUM",
      "BOWLING",
      "ARCADE",
      "GAMES",
    ],
  ],
  [
    "personal_care",
    ["SALON", "BARBER", "BARBERSHOP", "SPA", "NAILS", "COSMETICS", "BEAUTY"],
  ],
  ["family_gifts", ["GIFT", "GIFTS", "FLORIST", "FLOWERS", "GREETING CARDS"]],
  [
    "shopping",
    [
      "AMAZON",
      "AMZN",
      "TARGET",
      "WALMART",
      "ETSY",
      "EBAY",
      "BEST BUY",
      "MALL",
      "OUTLET",
      "DEPARTMENT STORE",
      "BOOKSHOP",
      "BOOKSTORE",
      "BOOKS",
    ],
  ],
];

function escape(word: string): string {
  return word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const COMPILED = ENTRIES.flatMap(([category, words]) =>
  words.map((word) => ({
    category,
    pattern: new RegExp(`(^| )${escape(word)}( |$)`),
  })),
);

/** The category the dictionary gives a merchant key, or null. */
export function lookUpDefaultCategory(merchantKey: string): CategoryKey | null {
  if (merchantKey === "") return null;
  return (
    COMPILED.find(({ pattern }) => pattern.test(merchantKey))?.category ?? null
  );
}
