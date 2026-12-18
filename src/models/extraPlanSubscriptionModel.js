import mongoose from "mongoose";

const extraPlanSubscriptionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      ref: "Escort",
      index: true,
    },

    planId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      ref: "ExtraPlan",
      index: true,
    },

    planType: {
      type: String,
      enum: ["availability", "boost-profile", "weekly-elite", "monthly-elite"],
      required: true,
      index: true,
    },

    planName: {
      type: String,
      required: true,
      index: true,
    },

    duration: {
      type: String,
      required: true,
    },

    price: {
      type: Number,
      required: true,
      min: 0,
    },

    currency: {
      type: String,
      default: "AUD",
    },

    totalSlots: {
      type: Number,
      default: 1,
    },

    // Payment details
    orderId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },

    nowPaymentInvoiceId: {
      type: String,
      sparse: true,
      unique: true,
      index: true,
    },

    invoiceUrl: {
      type: String,
    },

    paymentId: {
      type: String,
    },

    payAmount: {
      type: String,
    },

    payCurrency: {
      type: String,
    },

    purchaseId: {
      type: String,
      default: null,
      index: true,
    },

    // Idempotency
    idempotencyKey: {
      type: String,
      default: null,
    },

    invoiceCreationStatus: {
      type: String,
      enum: ["creating", "created", "failed", "unknown"],
      default: "creating",
    },

    // Purchase-time snapshots
    planPriceAtPurchase: {
      type: Number,
      required: true,
      min: 0,
    },

    planCurrencyAtPurchase: {
      type: String,
      required: true,
    },

    planSlotsAtPurchase: {
      type: Number,
      required: true,
    },

    planDurationAtPurchase: {
      type: String,
      required: true,
    },

    // Subscription details
    totalCredits: {
      type: Number,
      default: 0,
    },

    remainingCredits: {
      type: Number,
      default: 0,
    },

    availabilityActive: {
      type: Boolean,
      default: false,
      index: true,
    },

    availabilityStart: {
      type: Date,
      default: null,
    },

    availabilityEnd: {
      type: Date,
      default: null,
      index: true,
    },

    subscriptionStart: {
      type: Date,
      default: null,
    },

    subscriptionExpiry: {
      type: Date,
      default: null,
      index: true,
    },

    isActive: {
      type: Boolean,
      default: false,
      index: true,
    },

    activatedAt: {
      type: Date,
      default: null,
    },

    status: {
      type: String,
      enum: [
        "pending",
        "active",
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
  },
  {
    timestamps: true,
  },
);

// Same idempotency key cannot create multiple transactions
// for the same user.
extraPlanSubscriptionSchema.index(
  {
    userId: 1,
    idempotencyKey: 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      idempotencyKey: { $type: "string" },
    },
  },
);

const ExtraPlanSubscriptionModel = mongoose.model(
  "ExtraPlanSubscription",
  extraPlanSubscriptionSchema,
);

export default ExtraPlanSubscriptionModel;
