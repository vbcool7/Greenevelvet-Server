import mongoose from "mongoose";

const websiteTemplateSchema = new mongoose.Schema(
  {
    templateCode: {
      type: String,
      required: true,
      unique: true,
      trim: true, // e.g., "l1_v1", "l1_v2"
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
    },
    variantNumber: {
      type: Number,
      required: true,
      min: 1,
      max: 6,
    },
    tier: {
      type: String,
      enum: ["free", "vip"],
      default: "free",
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    thumbnailUrl: {
      type: String,
      default: "",
    },
    themeConfig: {
      bgPrimary: { type: String, required: true },
      bgSurface: { type: String, required: true },
      textPrimary: { type: String, required: true },
      textMuted: { type: String, required: true },
      accentPrimary: { type: String, required: true },
      accentSecondary: { type: String, required: true },
      borderColor: { type: String, required: true },
      fontHeading: { type: String, required: true },
      fontBody: { type: String, required: true },
      borderRadius: { type: String, default: "4px" },
    },
    sampleData: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: true },
);

websiteTemplateSchema.index({
  createdAt: -1,
});

const WebsiteTemplateModel = mongoose.model(
  "WebsiteTemplate",
  websiteTemplateSchema,
);
export default WebsiteTemplateModel;
