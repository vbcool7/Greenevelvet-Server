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

    // Gateway Payment Status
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

    // Payment Timestamp
    paidAt: {
      type: Date,
      default: null,
    },

    // Provider Response
    paymentResponse: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },

    // Website linked to this purchase
    websiteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "EscortWebsite",
      default: null,
      index: true,
    },

    // Purchase Purpose
    purpose: {
      type: String,
      enum: ["initial_purchase", "renewal"],
      default: "initial_purchase",
    },

    // Payment Consumption Status
    paymentUsageStatus: {
      type: String,
      enum: ["unused", "used"],
      default: "unused",
      index: true,
    },

    // Deployment that consumed this payment
    deploymentId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },

    // Set only after successful final deployment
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

// Find unused successful payments for a website
websiteBuilderTransactionSchema.index({
  userId: 1,
  websiteId: 1,
  paymentStatus: 1,
  paymentUsageStatus: 1,
});

// Find latest deployed plan transaction
websiteBuilderTransactionSchema.index({
  userId: 1,
  websiteId: 1,
  paymentUsageStatus: 1,
  activatedAt: -1,
});

const WebsiteBuilderTransactionModel = mongoose.model(
  "WebsiteBuilderTransaction",
  websiteBuilderTransactionSchema,
);

export default WebsiteBuilderTransactionModel;
