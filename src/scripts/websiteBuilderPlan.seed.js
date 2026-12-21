import WebsiteBuilderPlanModel from "../models/websiteBuilderPlan.model.js";
import dotenv from "dotenv";
import connectDB from "../config/db.js";

dotenv.config({ path: "../../.env" });
const DEFAULT_WEBSITE_BUILDER_PLANS = [
  {
    planKey: "BASIC",
    title: "Basic",
    slug: "basic",
    description: "",
    duration: {
      value: 1,
      unit: "MONTHS",
    },
    pricing: {
      originalPrice: 0,
      discountedPrice: 0,
      currency: "AUD",
    },
    features: [],
    limits: {
      pages: 0,
      templates: 0,
      storage: 0,
      customDomain: false,
    },
    isPopular: false,
    isActive: true,
    displayOrder: 1,
  },
  {
    planKey: "STANDARD",
    title: "Standard",
    slug: "standard",
    description: "",
    duration: {
      value: 1,
      unit: "MONTHS",
    },
    pricing: {
      originalPrice: 0,
      discountedPrice: 0,
      currency: "AUD",
    },
    features: [],
    limits: {
      pages: 0,
      templates: 0,
      storage: 0,
      customDomain: false,
    },
    isPopular: false,
    isActive: true,
    displayOrder: 2,
  },
  {
    planKey: "PREMIUM",
    title: "Premium",
    slug: "premium",
    description: "",
    duration: {
      value: 1,
      unit: "MONTHS",
    },
    pricing: {
      originalPrice: 0,
      discountedPrice: 0,
      currency: "AUD",
    },
    features: [],
    limits: {
      pages: 0,
      templates: 0,
      storage: 0,
      customDomain: false,
    },
    isPopular: false,
    isActive: true,
    displayOrder: 3,
  },
];

export const initializeWebsiteBuilderPlans = async () => {
  try {
    const operations = DEFAULT_WEBSITE_BUILDER_PLANS.map((plan) => ({
      updateOne: {
        filter: { planKey: plan.planKey },
        update: {
          $setOnInsert: plan,
        },
        upsert: true,
      },
    }));

    await WebsiteBuilderPlanModel.bulkWrite(operations);

    console.log("Website Builder plans initialized successfully.");
  } catch (error) {
    console.error("Website Builder plan initialization failed:", error);
    throw error;
  }
};
// Run seed manually from CMD
initializeWebsiteBuilderPlans()
  .then(() => {
    console.log("Website Builder plans seeded successfully.");
    process.exit(0);
  })
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exit(1);
  });

const runSeed = async () => {
  try {
    await connectDB();

    await initializeWebsiteBuilderPlans();

    console.log("Website Builder plans seeded successfully.");
    process.exit(0);
  } catch (error) {
    console.error("Seed failed:", error);
    process.exit(1);
  }
};

runSeed();
