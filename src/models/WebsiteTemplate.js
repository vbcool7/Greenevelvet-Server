import mongoose from "mongoose";

const websiteTemplateSchema = new mongoose.Schema(
  {
    templateCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true, // e.g., "l1_v1", "l2_v3", "l4_v12"
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    layoutKey: {
      type: String,
      required: true,
      enum: ["layout_1", "layout_2", "layout_3", "layout_4"],
      default: "layout_1",
      index: true,
    },
    variantNumber: {
      type: Number,
      required: true,
      min: 1,
      max: 12,
    },
    tier: {
      type: String,
      enum: ["free", "vip"],
      default: "free",
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    thumbnailUrl: {
      type: String,
      default: "",
    },
    themeConfig: {
      mode: { type: String, enum: ["dark", "light"], default: "dark" },
      bgPrimary: { type: String, required: true },
      bgSurface: { type: String, required: true },
      bgDark: { type: String, default: "#080608" },
      textPrimary: { type: String, required: true },
      textMuted: { type: String, required: true },
      accentPrimary: { type: String, required: true },
      accentSecondary: { type: String, required: true },
      accentText: { type: String, default: "#FFFFFF" },
      borderColor: { type: String, required: true },
      fontHeading: { type: String, required: true },
      fontBody: { type: String, required: true },
      borderRadius: { type: String, default: "12px" },
    },
    sampleData: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: true },
);

websiteTemplateSchema.index({ layoutKey: 1, variantNumber: 1 }, { unique: true });
websiteTemplateSchema.index({ createdAt: -1 });

const WebsiteTemplateModel = mongoose.model(
  "WebsiteTemplate",
  websiteTemplateSchema,
);
export default WebsiteTemplateModel;