import mongoose from "mongoose";
import crypto from "crypto";
import axios from "axios";
import EscortModel from "../models/escortModel.js";
import WebsiteBuilderPlanModel from "../models/websiteBuilderPlan.model.js";
import WebsiteBuilderTransactionModel from "../models/WebsiteBuilderTransactionModel.js";
import EscortWebsiteModel from "../models/escortWebsiteModel.js";

// Update existing plan
export const updateWebsiteBuilderPlan = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid plan ID",
      });
    }

    const existingPlan = await WebsiteBuilderPlanModel.findById(id);

    if (!existingPlan) {
      return res.status(404).json({
        success: false,
        message: "Plan not found",
      });
    }

    const allowedFields = [
      "title",
      "slug",
      "description",
      "duration",
      "pricing",
      "features",
      "limits",
      "isPopular",
      "isActive",
      "displayOrder",
    ];

    const updateData = {};

    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        updateData[field] = req.body[field];
      }
    });

    if (updateData.slug) {
      const duplicate = await WebsiteBuilderPlanModel.findOne({
        slug: updateData.slug,
        _id: { $ne: id },
      });

      if (duplicate) {
        return res.status(400).json({
          success: false,
          message: "Slug already in use",
        });
      }
    }

    const updatedPlan = await WebsiteBuilderPlanModel.findByIdAndUpdate(
      id,
      { $set: updateData },
      {
        new: true,
        runValidators: true,
      },
    );

    return res.status(200).json({
      success: true,
      message: "Website Builder plan updated successfully",
      data: updatedPlan,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// Get all plans for Admin
export const getAllWebsiteBuilderPlans = async (req, res) => {
  try {
    const plans = await WebsiteBuilderPlanModel.find()
      .sort({ displayOrder: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      count: plans.length,
      data: plans,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// Get all active plans for users
export const getAllActiveWebsiteBuilderPlans = async (req, res) => {
  try {
    const plans = await WebsiteBuilderPlanModel.find({
      isActive: true,
    })
      .sort({ displayOrder: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      count: plans.length,
      data: plans,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// Get single plan
export const getSingleWebsiteBuilderPlan = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid plan ID",
      });
    }

    const plan = await WebsiteBuilderPlanModel.findById(id).lean();

    if (!plan) {
      return res.status(404).json({
        success: false,
        message: "Plan not found",
      });
    }

    return res.status(200).json({
      success: true,
      data: plan,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// =============================================
// CREATE WEBSITE BUILDER TRANSACTION
// =============================================

export const createWebsiteBuilderTransaction = async (request, response) => {
  let transaction = null;
  let userId = null;
  let planId = null;
  let normalizedKey = null;
  let website = null;
  let purpose = request?.body?.purpose;

  const requestedWebsiteId = request?.body?.websiteId;

  try {
    userId = request?.user?._id;
    planId = request?.body?.planId;

    // -----------------------------------------
    // 1. BASIC VALIDATION
    // -----------------------------------------

    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return response.status(400).json({
        success: false,
        error: true,
        message: "Valid user ID is required.",
      });
    }

    if (!planId || !mongoose.Types.ObjectId.isValid(planId)) {
      return response.status(400).json({
        success: false,
        error: true,
        message: "Valid Website Builder plan ID is required.",
      });
    }

    if (
      typeof purpose !== "undefined" &&
      !["initial_purchase", "renewal"].includes(purpose)
    ) {
      return response.status(400).json({
        success: false,
        error: true,
        message: "Invalid payment purpose.",
      });
    }

    if (
      requestedWebsiteId &&
      !mongoose.Types.ObjectId.isValid(requestedWebsiteId)
    ) {
      return response.status(400).json({
        success: false,
        error: true,
        message: "Invalid website ID.",
      });
    }

    // -----------------------------------------
    // 2. FIND USER WEBSITE
    // -----------------------------------------

    website = await EscortWebsiteModel.findOne({ userId }).lean();

    if (
      requestedWebsiteId &&
      (!website || String(website._id) !== String(requestedWebsiteId))
    ) {
      return response.status(404).json({
        success: false,
        error: true,
        message: "Website not found.",
      });
    }

    // Backward compatibility with current frontend.
    purpose =
      purpose || (website?.plan?.activatedAt ? "renewal" : "initial_purchase");

    // -----------------------------------------
    // 3. VALIDATE PAYMENT PURPOSE
    // -----------------------------------------

    if (purpose === "renewal") {
      const planEndDate = website?.plan?.endDate
        ? new Date(website.plan.endDate)
        : null;

      if (
        !website ||
        !website.plan?.activatedAt ||
        !planEndDate ||
        Number.isNaN(planEndDate.getTime()) ||
        planEndDate > new Date()
      ) {
        return response.status(409).json({
          success: false,
          error: true,
          message: "Website is not eligible for renewal yet.",
        });
      }
    }

    if (purpose === "initial_purchase" && website?.plan?.activatedAt) {
      return response.status(409).json({
        success: false,
        error: true,
        message: "This website already has an activated plan.",
      });
    }

    // -----------------------------------------
    // 4. IDEMPOTENCY KEY VALIDATION
    // -----------------------------------------

    const idempotencyKey = request.headers["idempotency-key"];

    if (
      typeof idempotencyKey !== "string" ||
      idempotencyKey.trim().length < 10 ||
      idempotencyKey.trim().length > 200
    ) {
      return response.status(400).json({
        success: false,
        error: true,
        message: "Valid Idempotency-Key header is required.",
      });
    }

    normalizedKey = idempotencyKey.trim();

    // -----------------------------------------
    // 5. CHECK EXISTING TRANSACTION
    // -----------------------------------------

    const existingAttempt = await WebsiteBuilderTransactionModel.findOne({
      userId,
      idempotencyKey: normalizedKey,
    });

    const sendExistingAttempt = (attempt) => {
      if (String(attempt.planId) !== String(planId)) {
        return response.status(409).json({
          success: false,
          error: true,
          message: "Idempotency key was already used for another plan.",
        });
      }

      if (
        String(attempt.websiteId || "") !== String(website?._id || "") ||
        attempt.purpose !== purpose
      ) {
        return response.status(409).json({
          success: false,
          error: true,
          message:
            "Idempotency key was already used for another website or payment purpose.",
        });
      }

      if (attempt.invoiceCreationStatus === "created" && attempt.invoiceUrl) {
        return response.status(200).json({
          success: true,
          error: false,
          type: "invoice_created",
          message: "Invoice already created for this request.",
          transactionId: attempt._id,
          orderId: attempt.orderId,
          paymentUrl: attempt.invoiceUrl,
          nowPaymentsInvoiceId: attempt.nowPaymentInvoiceId,
          amount: attempt.priceAmount,
          currency: attempt.priceCurrency,
        });
      }

      if (["creating", "unknown"].includes(attempt.invoiceCreationStatus)) {
        return response.status(202).json({
          success: true,
          error: false,
          type: "payment_creation_pending",
          message:
            "Invoice creation is being processed. Please wait before retrying.",
          transactionId: attempt._id,
          orderId: attempt.orderId,
        });
      }

      return response.status(409).json({
        success: false,
        error: true,
        type: "invoice_creation_failed",
        message:
          "This payment attempt failed. Please start a new payment attempt.",
        transactionId: attempt._id,
      });
    };

    if (existingAttempt) {
      return sendExistingAttempt(existingAttempt);
    }

    // Check if user already has an unused successful payment
    const unusedPayment = await WebsiteBuilderTransactionModel.findOne({
      userId,
      websiteId: website?._id,
      paymentStatus: "finished",
      paymentUsageStatus: "unused",
      purpose: {
        $in: ["initial_purchase", "renewal"],
      },
    }).sort({ paidAt: -1, createdAt: -1 });

    if (unusedPayment) {
      return response.status(200).json({
        success: true,
        error: false,
        type: "payment_already_available",
        message: "You already have a successful payment awaiting deployment.",
        transactionId: unusedPayment._id,
        orderId: unusedPayment.orderId,
        paymentStatus: unusedPayment.paymentStatus,
        paymentUsageStatus: unusedPayment.paymentUsageStatus,
        planId: unusedPayment.planId,
        planSnapshot: unusedPayment.planSnapshot,
      });
    }

    // -----------------------------------------
    // 6. CHECK ESCORT AND PLAN
    // -----------------------------------------

    const [escort, plan] = await Promise.all([
      EscortModel.findById(userId).select("_id"),
      WebsiteBuilderPlanModel.findById(planId),
    ]);

    if (!escort) {
      return response.status(404).json({
        success: false,
        error: true,
        message: "Escort not found.",
      });
    }

    if (!plan) {
      return response.status(404).json({
        success: false,
        error: true,
        message: "Website Builder plan not found.",
      });
    }

    if (!plan.isActive) {
      return response.status(400).json({
        success: false,
        error: true,
        message: "This Website Builder plan is currently unavailable.",
      });
    }

    // -----------------------------------------
    // 7. VALIDATE PURCHASE PRICE
    // -----------------------------------------

    const planPrice = Number(plan.pricing?.discountedPrice);

    const planCurrency = String(plan.pricing?.currency || "AUD").toUpperCase();

    if (!Number.isFinite(planPrice) || planPrice <= 0) {
      return response.status(400).json({
        success: false,
        error: true,
        message: "Invalid plan price. A paid plan must have a valid price.",
      });
    }

    if (planCurrency !== "AUD") {
      return response.status(400).json({
        success: false,
        error: true,
        message: "Website Builder currently supports AUD currency only.",
      });
    }

    // -----------------------------------------
    // 8. CHECK NOWPAYMENTS CONFIGURATION
    // -----------------------------------------

    if (
      !process.env.NOWPAYMENTS_API_URL ||
      !process.env.NOWPAYMENTS_API_KEY ||
      !process.env.NOWPAYMENTS_WEBSITE_BUILDER_IPN_URL ||
      !process.env.NOWPAYMENTS_WEBSITE_BUILDER_SUCCESS_URL ||
      !process.env.NOWPAYMENTS_WEBSITE_BUILDER_CANCEL_URL
    ) {
      console.error("Website Builder NOWPayments configuration is incomplete.");

      return response.status(500).json({
        success: false,
        error: true,
        message: "Payment gateway configuration is incomplete.",
      });
    }

    // -----------------------------------------
    // 9. CREATE ORDER ID AND URLS
    // -----------------------------------------

    const orderId = `WB_${crypto.randomUUID()}`;

    const successUrl = new URL(
      process.env.NOWPAYMENTS_WEBSITE_BUILDER_SUCCESS_URL,
    );

    successUrl.searchParams.set("payment", "success");
    successUrl.searchParams.set("orderId", orderId);

    const cancelUrl = new URL(
      process.env.NOWPAYMENTS_WEBSITE_BUILDER_CANCEL_URL,
    );

    cancelUrl.searchParams.set("payment", "cancel");
    cancelUrl.searchParams.set("orderId", orderId);

    // -----------------------------------------
    // 10. CREATE TRANSACTION BEFORE INVOICE
    // -----------------------------------------

    transaction = await WebsiteBuilderTransactionModel.create({
      userId,
      planId,

      planSnapshot: {
        planKey: plan.planKey,
        title: plan.title,
        slug: plan.slug,
        description: plan.description,

        duration: {
          value: plan.duration.value,
          unit: plan.duration.unit,
        },

        features: plan.features || [],

        limits: {
          pages: plan.limits?.pages ?? 0,
          templates: plan.limits?.templates ?? 0,
          storage: plan.limits?.storage ?? 0,
          customDomain: plan.limits?.customDomain ?? false,
        },
      },

      websiteId: website?._id || null,
      purpose,

      paymentUsageStatus: "unused",
      activatedAt: null,
      deploymentId: null,

      orderId,
      idempotencyKey: normalizedKey,

      priceAmount: planPrice,
      priceCurrency: planCurrency,

      invoiceCreationStatus: "creating",
      paymentStatus: "pending",
    });

    successUrl.searchParams.set("transactionId", String(transaction._id));

    cancelUrl.searchParams.set("transactionId", String(transaction._id));

    // -----------------------------------------
    // 11. NOWPAYMENTS INVOICE PAYLOAD
    // -----------------------------------------

    const paymentData = {
      price_amount: planPrice,
      price_currency: planCurrency,
      order_id: orderId,
      order_description: `Website Builder - ${plan.title}`,
      ipn_callback_url: process.env.NOWPAYMENTS_WEBSITE_BUILDER_IPN_URL,
      success_url: successUrl.toString(),
      cancel_url: cancelUrl.toString(),
    };

    // -----------------------------------------
    // 12. CREATE NOWPAYMENTS INVOICE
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

      const isAmbiguous =
        !apiError.response ||
        statusCode >= 500 ||
        apiError.code === "ECONNABORTED" ||
        apiError.code === "ETIMEDOUT";

      if (isAmbiguous) {
        await WebsiteBuilderTransactionModel.updateOne(
          { _id: transaction._id },
          {
            $set: {
              invoiceCreationStatus: "unknown",
            },
          },
        );

        return response.status(202).json({
          success: true,
          error: false,
          type: "payment_creation_pending",
          message:
            "Invoice creation status is uncertain. Please wait for verification before retrying.",
          transactionId: transaction._id,
          orderId,
        });
      }

      await WebsiteBuilderTransactionModel.updateOne(
        { _id: transaction._id },
        {
          $set: {
            invoiceCreationStatus: "failed",
            paymentStatus: "invoice_failed",
          },
        },
      );

      return response.status(502).json({
        success: false,
        error: true,
        type: "invoice_creation_failed",
        message:
          apiError?.response?.data?.message ||
          "NOWPayments invoice creation failed.",
      });
    }

    // -----------------------------------------
    // 13. VALIDATE INVOICE RESPONSE
    // -----------------------------------------

    const paymentUrl = nowPaymentRes.data?.invoice_url;

    const invoiceId = nowPaymentRes.data?.id;

    if (!paymentUrl || !invoiceId) {
      await WebsiteBuilderTransactionModel.updateOne(
        { _id: transaction._id },
        {
          $set: {
            invoiceCreationStatus: "unknown",
          },
        },
      );

      return response.status(202).json({
        success: true,
        error: false,
        type: "payment_creation_pending",
        message:
          "NOWPayments response is incomplete. Invoice verification is required.",
        transactionId: transaction._id,
        orderId,
      });
    }

    // -----------------------------------------
    // 14. SAVE INVOICE DETAILS
    // -----------------------------------------

    const updatedTransaction =
      await WebsiteBuilderTransactionModel.findOneAndUpdate(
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
        { new: true },
      );

    if (!updatedTransaction) {
      return response.status(202).json({
        success: true,
        error: false,
        type: "payment_creation_pending",
        message: "Invoice was created but transaction confirmation is pending.",
        transactionId: transaction._id,
        orderId,
      });
    }

    // -----------------------------------------
    // 15. SUCCESS RESPONSE
    // -----------------------------------------

    return response.status(200).json({
      success: true,
      error: false,
      type: "invoice_created",
      message: "Website Builder payment invoice created successfully.",
      transactionId: updatedTransaction._id,
      orderId,
      nowPaymentsInvoiceId: invoiceId,
      paymentUrl,
      amount: planPrice,
      currency: planCurrency,
    });
  } catch (error) {
    console.error(
      "WEBSITE BUILDER TRANSACTION ERROR:",
      error?.response?.data || error?.message,
    );

    // -----------------------------------------
    // 16. HANDLE UNEXPECTED ERROR
    // -----------------------------------------

    if (transaction?._id) {
      try {
        await WebsiteBuilderTransactionModel.updateOne(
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
        console.error(
          "WEBSITE BUILDER TRANSACTION STATUS ERROR:",
          updateError.message,
        );
      }
    }

    // -----------------------------------------
    // 17. HANDLE DUPLICATE KEY RACE
    // -----------------------------------------

    if (error?.code === 11000 && userId && normalizedKey) {
      try {
        const existingAttempt = await WebsiteBuilderTransactionModel.findOne({
          userId,
          idempotencyKey: normalizedKey,
        });

        if (existingAttempt) {
          if (String(existingAttempt.planId) !== String(planId)) {
            return response.status(409).json({
              success: false,
              error: true,
              message: "Idempotency key was already used for another plan.",
            });
          }

          if (
            String(existingAttempt.websiteId || "") !==
              String(website?._id || "") ||
            existingAttempt.purpose !== purpose
          ) {
            return response.status(409).json({
              success: false,
              error: true,
              message:
                "Idempotency key was already used for another website or payment purpose.",
            });
          }

          if (
            existingAttempt.invoiceCreationStatus === "created" &&
            existingAttempt.invoiceUrl
          ) {
            return response.status(200).json({
              success: true,
              error: false,
              type: "invoice_created",
              message: "Invoice already created.",
              transactionId: existingAttempt._id,
              orderId: existingAttempt.orderId,
              nowPaymentsInvoiceId: existingAttempt.nowPaymentInvoiceId,
              paymentUrl: existingAttempt.invoiceUrl,
              amount: existingAttempt.priceAmount,
              currency: existingAttempt.priceCurrency,
            });
          }

          return response.status(202).json({
            success: true,
            error: false,
            type: "payment_creation_pending",
            message: "Payment attempt is being processed.",
            transactionId: existingAttempt._id,
            orderId: existingAttempt.orderId,
          });
        }
      } catch (duplicateError) {
        console.error(
          "DUPLICATE TRANSACTION LOOKUP ERROR:",
          duplicateError.message,
        );
      }
    }

    return response.status(500).json({
      success: false,
      error: true,
      message: "Failed to create Website Builder transaction.",
    });
  }
};

// =============================================
// GET WEBSITE BUILDER TRANSACTION STATUS
// =============================================

export const getWebsiteBuilderTransaction = async (request, response) => {
  try {
    const userId = request?.user?._id;
    const { id } = request.params;

    // -----------------------------------------
    // 1. VALIDATE USER
    // -----------------------------------------

    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return response.status(401).json({
        success: false,
        error: true,
        message: "Unauthorized user.",
      });
    }

    // -----------------------------------------
    // 2. VALIDATE TRANSACTION ID
    // -----------------------------------------

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return response.status(400).json({
        success: false,
        error: true,
        message: "Invalid transaction ID.",
      });
    }

    // -----------------------------------------
    // 3. FIND USER'S TRANSACTION
    // -----------------------------------------

    const transaction = await WebsiteBuilderTransactionModel.findOne({
      _id: id,
      userId,
    })
      .select(
        [
          "orderId",
          "planId",
          "planSnapshot",
          "priceAmount",
          "priceCurrency",
          "nowPaymentInvoiceId",
          "invoiceUrl",
          "invoiceCreationStatus",
          "paymentId",
          "purchaseId",
          "payAmount",
          "payCurrency",
          "paymentStatus",
          "paidAt",
          "createdAt",
          "updatedAt",
        ].join(" "),
      )
      .lean();

    if (!transaction) {
      return response.status(404).json({
        success: false,
        error: true,
        message: "Website Builder transaction not found.",
      });
    }

    // -----------------------------------------
    // 4. SUCCESS RESPONSE
    // -----------------------------------------

    return response.status(200).json({
      success: true,
      error: false,
      message: "Transaction details fetched successfully.",
      data: transaction,
    });
  } catch (error) {
    console.error("GET WEBSITE BUILDER TRANSACTION ERROR:", error.message);

    return response.status(500).json({
      success: false,
      error: true,
      message: "Failed to fetch transaction details.",
    });
  }
};

// =============================================
// NOWPAYMENTS WEBHOOK HELPERS
// =============================================

const sortWebsiteBuilderWebhookPayload = (obj) => {
  if (Array.isArray(obj)) {
    return obj.map(sortWebsiteBuilderWebhookPayload);
  }

  if (obj !== null && typeof obj === "object") {
    return Object.keys(obj)
      .sort()
      .reduce((result, key) => {
        result[key] = sortWebsiteBuilderWebhookPayload(obj[key]);
        return result;
      }, {});
  }

  return obj;
};

// =============================================
// VERIFY NOWPAYMENTS IPN SIGNATURE
// =============================================

const verifyWebsiteBuilderNowPaymentsSignature = (rawBody, signature) => {
  const secret = process.env.NOWPAYMENTS_IPN_SECRET;

  if (!secret || !signature || !Buffer.isBuffer(rawBody)) {
    return false;
  }

  try {
    const event = JSON.parse(rawBody.toString("utf8"));

    const sortedPayload = JSON.stringify(
      sortWebsiteBuilderWebhookPayload(event),
    );

    const expectedSignature = crypto
      .createHmac("sha512", secret.trim())
      .update(sortedPayload)
      .digest("hex");

    const received = Buffer.from(signature.trim(), "hex");
    const expected = Buffer.from(expectedSignature, "hex");

    if (received.length !== expected.length || received.length !== 64) {
      return false;
    }

    console.log("WEBHOOK DEBUG:", {
      isBuffer: Buffer.isBuffer(rawBody),
      signatureReceived: !!signature,
      signatureLength: signature?.length,
      rawBody: rawBody?.toString("utf8"),
      sortedPayload: sortedPayload,
      expectedLength: expectedSignature.length,
      receivedLength: signature?.trim().length,
    });

    return crypto.timingSafeEqual(received, expected);
  } catch (error) {
    console.error("WEBSITE BUILDER WEBHOOK SIGNATURE ERROR:", error.message);

    return false;
  }
};

// =============================================
// COMPARE PAYMENT AMOUNT
// =============================================

const isWebsiteBuilderAmountMatching = (receivedAmount, expectedAmount) => {
  if (
    receivedAmount === undefined ||
    receivedAmount === null ||
    !Number.isFinite(Number(receivedAmount))
  ) {
    return false;
  }

  // Compare to 2 decimal places for AUD.
  return (
    Math.round(Number(receivedAmount) * 100) ===
    Math.round(Number(expectedAmount) * 100)
  );
};

// =============================================
// NOWPAYMENTS WEBSITE BUILDER WEBHOOK
// =============================================

export const websiteBuilderNowPaymentsWebhook = async (request, response) => {
  try {
    // -----------------------------------------
    // 1. VERIFY SIGNATURE
    // -----------------------------------------

    const signature = request.headers["x-nowpayments-sig"];

    const isValidSignature = verifyWebsiteBuilderNowPaymentsSignature(
      request.body,
      signature,
    );

    console.log("WEBHOOK SIGNATURE DEBUG:", {
      isBuffer: Buffer.isBuffer(request.body),
      body: request.body?.toString("utf8"),
      signatureExists: !!request.headers["x-nowpayments-sig"],
      signatureLength: request.headers["x-nowpayments-sig"]?.length,
    });

    if (!isValidSignature) {
      console.log("WEBSITE BUILDER WEBHOOK: Invalid IPN signature");

      return response.sendStatus(401);
    }

    // -----------------------------------------
    // 2. PARSE WEBHOOK BODY
    // -----------------------------------------

    const event = JSON.parse(request.body.toString("utf8"));

    console.log("WEBSITE BUILDER NOWPAYMENTS WEBHOOK:", event);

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
    // 3. BASIC VALIDATION
    // -----------------------------------------

    if (
      !order_id ||
      typeof order_id !== "string" ||
      !order_id.startsWith("WB_") ||
      !payment_status
    ) {
      return response
        .status(400)
        .send("Invalid Website Builder payment order.");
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
      console.log(
        "Unsupported Website Builder payment status:",
        payment_status,
      );

      return response.sendStatus(400);
    }

    // -----------------------------------------
    // 4. FIND TRANSACTION
    // -----------------------------------------

    const transaction = await WebsiteBuilderTransactionModel.findOne({
      orderId: order_id,
    });

    if (!transaction) {
      console.log("Website Builder transaction not found:", order_id);

      // Allow NOWPayments to retry.
      return response.sendStatus(404);
    }

    // -----------------------------------------
    // 5. VALIDATE INVOICE ID
    // -----------------------------------------

    if (
      invoice_id &&
      transaction.nowPaymentInvoiceId &&
      String(invoice_id) !== String(transaction.nowPaymentInvoiceId)
    ) {
      console.error("Website Builder invoice ID mismatch:", order_id);

      return response.status(400).send("Invoice ID mismatch.");
    }

    // -----------------------------------------
    // 6. VALIDATE FIAT AMOUNT AND CURRENCY
    // -----------------------------------------

    const amountMatches = isWebsiteBuilderAmountMatching(
      price_amount,
      transaction.priceAmount,
    );

    const currencyMatches =
      price_currency !== undefined &&
      String(price_currency).toUpperCase() ===
        String(transaction.priceCurrency).toUpperCase();

    if (!amountMatches || !currencyMatches) {
      await WebsiteBuilderTransactionModel.updateOne(
        {
          _id: transaction._id,
          paymentStatus: { $ne: "finished" },
        },
        {
          $set: {
            paymentStatus: "wrong_amount",

            ...(invoice_id ? { nowPaymentInvoiceId: String(invoice_id) } : {}),

            ...(payment_id ? { paymentId: String(payment_id) } : {}),

            ...(pay_amount !== undefined
              ? { payAmount: String(pay_amount) }
              : {}),

            ...(pay_currency
              ? { payCurrency: String(pay_currency).toUpperCase() }
              : {}),

            ...(purchase_id ? { purchaseId: String(purchase_id) } : {}),

            paymentResponse: event,
          },
        },
      );

      console.error("Website Builder payment amount/currency mismatch:", {
        orderId: order_id,
        expectedAmount: transaction.priceAmount,
        receivedAmount: price_amount,
        expectedCurrency: transaction.priceCurrency,
        receivedCurrency: price_currency,
      });

      // Record mismatch; no payment success.
      return response.sendStatus(200);
    }

    // -----------------------------------------
    // 7. PREPARE UPDATE DATA
    // -----------------------------------------

    const updateData = {
      ...(invoice_id ? { nowPaymentInvoiceId: String(invoice_id) } : {}),

      ...(payment_id ? { paymentId: String(payment_id) } : {}),

      ...(pay_amount !== undefined ? { payAmount: String(pay_amount) } : {}),

      ...(pay_currency
        ? { payCurrency: String(pay_currency).toUpperCase() }
        : {}),

      ...(purchase_id ? { purchaseId: String(purchase_id) } : {}),

      paymentResponse: event,
    };

    // -----------------------------------------
    // 8. HANDLE ALREADY FINISHED TRANSACTION
    // -----------------------------------------

    if (transaction.paymentStatus === "finished") {
      // Do not allow old webhook events to downgrade
      // an already successful transaction.
      if (payment_status === "refunded") {
        await WebsiteBuilderTransactionModel.updateOne(
          {
            _id: transaction._id,
            paymentStatus: "finished",
          },
          {
            $set: {
              ...updateData,
              paymentStatus: "refunded",
            },
          },
        );
      } else {
        // Keep successful status unchanged.
        await WebsiteBuilderTransactionModel.updateOne(
          {
            _id: transaction._id,
            paymentStatus: "finished",
          },
          {
            $set: updateData,
          },
        );
      }

      return response.sendStatus(200);
    }

    // -----------------------------------------
    // 9. HANDLE PAYMENT STATUS
    // -----------------------------------------

    if (payment_status !== "finished") {
      await WebsiteBuilderTransactionModel.updateOne(
        {
          _id: transaction._id,
          paymentStatus: {
            $nin: ["finished", "refunded"],
          },
        },
        {
          $set: {
            ...updateData,
            paymentStatus,
          },
        },
      );

      return response.sendStatus(200);
    }

    // -----------------------------------------
    // 10. PAYMENT SUCCESS
    // -----------------------------------------

    const updatedTransaction =
      await WebsiteBuilderTransactionModel.findOneAndUpdate(
        {
          _id: transaction._id,

          // Prevent duplicate success processing.
          paymentStatus: {
            $nin: ["finished", "refunded"],
          },
        },
        {
          $set: {
            ...updateData,
            paymentStatus: "finished",
            paymentUsageStatus: "unused",
            paidAt: new Date(),
          },
        },
        {
          new: true,
        },
      );

    if (!updatedTransaction) {
      // Another webhook request may have already
      // processed the successful payment.
      return response.sendStatus(200);
    }

    console.log("Website Builder payment marked successful:", order_id);

    // -----------------------------------------
    // 11. WEBHOOK SUCCESS RESPONSE
    // -----------------------------------------

    return response.sendStatus(200);
  } catch (error) {
    console.error("WEBSITE BUILDER NOWPAYMENTS WEBHOOK ERROR:", error);

    // NOWPayments can retry after server errors.
    return response.sendStatus(500);
  }
};

// =============================================
// GET MY PURCHASED WEBSITE BUILDER PLAN
// =============================================

export const getMyPurchasedWebsiteBuilderPlan = async (request, response) => {
  try {
    const userId = request?.user?._id;

    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return response.status(401).json({
        success: false,
        error: true,
        message: "Unauthorized user.",
      });
    }

    const website = await EscortWebsiteModel.findOne({
      userId,
    })
      .select("_id plan status reviewStatus deploymentStatus")
      .lean();

    if (!website) {
      return response.status(200).json({
        success: true,
        error: false,
        message: "No website found.",
        data: null,
      });
    }

    // Only an unused successful payment can be activated.
    const transaction = await WebsiteBuilderTransactionModel.findOne({
      userId,
      websiteId: website._id,
      paymentStatus: "finished",
      paymentUsageStatus: "unused",
      purpose: {
        $in: ["initial_purchase", "renewal"],
      },
    })
      .sort({ paidAt: -1, createdAt: -1 })
      .select(
        "orderId websiteId purpose planId planSnapshot priceAmount priceCurrency paymentStatus paidAt activatedAt createdAt",
      )
      .lean();

    return response.status(200).json({
      success: true,
      error: false,
      message: transaction
        ? "Unused purchased plan fetched successfully."
        : "No unused purchased plan found.",
      data: transaction,
    });
  } catch (error) {
    console.error("GET PURCHASED WEBSITE BUILDER PLAN:", error);

    return response.status(500).json({
      success: false,
      error: true,
      message: "Failed to fetch purchased plan.",
    });
  }
};
