import type { Merchant } from "@/lib/relic/commerce-types";

// The SimplyCodes MCP answers about one named merchant at a time and has no
// search, so live missions draw on this list of well-known merchants. It
// says nothing about their offers: those come only from the MCP.

const list = (category: Merchant["category"], rows: [string, string, string[]][]): Merchant[] =>
  rows.map(([domain, name, tags]) => ({
    id: domain,
    name,
    domain,
    category,
    tags,
  }));

export const LIVE_MERCHANTS: Merchant[] = [
  ...list("technology", [
    ["bose.com", "Bose", ["headphones", "earbuds", "speakers", "audio", "music"]],
    ["sony.com", "Sony", ["headphones", "cameras", "audio", "gaming", "tv"]],
    ["jbl.com", "JBL", ["headphones", "speakers", "audio", "earbuds"]],
    ["sennheiser.com", "Sennheiser", ["headphones", "audio", "microphones"]],
    ["bestbuy.com", "Best Buy", ["electronics", "computers", "tv", "gaming", "headphones", "cameras"]],
    ["logitech.com", "Logitech", ["gaming", "keyboard", "mouse", "webcam", "setup"]],
    ["razer.com", "Razer", ["gaming", "headset", "keyboard", "mouse", "laptop", "setup"]],
    ["gopro.com", "GoPro", ["camera", "photography", "action", "travel"]],
    ["dell.com", "Dell", ["computers", "laptops", "monitors", "gaming", "setup"]],
  ]),
  ...list("fashion", [
    ["nike.com", "Nike", ["shoes", "sneakers", "sportswear", "clothing"]],
    ["adidas.com", "adidas", ["shoes", "sneakers", "sportswear", "clothing"]],
    ["nordstrom.com", "Nordstrom", ["fashion", "clothing", "shoes", "luxury", "accessories", "gifts"]],
    ["levi.com", "Levi's", ["jeans", "denim", "clothing"]],
    ["asos.com", "ASOS", ["fashion", "clothing", "dresses", "accessories"]],
    ["coach.com", "Coach", ["bags", "handbags", "luxury", "accessories", "gifts"]],
  ]),
  ...list("beauty", [
    ["sephora.com", "Sephora", ["beauty", "makeup", "skincare", "fragrance", "gifts"]],
    ["ulta.com", "Ulta Beauty", ["beauty", "makeup", "skincare", "haircare"]],
    ["kiehls.com", "Kiehl's", ["skincare", "self-care", "gifts"]],
    ["glossier.com", "Glossier", ["makeup", "skincare", "beauty"]],
  ]),
  ...list("outdoor", [
    ["rei.com", "REI", ["outdoor", "hiking", "camping", "ski", "adventure"]],
    ["patagonia.com", "Patagonia", ["outdoor", "jackets", "clothing", "hiking"]],
    ["thenorthface.com", "The North Face", ["outdoor", "jackets", "ski", "winter"]],
    ["samsonite.com", "Samsonite", ["luggage", "travel", "suitcase", "bags"]],
    ["awaytravel.com", "Away", ["luggage", "travel", "suitcase"]],
  ]),
  ...list("home", [
    ["wayfair.com", "Wayfair", ["home", "furniture", "decor", "kitchen"]],
    ["westelm.com", "West Elm", ["home", "furniture", "decor", "lifestyle"]],
    ["crateandbarrel.com", "Crate & Barrel", ["home", "kitchen", "furniture", "gifts"]],
    ["williams-sonoma.com", "Williams Sonoma", ["kitchen", "cooking", "home", "gifts"]],
  ]),
];
