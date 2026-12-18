import crypto from "crypto";
import mongoose from "mongoose";
import ExtraPlanModel from "../models/extraplanModel.js";
import EscortModel from "../models/escortModel.js";
import axios from "axios";
import ExtraPlanSubscriptionModel from "../models/extraPlanSubscriptionModel.js";

//----------------------------- create plan ----------------------------//
export const createExtraPlan = async (request, response) => {
  try {
    const {
      iconName,
      title,
      discription,
      price,
      slug,
      duration,
      currency,
      totalSlots,
    } = request.body;

    // ✅ Basic validation
    if (
      !iconName ||
      !title ||
      !slug ||
      !duration ||
      price === undefined ||
      !discription
    ) {
      return response.status(400).json({
        message: "Required fields are missing",
        success: false,
        error: true,
      });
    }

    const count = await ExtraPlanModel.countDocuments();
    if (count >= 4) {
      return response.status(400).json({
        message: "Only 4 plans allowed",
        success: false,
        error: true,
      });
    }

    // ✅ Check duplicate slug
    const existing = await ExtraPlanModel.findOne({
      slug,
    });
    if (existing) {
      return response.status(400).json({
        message: "Plan with this slug already exists",
        success: false,
        error: true,
      });
    }

    // ✅ Create plan
    const plan = new ExtraPlanModel({
      iconName,
      title,
      discription,
      price,
      slug,
      duration,
      currency,
      totalSlots,
    });

    await plan.save();

    return response.status(201).json({
      message: "Plan created successfully",
      success: true,
      error: false,
      data: plan,
    });
  } catch (error) {
    console.log("Create error", error);

    return response.status(500).json({
      message: error.message || "Sercer error",
      success: false,
      error: true,
    });
  }
};

// update plan
export const updateExtraPlan = async (request, response) => {
  try {
    const { id } = request.params;

    // ✅ Validate ObjectId
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return response.status(400).json({
        message: "Invalid plan ID",
        success: false,
        error: true,
      });
    }

    const {
      iconName,
      title,
      slug,
      duration,
      discription,
      price,
      currency,
      totalSlots,
      isActive,
    } = request.body;

    // ✅ Check plan exist
    const existingPlan = await ExtraPlanModel.findById(id);

    if (!existingPlan) {
      return response.status(404).json({
        message: "Plan not found",
        success: false,
        error: true,
      });
    }

    // ✅ Slug duplicate check (excluding current)
    if (slug) {
      const duplicate = await ExtraPlanModel.findOne({
        slug,
        _id: {
          $ne: id,
        },
      });

      if (duplicate) {
        return response.status(400).json({
          message: "Slug already in use",
          success: false,
          error: true,
        });
      }
    }

    // ✅ Update object (only passed fields)
    const updateData = {
      ...(iconName && {
        iconName,
      }),
      ...(title && {
        title,
      }),
      ...(slug && {
        slug,
      }),
      ...(duration && {
        duration,
      }),
      ...(price !== undefined && {
        price,
      }),
      ...(discription !== undefined && {
        discription,
      }),
      ...(currency && {
        currency,
      }),
      ...(totalSlots !== undefined && {
        totalSlots,
      }),
      ...(isActive !== undefined && {
        isActive,
      }),
    };

    const updatedPlan = await ExtraPlanModel.findByIdAndUpdate(id, updateData, {
      new: true,
    });

    return response.status(200).json({
      message: "Plan updated successfully",
      success: true,
      error: false,
      data: updatedPlan,
    });
  } catch (error) {
    return response.status(500).json({
      message: error.message || "Server error",
      success: false,
      error: true,
    });
  }
};

// get all plan for model
export const getAllActiveExtraPlans = async (request, response) => {
  try {
    const plans = await ExtraPlanModel.find({
      isActive: true,
    })
      .sort({
        createdAt: 1,
      })
      .lean();

    return response.status(200).json({
      message: "plans fetch successfull",
      success: true,
      count: plans.length,
      data: plans,
    });
  } catch (error) {
    return response.status(500).json({
      message: error.message,
      success: false,
      error: true,
    });
  }
};

// get all plan for admin
export const getAllExtraPlans = async (request, response) => {
  try {
    const plans = await ExtraPlanModel.find().sort({
      createdAt: 1,
    });

    return response.status(200).json({
      message: "Plan fetch successfull",
      success: true,
      count: plans.length,
      data: plans,
    });
  } catch (error) {
    return response.status(500).json({
      message: error.message,
      success: false,
      error: true,
    });
  }
};

// get selected plan
export const getSelectExtraPlan = async (request, response) => {
  try {
    const { id } = request.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return response.status(400).json({
        message: "Invalid plan ID",
        success: false,
        error: true,
      });
    }

    const plan = await ExtraPlanModel.findById(id).lean();

    if (!plan) {
      return response.status(404).json({
        message: "Plan not found",
        success: false,
        error: true,
      });
    }

    return response.status(200).json({
      message: "Plan fetch successfully",
      success: true,
      error: false,
      data: plan,
    });
  } catch (error) {
    console.log("Fetch select plan error", error.message);
    console.log(error);

    return response.status(500).json({
      message: error.message,
      success: false,
      error: true,
    });
  }
};

//-------------------------------- create Extra Plan Transaction -------------------------------------//

export const createExtraPlanTransaction = async (request, response) => {
  let transaction = null;

  console.log("REQUEST BODY:", request.body);
  console.log("CONTENT TYPE:", request.headers["content-type"]);

  try {
    const userId = request?.user?._id;
    const { planId } = request?.body || {};

    if (!planId) {
      return response.status(400).json({
        message: "PlanId is required",
        success: false,
        error: true,
      });
    }

    const idempotencyKey = request.headers["idempotency-key"];

    // -----------------------------------------
    // Basic validation
    // -----------------------------------------

    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return response.status(400).json({
        message: "Valid user ID is required.",
        success: false,
        error: true,
      });
    }

    if (!planId || !mongoose.Types.ObjectId.isValid(planId)) {
      return response.status(400).json({
        message: "Valid PlanId is required.",
        success: false,
        error: true,
      });
    }

    if (
      typeof idempotencyKey !== "string" ||
      idempotencyKey.trim().length < 10 ||
      idempotencyKey.trim().length > 200
    ) {
      return response.status(400).json({
        message: "Valid Idempotency-Key header is required.",
        success: false,
        error: true,
      });
    }

    const normalizedKey = idempotencyKey.trim();

    // -----------------------------------------
    // Check duplicate request
    // -----------------------------------------

    const existingAttempt = await ExtraPlanSubscriptionModel.findOne({
      userId,
      idempotencyKey: normalizedKey,
    });

    if (existingAttempt) {
      // Same key cannot be reused for another plan.
      if (existingAttempt.planId.toString() !== planId.toString()) {
        return response.status(409).json({
          message: "Idempotency key was already used for another plan.",
          success: false,
          error: true,
        });
      }

      if (
        existingAttempt.invoiceCreationStatus === "created" &&
        existingAttempt.invoiceUrl
      ) {
        return response.status(200).json({
          message: "Invoice already created for this request.",
          success: true,
          error: false,
          type: "invoice_created",
          orderId: existingAttempt.orderId,
          transactionId: existingAttempt._id,
          nowPaymentsInvoiceId: existingAttempt.nowPaymentInvoiceId,
          paymentUrl: existingAttempt.invoiceUrl,
          amount: existingAttempt.planPriceAtPurchase,
          currency: existingAttempt.planCurrencyAtPurchase,
        });
      }

      if (
        existingAttempt.invoiceCreationStatus === "creating" ||
        existingAttempt.invoiceCreationStatus === "unknown"
      ) {
        return response.status(202).json({
          message:
            "Your invoice creation is still being processed. Please do not start another payment attempt yet.",
          success: true,
          error: false,
          type: "payment_creation_pending",
          orderId: existingAttempt.orderId,
          transactionId: existingAttempt._id,
        });
      }

      return response.status(409).json({
        message:
          "This payment attempt could not create an invoice. Please start a new payment attempt.",
        success: false,
        error: true,
        type: "invoice_creation_failed",
        transactionId: existingAttempt._id,
      });
    }

    // -----------------------------------------
    // Find Escort and Plan
    // -----------------------------------------

    const [escort, plan] = await Promise.all([
      EscortModel.findById(userId),
      ExtraPlanModel.findById(planId),
    ]);

    if (!escort) {
      return response.status(404).json({
        message: "Escort not found.",
        success: false,
        error: true,
      });
    }

    if (!plan) {
      return response.status(404).json({
        message: "Extra plan not found.",
        success: false,
        error: true,
      });
    }

    if (!plan.isActive) {
      return response.status(400).json({
        message: "This extra plan is currently unavailable.",
        success: false,
        error: true,
      });
    }

    // -----------------------------------------
    // Validate plan details
    // -----------------------------------------

    const planPrice = Number(plan.price);
    const planCurrency = String(plan.currency || "AUD").toUpperCase();
    const planSlots = Number(plan.totalSlots ?? 1);

    if (
      !Number.isFinite(planPrice) ||
      planPrice <= 0 ||
      !Number.isFinite(planSlots) ||
      planSlots < 0
    ) {
      return response.status(400).json({
        message: "Invalid plan amount or slots.",
        success: false,
        error: true,
      });
    }

    // -----------------------------------------
    // Check same plan already active
    // Availability excluded
    // -----------------------------------------

    if (plan.planType !== "availability") {
      const existingSubscription = await ExtraPlanSubscriptionModel.findOne({
        userId,
        planId,
        isActive: true,
        subscriptionExpiry: {
          $gt: new Date(),
        },
      });

      if (existingSubscription) {
        return response.status(400).json({
          message: `You already have this ${plan.title} plan active.`,
          success: false,
          error: true,
          type: "already_active",
          subscription: existingSubscription,
        });
      }
    }

    // -----------------------------------------
    // Create unique order ID
    // -----------------------------------------

    const orderId = `EXTRA_${crypto.randomUUID()}`;

    // -----------------------------------------
    // Create transaction BEFORE invoice request
    // -----------------------------------------

    transaction = await ExtraPlanSubscriptionModel.create({
      userId,
      planId,
      planType: plan.planType,
      planName: plan.title,
      duration: plan.duration,
      price: planPrice,
      currency: planCurrency,
      totalSlots: planSlots,

      orderId,
      idempotencyKey: normalizedKey,

      planPriceAtPurchase: planPrice,
      planCurrencyAtPurchase: planCurrency,
      planSlotsAtPurchase: planSlots,
      planDurationAtPurchase: String(plan.duration),

      totalCredits: 0,
      remainingCredits: 0,

      isActive: false,
      activatedAt: null,

      status: "pending",
      invoiceCreationStatus: "creating",
    });

    // -----------------------------------------
    // NOWPayments payload
    // -----------------------------------------

    const successUrl = `${process.env.PAYMENT_SUCCESS_URL}?orderId=${encodeURIComponent(orderId)}`;

    const cancelUrl = `${process.env.PAYMENT_CANCEL_URL}?orderId=${encodeURIComponent(orderId)}`;

    const paymentData = {
      price_amount: planPrice,
      price_currency: planCurrency,
      order_id: orderId,
      order_description: `Extra Plan - ${plan.title}`,
      ipn_callback_url: process.env.NOWPAYMENTS_EXTRA_IPN_URL,
      success_url: successUrl,
      cancel_url: cancelUrl,
    };

    // -----------------------------------------
    // Create NOWPayments invoice
    // -----------------------------------------

    let nowPaymentRes;

    try {
      nowPaymentRes = await axios.post(
        `${process.env.NOWPAYMENTS_API_URL}/invoice`,
        paymentData,
        {
          headers: {
            "x-api-key": process.env.NOWPAYMENTS_API_KEY,
            "Content-Type": "application/json",
          },
          timeout: 30000,
        },
      );
    } catch (apiError) {
      const statusCode = apiError?.response?.status;

      // Network/timeout/server errors can have an
      // ambiguous result: provider may have created invoice.
      const isAmbiguous =
        !apiError.response ||
        statusCode >= 500 ||
        apiError.code === "ECONNABORTED" ||
        apiError.code === "ETIMEDOUT";

      if (isAmbiguous) {
        await ExtraPlanSubscriptionModel.updateOne(
          { _id: transaction._id },
          {
            $set: {
              invoiceCreationStatus: "unknown",
            },
          },
        );

        return response.status(202).json({
          message:
            "Invoice creation status is uncertain. Please wait for verification before retrying.",
          success: true,
          error: false,
          type: "payment_creation_pending",
          orderId,
          transactionId: transaction._id,
        });
      }

      await ExtraPlanSubscriptionModel.updateOne(
        { _id: transaction._id },
        {
          $set: {
            invoiceCreationStatus: "failed",
            status: "invoice_failed",
          },
        },
      );

      return response.status(502).json({
        message:
          apiError?.response?.data?.message ||
          "NOWPayments invoice creation failed.",
        success: false,
        error: true,
        type: "invoice_creation_failed",
      });
    }

    console.log("NOWPAYMENTS EXTRA PLAN RESPONSE:", nowPaymentRes.data);

    const paymentUrl = nowPaymentRes.data?.invoice_url;
    const invoiceId = nowPaymentRes.data?.id;

    if (!paymentUrl || !invoiceId) {
      await ExtraPlanSubscriptionModel.updateOne(
        { _id: transaction._id },
        {
          $set: {
            invoiceCreationStatus: "unknown",
          },
        },
      );

      return response.status(202).json({
        message:
          "NOWPayments response is incomplete. Invoice status requires verification.",
        success: true,
        error: false,
        type: "payment_creation_pending",
        orderId,
        transactionId: transaction._id,
      });
    }

    // -----------------------------------------
    // Save invoice details
    // -----------------------------------------

    await ExtraPlanSubscriptionModel.updateOne(
      {
        _id: transaction._id,
        invoiceCreationStatus: "creating",
      },
      {
        $set: {
          nowPaymentInvoiceId: String(invoiceId),
          invoiceUrl: paymentUrl,
          invoiceCreationStatus: "created",
        },
      },
    );

    return response.status(200).json({
      message: `Your ${plan.title} plan invoice has been created successfully.`,
      success: true,
      error: false,
      type: "invoice_created",
      orderId,
      transactionId: transaction._id,
      nowPaymentsInvoiceId: invoiceId,
      paymentUrl,
      amount: planPrice,
      currency: planCurrency,
    });
  } catch (error) {
    console.error(
      "EXTRA PLAN PAYMENT ERROR:",
      error?.response?.data || error?.message,
    );

    // -----------------------------------------
    // Handle unexpected error after transaction
    // -----------------------------------------

    if (transaction?._id) {
      try {
        await ExtraPlanSubscriptionModel.updateOne(
          {
            _id: transaction._id,
            invoiceCreationStatus: "creating",
          },
          {
            $set: {
              invoiceCreationStatus: "unknown",
            },
          },
        );
      } catch (updateError) {
        console.error("TRANSACTION STATUS UPDATE ERROR:", updateError.message);
      }
    }

    // -----------------------------------------
    // Duplicate key race handling
    // -----------------------------------------

    if (error?.code === 11000) {
      const existingAttempt = await ExtraPlanSubscriptionModel.findOne({
        userId,
        idempotencyKey: request.headers["idempotency-key"],
      });

      if (existingAttempt) {
        if (existingAttempt.planId.toString() !== planId.toString()) {
          return response.status(409).json({
            message: "Idempotency key was already used for another plan.",
            success: false,
            error: true,
          });
        }

        if (
          existingAttempt.invoiceCreationStatus === "created" &&
          existingAttempt.invoiceUrl
        ) {
          return response.status(200).json({
            message: "Invoice already created.",
            success: true,
            error: false,
            type: "invoice_created",
            orderId: existingAttempt.orderId,
            transactionId: existingAttempt._id,
            nowPaymentsInvoiceId: existingAttempt.nowPaymentInvoiceId,
            paymentUrl: existingAttempt.invoiceUrl,
          });
        }

        return response.status(202).json({
          message: "Payment attempt is being processed.",
          success: true,
          error: false,
          type: "payment_creation_pending",
          orderId: existingAttempt.orderId,
          transactionId: existingAttempt._id,
        });
      }
    }

    return response.status(500).json({
      message: "Failed to create extra plan transaction.",
      success: false,
      error: true,
    });
  }
};

// activate Extra Plan
export const activateExtraPlan = async ({ extraPayment, plan }) => {
  // =========================================================
  // AVAILABILITY
  // =========================================================

  if (plan.planType === "availability") {
    extraPayment.totalCredits = plan.totalSlots;
    extraPayment.remainingCredits = plan.totalSlots;

    extraPayment.subscriptionStart = null;
    extraPayment.subscriptionExpiry = null;
    extraPayment.isActive = true;
  }

  // =========================================================
  // BOOST PROFILE
  // =========================================================
  else if (plan.planType === "boost-profile") {
    extraPayment.totalCredits = plan.totalSlots;
    extraPayment.remainingCredits = plan.totalSlots;

    // No expiry
    extraPayment.subscriptionStart = null;
    extraPayment.subscriptionExpiry = null;
    extraPayment.isActive = true;
  }

  // =========================================================
  // WEEKLY ELITE
  // =========================================================
  else if (plan.planType === "weekly-elite") {
    // Purchased but NOT started yet
    extraPayment.totalCredits = plan.totalSlots;
    extraPayment.remainingCredits = plan.totalSlots;

    extraPayment.subscriptionStart = null;
    extraPayment.subscriptionExpiry = null;

    extraPayment.isActive = true;
  }

  // =========================================================
  // MONTHLY ELITE
  // =========================================================
  else if (plan.planType === "monthly-elite") {
    // Purchased but NOT started yet
    extraPayment.totalCredits = plan.totalSlots;
    extraPayment.remainingCredits = plan.totalSlots;

    extraPayment.subscriptionStart = null;
    extraPayment.subscriptionExpiry = null;

    extraPayment.isActive = true;
  }

  // =========================================================
  // ATTACH TO ESCORT
  // =========================================================

  await extraPayment.save();

  const escortUpdate = {
    $addToSet: {
      extraPlanSubscriptions: extraPayment._id,
    },
  };

  // Availability: add purchased credits
  if (plan.planType === "availability") {
    escortUpdate.$inc = {
      "availability.totalAvailability": plan.totalSlots,
    };
  }

  // Boost Profile: add purchased boost credits
  else if (plan.planType === "boost-profile") {
    escortUpdate.$inc = {
      "boost.totalBoost": plan.totalSlots,
      "boost.extraPlanBoost": plan.totalSlots,
    };
  }

  // Weekly Elite: add purchased credits
  else if (plan.planType === "weekly-elite") {
    const expiryDate = new Date();
    expiryDate.setDate(expiryDate.getDate() + 7);

    escortUpdate.$inc = {
      "weeklyElite.totalWeeklyElite": plan.totalSlots,
    };

    escortUpdate.$set = {
      "weeklyElite.weeklyEliteExpiry": expiryDate,
    };
  }

  // Monthly Elite: add purchased credits
  else if (plan.planType === "monthly-elite") {
    const expiryDate = new Date();
    expiryDate.setDate(expiryDate.getDate() + 30);

    escortUpdate.$inc = {
      "monthlyElite.totalMonthlyElite": plan.totalSlots,
    };

    escortUpdate.$set = {
      "monthlyElite.monthlyEliteExpiry": expiryDate,
    };
  }

  const updatedEscort = await EscortModel.findByIdAndUpdate(
    extraPayment.userId,
    escortUpdate,
    {
      new: true,
    },
  );

  if (!updatedEscort) {
    throw new Error("Escort not found while activating extra plan");
  }
};

// extra nowPayment webHook call
// =============================================
// 1. SORT OBJECT FOR NOWPAYMENTS SIGNATURE
// =============================================

const sortObjectDeep = (obj) => {
  if (Array.isArray(obj)) {
    return obj.map(sortObjectDeep);
  }

  if (obj !== null && typeof obj === "object") {
    return Object.keys(obj)
      .sort()
      .reduce((result, key) => {
        result[key] = sortObjectDeep(obj[key]);
        return result;
      }, {});
  }

  return obj;
};

// =============================================
// 2. VERIFY NOWPAYMENTS IPN SIGNATURE
// =============================================

const verifyNowPaymentsSignature = (rawBody, signature) => {
  const secret = process.env.NOWPAYMENTS_IPN_SECRET;

  if (!secret || !signature || !Buffer.isBuffer(rawBody)) {
    return false;
  }

  try {
    const event = JSON.parse(rawBody.toString("utf8"));

    const sortedPayload = JSON.stringify(sortObjectDeep(event));

    const expectedSignature = crypto
      .createHmac("sha512", secret.trim())
      .update(sortedPayload)
      .digest("hex");

    const received = Buffer.from(signature.trim(), "hex");
    const expected = Buffer.from(expectedSignature, "hex");

    if (received.length !== expected.length || received.length !== 64) {
      return false;
    }

    return crypto.timingSafeEqual(received, expected);
  } catch (error) {
    console.error("NOWPAYMENTS SIGNATURE ERROR:", error.message);
    return false;
  }
};

// =============================================
// 3. EXTRA NOWPAYMENTS WEBHOOK
// =============================================

export const extranowPaymentsWebhook = async (request, response) => {
  let session;

  try {
    // -----------------------------------------
    // Verify signature
    // -----------------------------------------

    const signature = request.headers["x-nowpayments-sig"];

    const isValidSignature = verifyNowPaymentsSignature(
      request.body,
      signature,
    );

    if (!isValidSignature) {
      console.log("EXTRA WEBHOOK: Invalid IPN signature");
      return response.sendStatus(401);
    }

    // -----------------------------------------
    // Parse raw body
    // -----------------------------------------

    const event = JSON.parse(request.body.toString("utf8"));

    console.log("EXTRA NOWPAYMENTS WEBHOOK:", event);

    const {
      invoice_id,
      payment_id,
      payment_status,
      pay_amount,
      pay_currency,
      order_id,
      purchase_id,
      price_amount,
      price_currency,
    } = event;

    // -----------------------------------------
    // Basic validation
    // -----------------------------------------

    if (!order_id || !payment_status) {
      return response.status(400).send("Missing order_id or payment_status");
    }

    if (typeof order_id !== "string" || !order_id.startsWith("EXTRA_")) {
      return response.status(400).send("Invalid extra plan order");
    }

    const supportedStatuses = [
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
    ];

    if (!supportedStatuses.includes(payment_status)) {
      console.log("Unsupported NOWPayments status:", payment_status);
      return response.sendStatus(400);
    }

    // -----------------------------------------
    // Find existing transaction by exact orderId
    // -----------------------------------------

    const existingPayment = await ExtraPlanSubscriptionModel.findOne({
      orderId: order_id,
    });

    if (!existingPayment) {
      console.log("Extra payment transaction not found:", order_id);

      // Return error so NOWPayments can retry.
      return response.sendStatus(404);
    }

    // -----------------------------------------
    // Validate invoice ID when both are present
    // -----------------------------------------

    if (
      invoice_id &&
      existingPayment.nowPaymentInvoiceId &&
      String(invoice_id) !== String(existingPayment.nowPaymentInvoiceId)
    ) {
      console.log("Invoice ID mismatch:", order_id);
      return response.sendStatus(400);
    }

    // -----------------------------------------
    // Validate purchase-time fiat amount/currency
    // Do NOT compare pay_amount with plan price.
    // pay_amount is the crypto payment amount.
    // -----------------------------------------

    const amountMismatch =
      price_amount !== undefined &&
      Number(price_amount) !== Number(existingPayment.planPriceAtPurchase);

    const currencyMismatch =
      price_currency !== undefined &&
      String(price_currency).toUpperCase() !==
        String(existingPayment.planCurrencyAtPurchase).toUpperCase();

    if (amountMismatch || currencyMismatch) {
      await ExtraPlanSubscriptionModel.updateOne(
        { _id: existingPayment._id },
        {
          $set: {
            status: "wrong_amount",
            isActive: false,
            ...(invoice_id ? { nowPaymentInvoiceId: String(invoice_id) } : {}),
            ...(payment_id ? { paymentId: String(payment_id) } : {}),
            ...(pay_amount !== undefined
              ? { payAmount: String(pay_amount) }
              : {}),
            ...(pay_currency ? { payCurrency: String(pay_currency) } : {}),
            ...(purchase_id ? { purchaseId: String(purchase_id) } : {}),
          },
        },
      );

      console.error("Extra plan payment amount/currency mismatch:", {
        order_id,
        expectedAmount: existingPayment.planPriceAtPurchase,
        receivedAmount: price_amount,
        expectedCurrency: existingPayment.planCurrencyAtPurchase,
        receivedCurrency: price_currency,
      });

      // Do not activate. Record for manual reconciliation.
      return response.sendStatus(200);
    }

    // -----------------------------------------
    // Start MongoDB transaction
    // -----------------------------------------

    session = await mongoose.startSession();

    await session.withTransaction(async () => {
      const payment = await ExtraPlanSubscriptionModel.findOne({
        orderId: order_id,
      }).session(session);

      if (!payment) {
        throw new Error("Extra plan payment not found during activation");
      }

      // ---------------------------------------
      // Save payment details
      // ---------------------------------------

      if (invoice_id) {
        payment.nowPaymentInvoiceId = String(invoice_id);
      }

      if (payment_id) {
        payment.paymentId = String(payment_id);
      }

      if (pay_amount !== undefined) {
        payment.payAmount = String(pay_amount);
      }

      if (pay_currency) {
        payment.payCurrency = String(pay_currency);
      }

      if (purchase_id) {
        payment.purchaseId = String(purchase_id);
      }

      // ---------------------------------------
      // Invoice creation may still be marked
      // creating if webhook arrives before the
      // invoice API response is saved.
      // ---------------------------------------

      if (invoice_id && payment.invoiceCreationStatus !== "failed") {
        payment.invoiceCreationStatus = "created";
      }

      // ---------------------------------------
      // Already activated: never increment again
      // ---------------------------------------

      if (payment.activatedAt) {
        // Record later refund/failure status for
        // reconciliation, but do not silently
        // revoke credits or subscription.
        if (
          payment_status === "refunded" ||
          payment_status === "failed" ||
          payment_status === "expired"
        ) {
          payment.status = payment_status;
        }

        await payment.save({ session });
        return;
      }

      // ---------------------------------------
      // Failed / expired / refunded
      // ---------------------------------------

      if (["failed", "expired", "refunded"].includes(payment_status)) {
        payment.status = payment_status;
        payment.isActive = false;

        await payment.save({ session });
        return;
      }

      // ---------------------------------------
      // Wrong amount from provider
      // ---------------------------------------

      if (payment_status === "wrong_amount") {
        payment.status = "wrong_amount";
        payment.isActive = false;

        await payment.save({ session });
        return;
      }

      // ---------------------------------------
      // Processing payment statuses
      // ---------------------------------------

      if (payment_status !== "finished") {
        payment.status = payment_status;
        payment.isActive = false;

        await payment.save({ session });
        return;
      }

      // =======================================
      // PAYMENT SUCCESS - ACTIVATE EXACTLY ONCE
      // =======================================

      const now = new Date();

      const slots = Number(payment.planSlotsAtPurchase);

      if (!Number.isFinite(slots) || slots < 0) {
        throw new Error("Invalid purchase-time plan slots");
      }

      const escortUpdate = {
        $addToSet: {
          extraPlanSubscriptions: payment._id,
        },
      };

      // ---------------------------------------
      // AVAILABILITY
      // ---------------------------------------

      if (payment.planType === "availability") {
        payment.totalCredits = slots;
        payment.remainingCredits = slots;

        payment.subscriptionStart = null;
        payment.subscriptionExpiry = null;
        payment.isActive = true;

        escortUpdate.$inc = {
          "availability.totalAvailability": slots,
        };
      }

      // ---------------------------------------
      // BOOST PROFILE
      // ---------------------------------------
      else if (payment.planType === "boost-profile") {
        payment.totalCredits = slots;
        payment.remainingCredits = slots;

        payment.subscriptionStart = null;
        payment.subscriptionExpiry = null;
        payment.isActive = true;

        escortUpdate.$inc = {
          "boost.totalBoost": slots,
          "boost.extraPlanBoost": slots,
        };
      }

      // ---------------------------------------
      // WEEKLY ELITE - 7 DAYS FROM PAYMENT
      // ---------------------------------------
      else if (payment.planType === "weekly-elite") {
        const expiryDate = new Date(now);
        expiryDate.setDate(expiryDate.getDate() + 7);

        payment.totalCredits = slots;
        payment.remainingCredits = slots;

        payment.subscriptionStart = now;
        payment.subscriptionExpiry = expiryDate;
        payment.isActive = true;

        escortUpdate.$inc = {
          "weeklyElite.totalWeeklyElite": slots,
        };

        escortUpdate.$set = {
          "weeklyElite.weeklyEliteExpiry": expiryDate,
        };
      }

      // ---------------------------------------
      // MONTHLY ELITE - 30 DAYS FROM PAYMENT
      // ---------------------------------------
      else if (payment.planType === "monthly-elite") {
        const expiryDate = new Date(now);
        expiryDate.setDate(expiryDate.getDate() + 30);

        payment.totalCredits = slots;
        payment.remainingCredits = slots;

        payment.subscriptionStart = now;
        payment.subscriptionExpiry = expiryDate;
        payment.isActive = true;

        escortUpdate.$inc = {
          "monthlyElite.totalMonthlyElite": slots,
        };

        escortUpdate.$set = {
          "monthlyElite.monthlyEliteExpiry": expiryDate,
        };
      } else {
        throw new Error(`Unsupported plan type: ${payment.planType}`);
      }

      // ---------------------------------------
      // Mark payment activated
      // ---------------------------------------

      payment.status = "finished";
      payment.activatedAt = now;

      // ---------------------------------------
      // Update Escort inside same transaction
      // ---------------------------------------

      const updatedEscort = await EscortModel.findByIdAndUpdate(
        payment.userId,
        escortUpdate,
        {
          new: true,
          session,
        },
      );

      if (!updatedEscort) {
        throw new Error("Escort not found while activating extra plan");
      }

      // ---------------------------------------
      // Save payment inside same transaction
      // ---------------------------------------

      await payment.save({ session });

      console.log("Extra plan activated successfully:", order_id);
    });

    return response.sendStatus(200);
  } catch (error) {
    console.error("EXTRA NOWPAYMENTS WEBHOOK ERROR:", error);

    return response.sendStatus(500);
  } finally {
    if (session) {
      await session.endSession();
    }
  }
};

// Fetch escort's active/usable purchased extra plans
export const fetchEscortExtraPurchasePlan = async (request, response) => {
  try {
    const userId = request?.user?._id;

    // ===================== AUTH CHECK =====================

    if (!userId) {
      return response.status(401).json({
        message: "User not authenticated",
        success: false,
        error: true,
      });
    }

    // ===================== FETCH ESCORT =====================

    const escort = await EscortModel.findById(userId).populate(
      "extraPlanSubscriptions",
    );

    if (!escort) {
      return response.status(404).json({
        message: "Escort not found",
        success: false,
        error: true,
      });
    }

    const extraPlans = escort.extraPlanSubscriptions || [];

    const now = new Date();

    // ===================== FILTER ACTIVE PLANS =====================

    const activeExtraPlans = extraPlans.filter((plan) => {
      if (!plan.isActive) {
        return false;
      }

      if ((plan.remainingCredits || 0) <= 0) {
        return false;
      }

      // ================= BOOST =================

      if (plan.planType === "boost-profile") {
        return true;
      }

      // ================= AVAILABILITY =================

      if (plan.planType === "availability") {
        return true;
      }

      // ================= WEEKLY ELITE =================

      if (plan.planType === "weekly-elite") {
        // subscriptionStart null hai
        if (!plan.subscriptionStart) {
          return true;
        }

        if (
          plan.subscriptionExpiry &&
          new Date(plan.subscriptionExpiry) <= now
        ) {
          return false;
        }

        return true;
      }

      // ================= MONTHLY ELITE =================

      if (plan.planType === "monthly-elite") {
        if (!plan.subscriptionStart) {
          return true;
        }

        if (
          plan.subscriptionExpiry &&
          new Date(plan.subscriptionExpiry) <= now
        ) {
          return false;
        }

        return true;
      }

      return false;
    });

    // ===================== NO ACTIVE PLAN =====================

    if (activeExtraPlans.length === 0) {
      return response.status(200).json({
        message: "No active extra plans found",
        success: true,
        error: false,
        status: "no_active_extra_subscription",
        data: [],
      });
    }

    // ===================== SUCCESS =====================

    return response.status(200).json({
      message: "Active extra plans fetched successfully",
      success: true,
      error: false,
      data: activeExtraPlans,
    });
  } catch (error) {
    console.error("FETCH ESCORT ACTIVE EXTRA PLAN ERROR:", error?.message);

    return response.status(500).json({
      message: "Failed to fetch active extra plan subscriptions",
      success: false,
      error: true,
    });
  }
};

// fetch Escort My All Purchased Extra Plan

export const fetchEscortAllPurchasedExtraPlan = async (request, response) => {
  try {
    const userId = request?.user?._id;

    if (!userId) {
      return response.status(401).json({
        message: "User not authenticated",
        success: false,
        error: true,
      });
    }

    const {
      planType,
      planName,
      currency,
      isActive,
      status,
      subscriptionStatus,
      availabilityStatus,
      subscriptionStartFrom,
      subscriptionStartTo,
      subscriptionExpiryFrom,
      subscriptionExpiryTo,
      availabilityStartFrom,
      availabilityStartTo,
      availabilityEndFrom,
      availabilityEndTo,
      sortBy = "newest",
      page = 1,
      limit = 10,
    } = request.query;

    const pageNumber = Math.max(Number(page) || 1, 1);
    const limitNumber = Math.min(Math.max(Number(limit) || 10, 1), 100);

    const skip = (pageNumber - 1) * limitNumber;

    const query = {
      userId: new mongoose.Types.ObjectId(userId),
    };

    // Plan Type
    if (planType && planType !== "all" && planType !== "undefined") {
      query.planType = planType;
    }

    // Plan Name
    if (planName && planName !== "all" && planName !== "undefined") {
      query.planName = planName;
    }

    // Currency
    if (currency && currency !== "all" && currency !== "undefined") {
      query.currency = currency;
    }

    // Active / Inactive
    if (
      isActive !== undefined &&
      isActive !== "" &&
      isActive !== "all" &&
      isActive !== "undefined"
    ) {
      query.isActive = isActive === "true";
    }

    // Payment / Subscription Status
    if (status && status !== "all" && status !== "undefined") {
      query.status = status;
    }

    // Subscription Status
    if (
      subscriptionStatus &&
      subscriptionStatus !== "all" &&
      subscriptionStatus !== "undefined"
    ) {
      const currentDate = new Date();

      if (subscriptionStatus === "active") {
        query.subscriptionExpiry = {
          $gte: currentDate,
        };
      }

      if (subscriptionStatus === "expired") {
        query.subscriptionExpiry = {
          $lt: currentDate,
        };
      }

      if (subscriptionStatus === "no_expiry") {
        query.$or = [
          {
            subscriptionExpiry: null,
          },
          {
            subscriptionExpiry: {
              $exists: false,
            },
          },
        ];
      }
    }

    // Availability Status
    if (
      availabilityStatus &&
      availabilityStatus !== "all" &&
      availabilityStatus !== "undefined"
    ) {
      const currentDate = new Date();

      if (availabilityStatus === "active") {
        query.availabilityActive = true;
        query.availabilityEnd = {
          $gte: currentDate,
        };
      }

      if (availabilityStatus === "inactive") {
        query.availabilityActive = false;
      }

      if (availabilityStatus === "expired") {
        query.availabilityEnd = {
          $lt: currentDate,
        };
      }
    }

    // Subscription Start Date
    if (subscriptionStartFrom || subscriptionStartTo) {
      query.subscriptionStart = {};

      if (subscriptionStartFrom) {
        query.subscriptionStart.$gte = new Date(subscriptionStartFrom);
      }

      if (subscriptionStartTo) {
        const endDate = new Date(subscriptionStartTo);
        endDate.setHours(23, 59, 59, 999);

        query.subscriptionStart.$lte = endDate;
      }
    }

    // Subscription Expiry Date
    if (subscriptionExpiryFrom || subscriptionExpiryTo) {
      query.subscriptionExpiry = {};

      if (subscriptionExpiryFrom) {
        query.subscriptionExpiry.$gte = new Date(subscriptionExpiryFrom);
      }

      if (subscriptionExpiryTo) {
        const endDate = new Date(subscriptionExpiryTo);
        endDate.setHours(23, 59, 59, 999);

        query.subscriptionExpiry.$lte = endDate;
      }
    }

    // Availability Start Date
    if (availabilityStartFrom || availabilityStartTo) {
      query.availabilityStart = {};

      if (availabilityStartFrom) {
        query.availabilityStart.$gte = new Date(availabilityStartFrom);
      }

      if (availabilityStartTo) {
        const endDate = new Date(availabilityStartTo);
        endDate.setHours(23, 59, 59, 999);

        query.availabilityStart.$lte = endDate;
      }
    }

    // Availability End Date
    if (availabilityEndFrom || availabilityEndTo) {
      query.availabilityEnd = {};

      if (availabilityEndFrom) {
        query.availabilityEnd.$gte = new Date(availabilityEndFrom);
      }

      if (availabilityEndTo) {
        const endDate = new Date(availabilityEndTo);
        endDate.setHours(23, 59, 59, 999);

        query.availabilityEnd.$lte = endDate;
      }
    }

    // Sorting
    let sortOptions = {
      createdAt: -1,
    };

    switch (sortBy) {
      case "oldest":
        sortOptions = {
          createdAt: 1,
        };
        break;

      case "price_high":
        sortOptions = {
          price: -1,
          createdAt: -1,
        };
        break;

      case "price_low":
        sortOptions = {
          price: 1,
          createdAt: -1,
        };
        break;

      case "newest":
      default:
        sortOptions = {
          createdAt: -1,
        };
        break;

      case "start_newest":
        sortOptions = {
          subscriptionStart: -1,
        };
        break;

      case "start_oldest":
        sortOptions = {
          subscriptionStart: 1,
        };
        break;

      case "expiry_latest":
        sortOptions = {
          subscriptionExpiry: -1,
        };
        break;

      case "expiry_soonest":
        sortOptions = {
          subscriptionExpiry: 1,
        };
        break;

      case "availability_latest":
        sortOptions = {
          availabilityEnd: -1,
        };
        break;

      case "availability_soonest":
        sortOptions = {
          availabilityEnd: 1,
        };
        break;
    }

    const aggregationPipeline = [
      {
        $match: query,
      },
      {
        $sort: sortOptions,
      },
      {
        $facet: {
          plans: [
            {
              $skip: skip,
            },
            {
              $limit: limitNumber,
            },
          ],
          totalCount: [
            {
              $count: "count",
            },
          ],
        },
      },
    ];

    const result =
      await ExtraPlanSubscriptionModel.aggregate(aggregationPipeline);

    const plans = result?.[0]?.plans || [];

    const totalPlans = result?.[0]?.totalCount?.[0]?.count || 0;

    const totalPages = Math.ceil(totalPlans / limitNumber) || 1;

    return response.status(200).json({
      message: "All purchased extra plans fetched successfully",
      success: true,
      error: false,
      data: plans,
      pagination: {
        totalFilteredPlans: totalPlans,
        currentPage: pageNumber,
        totalPages,
        limit: limitNumber,
        hasNextPage: pageNumber < totalPages,
        hasPreviousPage: pageNumber > 1,
      },
    });
  } catch (error) {
    console.log(
      "FETCH ESCORT ALL PURCHASED EXTRA PLANS ERROR:",
      error?.message,
    );

    return response.status(500).json({
      message: "Failed to fetch purchased extra plans",
      success: false,
      error: true,
      details: error?.message,
    });
  }
};

// Admin Fetch all purchased extra plans
export const getAllPurchasedExtraPlans = async (request, response) => {
  try {
    const {
      page = 1,
      limit = 10,
      search = "",
      planType,
      planName,
      currency,
      isActive,
      status,
      subscriptionStatus,
      availabilityStatus,
      subscriptionStartFrom,
      subscriptionStartTo,
      subscriptionExpiryFrom,
      subscriptionExpiryTo,
      availabilityStartFrom,
      availabilityStartTo,
      availabilityEndFrom,
      availabilityEndTo,
      sortBy = "newest",
    } = request.query;

    const pageNumber = Math.max(Number(page) || 1, 1);
    const limitNumber = Math.min(Math.max(Number(limit) || 10, 1), 100);
    const skip = (pageNumber - 1) * limitNumber;

    const query = {};

    if (planType && planType !== "all" && planType !== "undefined") {
      query.planType = planType;
    }

    if (planName && planName !== "all" && planName !== "undefined") {
      query.planName = planName;
    }

    if (currency && currency !== "all" && currency !== "undefined") {
      query.currency = currency;
    }

    if (
      isActive !== undefined &&
      isActive !== "" &&
      isActive !== "all" &&
      isActive !== "undefined"
    ) {
      query.isActive = isActive === "true";
    }

    if (status && status !== "all" && status !== "undefined") {
      query.status = status;
    }

    if (
      subscriptionStatus &&
      subscriptionStatus !== "all" &&
      subscriptionStatus !== "undefined"
    ) {
      const currentDate = new Date();

      if (subscriptionStatus === "active") {
        query.subscriptionExpiry = {
          $gte: currentDate,
        };
      }

      if (subscriptionStatus === "expired") {
        query.subscriptionExpiry = {
          $lt: currentDate,
        };
      }

      if (subscriptionStatus === "no_expiry") {
        query.$or = [
          {
            subscriptionExpiry: null,
          },
          {
            subscriptionExpiry: {
              $exists: false,
            },
          },
        ];
      }
    }

    if (
      availabilityStatus &&
      availabilityStatus !== "all" &&
      availabilityStatus !== "undefined"
    ) {
      const currentDate = new Date();

      if (availabilityStatus === "active") {
        query.availabilityActive = true;
        query.availabilityEnd = {
          $gte: currentDate,
        };
      }

      if (availabilityStatus === "inactive") {
        query.availabilityActive = false;
      }

      if (availabilityStatus === "expired") {
        query.availabilityEnd = {
          $lt: currentDate,
        };
      }
    }

    if (subscriptionStartFrom || subscriptionStartTo) {
      query.subscriptionStart = {};

      if (subscriptionStartFrom) {
        query.subscriptionStart.$gte = new Date(subscriptionStartFrom);
      }

      if (subscriptionStartTo) {
        const endDate = new Date(subscriptionStartTo);
        endDate.setHours(23, 59, 59, 999);
        query.subscriptionStart.$lte = endDate;
      }
    }

    if (subscriptionExpiryFrom || subscriptionExpiryTo) {
      query.subscriptionExpiry = {};

      if (subscriptionExpiryFrom) {
        query.subscriptionExpiry.$gte = new Date(subscriptionExpiryFrom);
      }

      if (subscriptionExpiryTo) {
        const endDate = new Date(subscriptionExpiryTo);
        endDate.setHours(23, 59, 59, 999);
        query.subscriptionExpiry.$lte = endDate;
      }
    }

    if (availabilityStartFrom || availabilityStartTo) {
      query.availabilityStart = {};

      if (availabilityStartFrom) {
        query.availabilityStart.$gte = new Date(availabilityStartFrom);
      }

      if (availabilityStartTo) {
        const endDate = new Date(availabilityStartTo);
        endDate.setHours(23, 59, 59, 999);
        query.availabilityStart.$lte = endDate;
      }
    }

    if (availabilityEndFrom || availabilityEndTo) {
      query.availabilityEnd = {};

      if (availabilityEndFrom) {
        query.availabilityEnd.$gte = new Date(availabilityEndFrom);
      }

      if (availabilityEndTo) {
        const endDate = new Date(availabilityEndTo);
        endDate.setHours(23, 59, 59, 999);
        query.availabilityEnd.$lte = endDate;
      }
    }

    const aggregationPipeline = [
      {
        $match: query,
      },

      {
        $lookup: {
          from: "escorts",
          localField: "userId",
          foreignField: "_id",
          as: "escort",
        },
      },

      {
        $unwind: {
          path: "$escort",
          preserveNullAndEmptyArrays: true,
        },
      },
    ];

    if (search) {
      aggregationPipeline.push({
        $match: {
          $or: [
            {
              "escort.name": {
                $regex: search,
                $options: "i",
              },
            },
            {
              "escort.email": {
                $regex: search,
                $options: "i",
              },
            },
            {
              "escort.escortId": {
                $regex: search,
                $options: "i",
              },
            },
            {
              planName: {
                $regex: search,
                $options: "i",
              },
            },
            {
              orderId: {
                $regex: search,
                $options: "i",
              },
            },
          ],
        },
      });
    }

    let sortOptions = {
      createdAt: -1,
    };

    switch (sortBy) {
      case "oldest":
        sortOptions = {
          createdAt: 1,
        };
        break;

      case "price_high":
        sortOptions = {
          price: -1,
          createdAt: -1,
        };
        break;

      case "price_low":
        sortOptions = {
          price: 1,
          createdAt: -1,
        };
        break;

      case "start_newest":
        sortOptions = {
          subscriptionStart: -1,
        };
        break;

      case "start_oldest":
        sortOptions = {
          subscriptionStart: 1,
        };
        break;

      case "expiry_latest":
        sortOptions = {
          subscriptionExpiry: -1,
        };
        break;

      case "expiry_soonest":
        sortOptions = {
          subscriptionExpiry: 1,
        };
        break;

      case "availability_latest":
        sortOptions = {
          availabilityEnd: -1,
        };
        break;

      case "availability_soonest":
        sortOptions = {
          availabilityEnd: 1,
        };
        break;

      case "newest":
      default:
        sortOptions = {
          createdAt: -1,
        };
        break;
    }

    aggregationPipeline.push({
      $facet: {
        plans: [
          {
            $sort: sortOptions,
          },
          {
            $skip: skip,
          },
          {
            $limit: limitNumber,
          },
        ],
        totalCount: [
          {
            $count: "count",
          },
        ],
      },
    });

    const result =
      await ExtraPlanSubscriptionModel.aggregate(aggregationPipeline);

    const plans = result?.[0]?.plans || [];
    const totalPlans = result?.[0]?.totalCount?.[0]?.count || 0;
    const totalPages = Math.ceil(totalPlans / limitNumber) || 1;

    return response.status(200).json({
      message: "All purchased extra plans fetched successfully",
      success: true,
      error: false,
      data: plans,
      pagination: {
        total: totalPlans,
        page: pageNumber,
        limit: limitNumber,
        totalPages,
        hasNextPage: pageNumber < totalPages,
        hasPreviousPage: pageNumber > 1,
      },
    });
  } catch (error) {
    console.log("GET ALL PURCHASED EXTRA PLANS ERROR:", error?.message);

    return response.status(500).json({
      message: "Failed to fetch purchased extra plans",
      success: false,
      error: true,
      details: error?.message,
    });
  }
};

//----------------------- One Time Api call Test controller -----------------------//

export const oneTimeUpdateEscort = async (req, res) => {
  const subscriptionStart = new Date();

  const updatedEscort = await EscortModel.updateOne(
    {
      escortId: "ES-162", // ES-12 Rovela, ES-162 Alena
    },
    {
      $set: {
        // Availability
        "availability.totalAvailability": 100,
        "availability.availabilityStart": null,
        "availability.availabilityEnd": null,

        // Boost
        "boost.totalBoost": 105,
        "boost.extraPlanBoost": 100,
        "boost.subscriptionPlanBoost": 5,
        "boost.subscriptionPlanBoostExpiry": new Date(
          subscriptionStart.getTime() + 28 * 24 * 60 * 60 * 1000,
        ),

        "boost.boostCycleDays": 28,
        "boost.profileBoostExpiry": null,

        // Weekly Elite
        "weeklyElite.totalWeeklyElite": 1,
        "weeklyElite.weeklyEliteExpiry": new Date(
          subscriptionStart.getTime() + 24 * 7 * 24 * 60 * 60 * 1000,
        ),

        // Monthly Elite
        "monthlyElite.totalMonthlyElite": 1,
        "monthlyElite.monthlyEliteExpiry": new Date(
          subscriptionStart.getTime() + 6 * 30 * 24 * 60 * 60 * 1000,
        ),
      },
    },
  );

  return res.status(200).json({
    success: true,
    message: "Escort ES-162 updated successfully",
    result: updatedEscort,
  });
};

export const oneTimeWeeklyElite = async (req, res) => {
  try {
    const { escortIds } = req.body;

    if (!Array.isArray(escortIds) || escortIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please provide escort IDs.",
      });
    }

    const subscriptionStart = new Date();

    const updatedEscorts = await EscortModel.updateMany(
      {
        escortId: { $in: escortIds },
      },
      {
        $set: {
          "weeklyElite.totalWeeklyElite": 1,
          "weeklyElite.weeklyEliteExpiry": new Date(
            subscriptionStart.getTime() + 3 * 4 * 7 * 24 * 60 * 60 * 1000,
          ),
        },
      },
    );

    return res.status(200).json({
      success: true,
      message: "Weekly Elite added successfully.",
      result: updatedEscorts,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const oneTimeMonthlyElite = async (req, res) => {
  try {
    const { escortIds } = req.body;

    if (!Array.isArray(escortIds) || escortIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please provide escort IDs.",
      });
    }

    const subscriptionStart = new Date();

    const updatedEscorts = await EscortModel.updateMany(
      {
        escortId: { $in: escortIds },
      },
      {
        $set: {
          "monthlyElite.totalMonthlyElite": 1,
          "monthlyElite.monthlyEliteExpiry": new Date(
            subscriptionStart.getTime() + 3 * 30 * 24 * 60 * 60 * 1000,
          ),
        },
      },
    );

    return res.status(200).json({
      success: true,
      message: "Monthly Elite added successfully.",
      result: updatedEscorts,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

//------------------------------------------------------------------//
//----------------- Active Extra Plan Controller -------------------//
//------------------------------------------------------------------//

// Manual Boost Profile , fetch data from escort db
export const manualProfileBoost = async (request, response) => {
  try {
    const userId = request?.user?._id;

    if (!userId) {
      return response.status(401).json({
        message: "User not authenticated",
        success: false,
        error: true,
      });
    }

    const escort = await EscortModel.findById(userId);

    if (!escort) {
      return response.status(404).json({
        message: "Escort not found",
        success: false,
        error: true,
      });
    }

    // =====================================================
    // MANUAL BOOST - EXTRA PLAN ONLY
    // =====================================================

    const extraBoosts = Number(escort.boost?.extraPlanBoost || 0);

    const totalBoosts = Number(escort.boost?.totalBoost || 0);

    if (extraBoosts <= 0 || totalBoosts <= 0) {
      return response.status(400).json({
        message: "No extra boosts available. Please purchase a boost.",
        success: false,
        error: true,
      });
    }

    // =====================================================
    // DEDUCT EXTRA BOOST
    // =====================================================

    escort.boost.extraPlanBoost = extraBoosts - 1;
    escort.boost.totalBoost = totalBoosts - 1;
    escort.boost.profileBoostExpiry = null;

    // Keep existing boost fields in sync
    escort.boostSource = "extra";
    escort.isBoosted = true;
    escort.boostedAt = new Date();
    escort.boostExpiry = null;

    await escort.save();

    return response.status(200).json({
      message: "Profile boosted successfully",
      success: true,
      error: false,
      boostSource: "extra",
      remainingBoosts: escort.boost.extraPlanBoost,
      totalBoosts: escort.boost.totalBoost,
    });
  } catch (error) {
    console.error("PROFILE BOOST ERROR:", error?.message);

    return response.status(500).json({
      message: "Failed to boost your profile",
      success: false,
      error: true,
    });
  }
};

// Manual activate availability
export const startAvailability = async (request, response) => {
  try {
    const userId = request?.user?._id;

    if (!userId) {
      return response.status(401).json({
        message: "User not authenticated",
        success: false,
        error: true,
      });
    }

    const now = new Date();
    const availabilityEnd = new Date(now.getTime() + 30 * 60 * 1000);

    const escort = await EscortModel.findOneAndUpdate(
      {
        _id: userId,
        "availability.totalAvailability": {
          $gt: 0,
        },
        $or: [
          {
            "availability.availabilityEnd": null,
          },
          {
            "availability.availabilityEnd": {
              $lte: now,
            },
          },
        ],
      },
      {
        $inc: {
          "availability.totalAvailability": -1,
        },
        $set: {
          "availability.availabilityStart": now,
          "availability.availabilityEnd": availabilityEnd,
        },
      },
      {
        new: true,
      },
    );

    if (!escort) {
      return response.status(400).json({
        message:
          "No availability slots available or availability is already active",
        success: false,
        error: true,
      });
    }

    return response.status(200).json({
      message: "You are now available for 30 minutes",
      success: true,
      error: false,
      totalAvailability: escort.availability.totalAvailability,
      availabilityStart: escort.availability.availabilityStart,
      availabilityEnd: escort.availability.availabilityEnd,
    });
  } catch (error) {
    console.error("START AVAILABILITY ERROR:", error?.message);

    return response.status(500).json({
      message: "Failed to start availability",
      success: false,
      error: true,
    });
  }
};
