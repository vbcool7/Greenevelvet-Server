import dotenv from "dotenv";
dotenv.config();
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import WebsiteTemplate from "../models/WebsiteTemplate.js";
import {
  layout1Variants,
  getContrastText,
} from "../../../greene-velvet/src/data/layout1Variants.js";

import { sampleTemplateData } from "../../../greene-velvet/src/data/sampleTemplateData.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env from Server root (D:\GreeneVelvet\Server\.env)
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const LAYOUT_CONFIGS = [
  { prefix: "l1", layoutKey: "layout_1", label: "Signature" },
  { prefix: "l2", layoutKey: "layout_2", label: "Editorial" },
  { prefix: "l3", layoutKey: "layout_3", label: "Atelier" },
  { prefix: "l4", layoutKey: "layout_4", label: "Vanguard" },
];

const buildAll48Templates = () => {
  const templates = [];

  for (const layout of LAYOUT_CONFIGS) {
    for (const variant of layout1Variants) {
      const variantNumber = Number(variant.variantNumber);
      const templateCode = `${layout.prefix}_v${variantNumber}`;
      const baseTheme = variant.themeConfig || {};
      const accentPrimary = baseTheme.accentPrimary || "#FF1670";
      const bgSurface = baseTheme.bgSurface || "#151015";

      const themeConfig = {
        mode: baseTheme.mode || "dark",
        bgPrimary: baseTheme.bgPrimary || "#09070B",
        bgSurface,
        bgDark: baseTheme.bgDark || bgSurface,
        textPrimary: baseTheme.textPrimary || "#FFFFFF",
        textMuted: baseTheme.textMuted || "#B7AFB4",
        accentPrimary,
        accentSecondary: baseTheme.accentSecondary || accentPrimary,
        accentText: baseTheme.accentText || getContrastText(accentPrimary),
        borderColor: baseTheme.borderColor || "#2a2027",
        fontHeading: baseTheme.fontHeading || "Outfit",
        fontBody: baseTheme.fontBody || "Outfit",
        borderRadius: baseTheme.borderRadius || "12px",
      };

      templates.push({
        templateCode,
        name:
          layout.prefix === "l1"
            ? variant.name
            : `${variant.name} (${layout.label})`,
        layoutKey: layout.layoutKey,
        variantNumber,
        tier: variant.tier || (variantNumber <= 4 ? "free" : "vip"),
        isActive: variant.isActive !== false,
        thumbnailUrl: "",
        themeConfig,
        sampleData: sampleTemplateData,
      });
    }
  }

  return templates;
};

const seedWebsiteTemplates = async () => {
  const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI;

  if (!mongoUri) {
    throw new Error(
      "Missing MONGO_URI or MONGODB_URI in environment variables",
    );
  }

  await mongoose.connect(mongoUri);
  console.log("Connected to MongoDB for template seeding...");

  const templates = buildAll48Templates();

  const operations = templates.map((doc) => ({
    updateOne: {
      filter: { templateCode: doc.templateCode },
      update: { $set: doc },
      upsert: true,
    },
  }));

  const result = await WebsiteTemplate.bulkWrite(operations, {
    ordered: false,
  });

  console.log(
    `Seed completed. Total prepared: ${templates.length}, Upserted: ${result.upsertedCount}, Matched: ${result.matchedCount}, Modified: ${result.modifiedCount}`,
  );
};

seedWebsiteTemplates()
  .catch((error) => {
    console.error("Error seeding website templates:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
    console.log("MongoDB connection closed.");
  });
