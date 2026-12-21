import mongoose from "mongoose";

const websiteBuilderPlanSchema = new mongoose.Schema(
  {
    planKey: {
      type: String,
      required: true,
      enum: ["BASIC", "STANDARD", "PREMIUM"],
      unique: true,
      immutable: true,
    },

    title: {
      type: String,
      required: true,
      trim: true,
    },

    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      unique: true,
    },

    description: {
      type: String,
      default: "",
      trim: true,
    },

    duration: {
      value: {
        type: Number,
        required: true,
        min: 1,
      },
      unit: {
        type: String,
        enum: ["DAYS", "MONTHS", "YEARS"],
        required: true,
      },
    },

    pricing: {
      originalPrice: {
        type: Number,
        required: true,
        min: 0,
      },
      discountedPrice: {
        type: Number,
        default: 0,
        min: 0,
      },
      currency: {
        type: String,
        default: "AUD",
        uppercase: true,
        trim: true,
      },
    },

    features: {
      type: [String],
      default: [],
    },

    limits: {
      pages: {
        type: Number,
        default: 0,
        min: 0,
      },
      templates: {
        type: Number,
        default: 0,
        min: 0,
      },
      storage: {
        type: Number,
        default: 0,
        min: 0,
      },
      customDomain: {
        type: Boolean,
        default: false,
      },
    },

    isPopular: {
      type: Boolean,
      default: false,
    },

    isActive: {
      type: Boolean,
      default: true,
    },

    displayOrder: {
      type: Number,
      required: true,
      min: 1,
      max: 3,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

const WebsiteBuilderPlanModel = mongoose.model(
  "WebsiteBuilderPlan",
  websiteBuilderPlanSchema,
);

export default WebsiteBuilderPlanModel;
