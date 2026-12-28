import mongoose from "mongoose";

const websiteBuilderTransactionSchema = new mongoose.Schema(
  {
    // User Reference
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Escort",
      required: true,
      index: true,
    },

    // Plan Reference
    planId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "WebsiteBuilderPlan",
      required: true,
      index: true,
    },

    // Purchase-time Plan Snapshot
    planSnapshot: {
      planKey: {
        type: String,
        enum: ["BASIC", "STANDARD", "PREMIUM"],
        required: true,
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
      },
      description: {
        type: String,
        default: "",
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
      features: {
        type: [String],
        default: [],
      },
      limits: {
        pages: {
          type: Number,
          default: 0,
        },
        templates: {
          type: Number,
          default: 0,
        },
        storage: {
          type: Number,
          default: 0,
        },
        customDomain: {
          type: Boolean,
          default: false,
        },
      },
    },

    // Unique Transaction Details
    orderId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },

    idempotencyKey: {
      type: String,
      required: true,
      trim: true,
    },

    // Purchase Price Snapshot
    priceAmount: {
      type: Number,
      required: true,
      min: 0,
    },

    priceCurrency: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      default: "AUD",
    },

    // NOWPayments Invoice Details
    nowPaymentInvoiceId: {
      type: String,
      default: null,
      index: true,
    },

    invoiceUrl: {
      type: String,
      default: null,
    },

    invoiceCreationStatus: {
      type: String,
      enum: ["creating", "created", "failed", "unknown"],
      default: "creating",
      index: true,
    },

    // NOWPayments Payment Details
    paymentId: {
      type: String,
      default: null,
      index: true,
    },

    purchaseId: {
      type: String,
      default: null,
    },

    payAmount: {
      type: String,
      default: null,
    },

    payCurrency: {
      type: String,
      default: null,
      uppercase: true,
      trim: true,
    },

    // Payment Status
    paymentStatus: {
      type: String,
      enum: [
        "pending",
        "waiting",
        "confirming",
        "confirmed",
        "sending",
        "partially_paid",
        "finished",
        "failed",
        "expired",
        "refunded",
        "wrong_amount",
        "invoice_failed",
      ],
      default: "pending",
      index: true,
    },

    // Payment Timestamps
    paidAt: {
      type: Date,
      default: null,
    },

    // Optional Provider Response Details
    paymentResponse: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    
    websiteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "EscortWebsite",
    },

    purpose: {
      type: String,
      enum: ["initial_purchase", "renewal"],
    },

    activatedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// One idempotency key per user
websiteBuilderTransactionSchema.index(
  {
    userId: 1,
    idempotencyKey: 1,
  },
  {
    unique: true,
  },
);

// User transaction history
websiteBuilderTransactionSchema.index({
  userId: 1,
  createdAt: -1,
});

// Transaction status lookup
websiteBuilderTransactionSchema.index({
  orderId: 1,
  paymentStatus: 1,
});

const WebsiteBuilderTransactionModel = mongoose.model(
  "WebsiteBuilderTransaction",
  websiteBuilderTransactionSchema,
);

export default WebsiteBuilderTransactionModel;
