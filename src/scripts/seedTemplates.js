import dotenv from "dotenv";
dotenv.config();

import mongoose from "mongoose";
import WebsiteTemplateModel from "../models/WebsiteTemplate.js";

const sampleData = {
  monogram: "M",
  displayName: "MONA",
  tagline: "An unforgettable presence in a world of ordinary.",
  city: "MUMBAI • TOURING INTERNATIONALLY",
  heroImage:
    "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=900&q=80",
  secondaryImage:
    "https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=800&q=80",
  bannerImage:
    "https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=1400&q=80",
  bio: "Refined companionship crafted for discerning gentlemen who appreciate poise, intellect, and genuine warmth.",
  shortAbout:
    "Whether sharing a quiet candlelit dinner or escaping for a weekend by the coast, every moment is unhurried and discreet.",
  aboutQuote:
    "“True luxury lies in unhurried time, effortless conversation, and unforgettable chemistry.”",
  philosophy:
    "I value depth over haste. Every encounter is thoughtfully paced so you can step away from demanding schedules.",
  passions: [
    {
      title: "Fine Dining & Wine",
      detail: "Michelin-starred tasting menus and vintage Bordeaux.",
    },
    {
      title: "Art & Architecture",
      detail: "Private gallery openings and modernist design.",
    },
    {
      title: "Global Travel",
      detail: "Weekend escapes across Europe and coastal resorts.",
    },
  ],
  stats: [
    { label: "Age", value: "24" },
    { label: "Height", value: "173 cm / 5'8\"" },
    { label: "Measurements", value: "34C - 25 - 36" },
    { label: "Hair / Eyes", value: "Brunette / Hazel" },
    { label: "Languages", value: "English, Hindi, French" },
    { label: "Based In", value: "Mumbai (Incall & Outcall)" },
  ],
  wardrobe: [
    "Black-tie evening gowns & cocktail attire",
    "Understated luxury casual chic for daytime dates",
    "Bespoke silk & lace loungewear",
  ],
  etiquette: [
    "Complete mutual discretion and strict privacy",
    "Simple screening required for first-time gentlemen",
    "Impeccable hygiene and punctuality appreciated",
  ],
  services: [
    {
      title: "Intimate Dinner Dates",
      summary: "Unhurried evening conversation over fine dining and wine.",
    },
    {
      title: "Social Events & Galas",
      summary:
        "An eloquent, poised companion for private receptions and red-carpet events.",
    },
    {
      title: "Overnight & Travel",
      summary: "Extended overnight stays and international weekend getaways.",
    },
  ],
  ratesLocal: [
    { label: "2 Hours", amount: "₹45,000" },
    { label: "3 Hours", amount: "₹60,000" },
    { label: "Dinner Date (4 Hrs)", amount: "₹75,000" },
    { label: "Overnight (12 Hrs)", amount: "₹1,40,000" },
  ],
  ratesExtended: [
    { label: "24 Hours", amount: "₹2,20,000" },
    { label: "Weekend Escape (48 Hrs)", amount: "₹3,80,000" },
    { label: "International Travel", amount: "Custom Arrangement" },
  ],
  bookingTerms: [
    "Minimum 24 hours advance notice preferred for outcalls.",
    "A 20% deposit secures extended and travel bookings.",
  ],
  tours: [
    { city: "Mumbai", dates: "Current • Available Now", status: "Confirmed" },
    {
      city: "New Delhi",
      dates: "15 Dec – 20 Dec",
      status: "Accepting Pre-Bookings",
    },
    {
      city: "Dubai",
      dates: "05 Jan – 12 Jan",
      status: "Accepting Pre-Bookings",
    },
  ],
  fmtyNote:
    "Available for domestic and international Fly-Me-To-You arrangements (minimum 24 hours, business-class flights and 5-star accommodation covered).",
  gallery: [
    {
      url: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=800&q=80",
      category: "PORTRAITS",
      caption: "Editorial Studio",
    },
    {
      url: "https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=800&q=80",
      category: "EVENING",
      caption: "Midnight Gala",
    },
    {
      url: "https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=800&q=80",
      category: "TRAVEL",
      caption: "Riviera Escape",
    },
  ],
  contact: {
    note: "Please include your name, preferred date, city, and desired duration when reaching out.",
    whatsapp: "+91 98XXX XXXXX",
    telegram: "@mona_private",
    email: "private@mona-editorial.com",
  },
};

const layout1Templates = [
  {
    templateCode: "l1_v1",
    name: "Mona Gold Editorial",
    layoutKey: "layout_1",
    variantNumber: 1,
    tier: "free",
    isActive: true,
    themeConfig: {
      bgPrimary: "#0a0a0a",
      bgSurface: "#141414",
      textPrimary: "#f5efe6",
      textMuted: "#a39e93",
      accentPrimary: "#d4af37",
      accentSecondary: "#c5a059",
      borderColor: "#262626",
      fontHeading: "Cormorant Garamond",
      fontBody: "Plus Jakarta Sans",
      borderRadius: "4px",
    },
  },
  {
    templateCode: "l1_v2",
    name: "Emerald Velvet Noir",
    layoutKey: "layout_1",
    variantNumber: 2,
    tier: "free",
    isActive: true,
    themeConfig: {
      bgPrimary: "#060908",
      bgSurface: "#0f1715",
      textPrimary: "#f3f7f6",
      textMuted: "#8fa39e",
      accentPrimary: "#00A68F",
      accentSecondary: "#d4af37",
      borderColor: "#1d2c28",
      fontHeading: "Playfair Display",
      fontBody: "Inter",
      borderRadius: "8px",
    },
  },
  {
    templateCode: "l1_v3",
    name: "Rosewood Suite",
    layoutKey: "layout_1",
    variantNumber: 3,
    tier: "vip",
    isActive: true,
    themeConfig: {
      bgPrimary: "#0c0708",
      bgSurface: "#191012",
      textPrimary: "#faf2f4",
      textMuted: "#b0999e",
      accentPrimary: "#d9778a",
      accentSecondary: "#e5c07b",
      borderColor: "#2e1e22",
      fontHeading: "Cormorant Garamond",
      fontBody: "Plus Jakarta Sans",
      borderRadius: "6px",
    },
  },
  {
    templateCode: "l1_v4",
    name: "Platinum Slate",
    layoutKey: "layout_1",
    variantNumber: 4,
    tier: "vip",
    isActive: true,
    themeConfig: {
      bgPrimary: "#09090b",
      bgSurface: "#18181b",
      textPrimary: "#fafafa",
      textMuted: "#a1a1aa",
      accentPrimary: "#e4e4e7",
      accentSecondary: "#00A68F",
      borderColor: "#27272a",
      fontHeading: "Playfair Display",
      fontBody: "Inter",
      borderRadius: "2px",
    },
  },
  {
    templateCode: "l1_v5",
    name: "Amber Lounge",
    layoutKey: "layout_1",
    variantNumber: 5,
    tier: "vip",
    isActive: true,
    themeConfig: {
      bgPrimary: "#0b0805",
      bgSurface: "#17120c",
      textPrimary: "#fdf8f2",
      textMuted: "#b3a28d",
      accentPrimary: "#e09f3e",
      accentSecondary: "#9e2a2b",
      borderColor: "#2b2218",
      fontHeading: "Cormorant Garamond",
      fontBody: "Plus Jakarta Sans",
      borderRadius: "10px",
    },
  },
  {
    templateCode: "l1_v6",
    name: "Midnight Sapphire",
    layoutKey: "layout_1",
    variantNumber: 6,
    tier: "vip",
    isActive: true,
    themeConfig: {
      bgPrimary: "#05080f",
      bgSurface: "#0d1424",
      textPrimary: "#f1f5f9",
      textMuted: "#94a3b8",
      accentPrimary: "#38bdf8",
      accentSecondary: "#d4af37",
      borderColor: "#1e293b",
      fontHeading: "Playfair Display",
      fontBody: "Inter",
      borderRadius: "6px",
    },
  },
];

async function seedTemplates() {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log("MongoDB connected for template seeding...");

    for (const tpl of layout1Templates) {
      await WebsiteTemplateModel.updateOne(
        { templateCode: tpl.templateCode },
        {
          $set: {
            name: tpl.name,
            layoutKey: tpl.layoutKey,
            variantNumber: tpl.variantNumber,
            themeConfig: tpl.themeConfig,
            sampleData,
          },
          $setOnInsert: {
            tier: tpl.tier,
            isActive: tpl.isActive,
          },
        },
        { upsert: true },
      );
    }

    console.log(`Seeded ${layout1Templates.length} templates successfully.`);
    process.exit(0);
  } catch (err) {
    console.error("Seed error:", err);
    process.exit(1);
  }
}

seedTemplates();
