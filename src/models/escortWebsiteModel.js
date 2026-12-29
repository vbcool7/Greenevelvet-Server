import mongoose from "mongoose";

const photoItemSchema = new mongoose.Schema(
  {
    url: { type: String, required: true, trim: true },
    public_id: { type: String, default: "", trim: true },
    caption: { type: String, default: "", trim: true },
  },
  { _id: false },
);

const videoItemSchema = new mongoose.Schema(
  {
    url: { type: String, required: true, trim: true },
    public_id: { type: String, default: "", trim: true },
    thumbnail: { type: String, default: "", trim: true },
    caption: { type: String, default: "", trim: true },
  },
  { _id: false },
);

const serviceItemSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: "", trim: true },
    image: {
      url: { type: String, default: "", trim: true },
      public_id: { type: String, default: "", trim: true },
    },
  },
  { _id: false },
);

const rateItemSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    duration: { type: String, required: true, trim: true },
    durationSubtext: { type: String, default: "", trim: true },
    price: { type: String, required: true, trim: true },
    popular: { type: Boolean, default: false },
  },
  { _id: false },
);

const packageItemSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: "", trim: true },
    price: { type: String, required: true, trim: true },
    icon: { type: String, default: "coffee", trim: true },
    button: { type: String, default: "Book Now", trim: true },
  },
  { _id: false },
);

const addOnItemSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    price: { type: String, required: true, trim: true },
    icon: { type: String, default: "heart", trim: true },
  },
  { _id: false },
);

const contactOptionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    icon: { type: String, default: "message", trim: true },
    title: { type: String, required: true, trim: true },
    subtitle: { type: String, default: "", trim: true },
    value: { type: String, required: true, trim: true },
    button: { type: String, default: "Contact", trim: true },
  },
  { _id: false },
);

const upcomingTravelSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    city: { type: String, required: true, trim: true },
    dates: { type: String, required: true, trim: true },
    buttonLabel: { type: String, default: "Book in This City", trim: true },
  },
  { _id: false },
);

const destinationSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    image: {
      url: { type: String, default: "", trim: true },
      public_id: { type: String, default: "", trim: true },
    },
  },
  { _id: false },
);

const availabilitySchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    icon: { type: String, default: "calendar", trim: true },
    title: { type: String, required: true, trim: true },
    value: { type: String, required: true, trim: true },
  },
  { _id: false },
);

const escortWebsiteSchema = new mongoose.Schema(
  {
    // 1. Ownership & Template Reference
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Escort",
      required: true,
      unique: true,
      index: true,
    },

    templateId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "WebsiteTemplate",
      required: true,
    },

    templateCode: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },

    layoutKey: {
      type: String,
      required: true,
      enum: ["layout_1", "layout_2", "layout_3", "layout_4"],
      default: "layout_1",
      index: true,
    },

    // 2. Step 2: Customized Theme
    customTheme: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },

    // 3. Step 3: Website Content
    content: {
      displayName: { type: String, required: true, trim: true },
      tagline: { type: String, default: "", trim: true },
      city: { type: String, default: "", trim: true },
      country: { type: String, default: "", trim: true },
      location: { type: String, default: "", trim: true },

      logoImage: {
        url: { type: String, default: "", trim: true },
        public_id: { type: String, default: "", trim: true },
      },

      heroImage: {
        url: { type: String, default: "", trim: true },
        public_id: { type: String, default: "", trim: true },
      },

      secondaryImage: {
        url: { type: String, default: "", trim: true },
        public_id: { type: String, default: "", trim: true },
      },

      profileImage: {
        url: { type: String, default: "", trim: true },
        public_id: { type: String, default: "", trim: true },
      },

      shortAbout: { type: String, default: "", trim: true },
      about: { type: String, default: "", trim: true },

      // Physical & Personal Attributes
      age: { type: String, default: "", trim: true },
      height: { type: String, default: "", trim: true },
      dressSize: { type: String, default: "", trim: true },
      ethnicity: { type: String, default: "", trim: true },

      language: {
        type: [String],
        default: [],
      },

      Bust: { type: String, default: "", trim: true },
      HairColor: { type: String, default: "", trim: true },
      HairStyle: { type: String, default: "", trim: true },
      Eyes: { type: String, default: "", trim: true },
      Gender: { type: String, default: "", trim: true },
      Sexuality: { type: String, default: "", trim: true },

      // Custom Labels
      ageLabel: { type: String, default: "Age" },
      heightLabel: { type: String, default: "Height" },
      dresssizeLabel: { type: String, default: "Dress Size" },
      ethnicityLabel: { type: String, default: "Ethnicity" },
      locationLabel: { type: String, default: "Location" },

      // Direct Contact & Socials
      email: { type: String, default: "", trim: true },
      phone: { type: String, default: "", trim: true },
      instagram: { type: String, default: "", trim: true },
      telegram: { type: String, default: "", trim: true },
      snapchat: { type: String, default: "", trim: true },
      twitter: { type: String, default: "", trim: true },

      prefer: {
        type: [String],
        default: [],
      },

      enabledPages: {
        home: { type: Boolean, default: true },
        about: { type: Boolean, default: true },
        details: { type: Boolean, default: true },
        services: { type: Boolean, default: true },
        gallery: { type: Boolean, default: true },
        rates: { type: Boolean, default: true },
        travel: { type: Boolean, default: true },
        contact: { type: Boolean, default: true },
      },

      gallery: {
        photos: { type: [photoItemSchema], default: [] },
        videos: { type: [videoItemSchema], default: [] },
      },

      services: { type: [serviceItemSchema], default: [] },
      rates: { type: [rateItemSchema], default: [] },
      packages: { type: [packageItemSchema], default: [] },
      addOns: { type: [addOnItemSchema], default: [] },
      contactOptions: { type: [contactOptionSchema], default: [] },
      upcomingTravel: { type: [upcomingTravelSchema], default: [] },
      destinations: { type: [destinationSchema], default: [] },
      availability: { type: [availabilitySchema], default: [] },
    },

    // 4. Step 4: Plan & Payment
    plan: {
      planId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "WebsiteBuilderPlan",
        default: null,
      },

      planName: {
        type: String,
        default: "",
      },

      billingCycle: {
        type: String,
        enum: ["monthly", "yearly", ""],
        default: "",
      },

      pricePaid: {
        type: Number,
        default: 0,
      },

      currency: {
        type: String,
        default: "AUD",
      },
      startDate: {
        type: Date,
        default: null,
      },
      endDate: {
        type: Date,
        default: null,
      },
      activatedAt: {
        type: Date,
        default: null,
      },
      expiredAt: {
        type: Date,
        default: null,
      },

      features: {
        canChangeTemplate: { type: Boolean, default: false },
        canCustomizeTheme: { type: Boolean, default: false },
        canEditContent: { type: Boolean, default: true },
      },
    },

    currentPlanTransactionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "WebsiteBuilderTransaction",
      default: null,
    },

    payment: {
      status: {
        type: String,
        enum: ["pending", "paid", "failed", "expired"],
        default: "pending",
      },

      transactionId: { type: String, default: "" },
      provider: { type: String, default: "" },
      paidAt: { type: Date, default: null },
      expiresAt: { type: Date, default: null },
    },

    paymentAttempts: [
      {
        transactionId: {
          type: String,
          default: "",
        },

        amount: {
          type: Number,
          required: true,
        },

        status: {
          type: String,
          enum: ["pending", "paid", "failed", "expired"],
          default: "pending",
        },

        purpose: {
          type: String,
          enum: ["initial_purchase", "renewal", "plan_upgrade"],
          required: true,
        },

        createdAt: {
          type: Date,
          default: Date.now,
        },
      },
    ],

    // 5. Step 5: Domain & SEO
    domain: {
      type: {
        type: String,
        enum: ["subdomain", "custom"],
        default: "subdomain",
      },

      subdomain: {
        type: String,
        lowercase: true,
        trim: true,
        unique: true,
        sparse: true,
      },

      customDomain: {
        type: String,
        lowercase: true,
        trim: true,
        unique: true,
        sparse: true,
      },

      dnsVerified: { type: Boolean, default: false },

      sslStatus: {
        type: String,
        enum: ["none", "pending", "active"],
        default: "none",
      },
      lockStatus: {
        type: String,
        enum: ["unlocked", "locked_after_submit"],
        default: "unlocked",
      },
    },

    seo: {
      metaTitle: { type: String, default: "", trim: true },
      metaDescription: { type: String, default: "", trim: true },

      ogImage: {
        url: { type: String, default: "", trim: true },
        public_id: { type: String, default: "", trim: true },
      },
    },

    // 6. Lifecycle, Admin Review & Publishing
    status: {
      type: String,
      enum: ["draft", "published", "unpublished", "suspended"],
      default: "draft",
      index: true,
    },

    // Admin review workflow
    reviewStatus: {
      type: String,
      enum: ["not_submitted", "pending", "approved", "rejected"],
      default: "not_submitted",
      index: true,
    },

    reviewSubmittedAt: {
      type: Date,
      default: null,
    },

    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },

    reviewedAt: {
      type: Date,
      default: null,
    },

    reviewRemarks: {
      type: String,
      default: "",
      trim: true,
    },

    // Deployment workflow
    deploymentStatus: {
      type: String,
      enum: ["not_started", "pending", "deploying", "deployed", "failed"],
      default: "not_started",
      index: true,
    },

    deploymentId: {
      type: String,
      default: "",
      trim: true,
    },

    deploymentError: {
      type: String,
      default: "",
      trim: true,
    },

    deployedAt: {
      type: Date,
      default: null,
    },

    // Publishing details
    publishedAt: {
      type: Date,
      default: null,
    },

    publishedBy: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },

    // Website builder progress
    currentStep: {
      type: Number,
      default: 3,
      min: 1,
      max: 5,
    },
  },
  {
    timestamps: true,
  },
);

// Admin review queue
escortWebsiteSchema.index({
  reviewStatus: 1,
  reviewSubmittedAt: -1,
});

// Deployment and publishing queries
escortWebsiteSchema.index({
  deploymentStatus: 1,
  status: 1,
});

// Plan expiry lookup
escortWebsiteSchema.index({
  "plan.endDate": 1,
  status: 1,
});

const EscortWebsiteModel = mongoose.model("EscortWebsite", escortWebsiteSchema);

export default EscortWebsiteModel;
