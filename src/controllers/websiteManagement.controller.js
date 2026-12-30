import mongoose from "mongoose";
import EscortWebsiteModel from "../models/escortWebsiteModel.js";
import WebsiteBuilderTransactionModel from "../models/WebsiteBuilderTransactionModel.js";
import EscortModel from "../models/escortModel.js";

// --------------------------------------------------
// GET ALL WEBSITE REQUESTS FOR ADMIN
// --------------------------------------------------

export const getAllWebsiteRequests = async (req, res) => {
  try {
    // 1. Pagination
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(
      Math.max(parseInt(req.query.limit, 10) || 10, 1),
      100,
    );
    const skip = (page - 1) * limit;

    // 2. Filters
    const allowedReviewStatuses = [
      "pending",
      "approved",
      "rejected",
      "not_submitted",
    ];

    const reviewStatus = String(req.query.reviewStatus || "pending")
      .trim()
      .toLowerCase();

    if (!allowedReviewStatuses.includes(reviewStatus)) {
      return res.status(400).json({
        success: false,
        message: "Invalid review status filter.",
      });
    }

    const search = String(req.query.search || "").trim();
    const planKey = String(req.query.planKey || "")
      .trim()
      .toUpperCase();

    const fromDate = req.query.fromDate ? new Date(req.query.fromDate) : null;

    const toDate = req.query.toDate ? new Date(req.query.toDate) : null;

    if (
      (fromDate && Number.isNaN(fromDate.getTime())) ||
      (toDate && Number.isNaN(toDate.getTime()))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid date filter.",
      });
    }

    if (fromDate && toDate && fromDate > toDate) {
      return res.status(400).json({
        success: false,
        message: "fromDate cannot be later than toDate.",
      });
    }

    if (planKey && !["BASIC", "STANDARD", "PREMIUM"].includes(planKey)) {
      return res.status(400).json({
        success: false,
        message: "Invalid plan filter.",
      });
    }

    // 3. Search owner records first.
    // This avoids searching against populated fields after pagination.
    let matchingUserIds = null;

    if (search) {
      const regex = new RegExp(
        search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i",
      );

      const matchingUsers = await EscortModel.find({
        $or: [
          { name: regex },
          { email: regex },
          { escortId: regex },
          { mobile: regex },
        ],
      }).distinct("_id");

      matchingUserIds = matchingUsers;

      // Also allow searching by subdomain.
      const matchingWebsites = await EscortWebsiteModel.find({
        "domain.subdomain": regex,
      }).distinct("userId");

      matchingUserIds = [
        ...new Set([
          ...matchingUserIds.map(String),
          ...matchingWebsites.map(String),
        ]),
      ];

      matchingUserIds = matchingUserIds.map(
        (id) => new mongoose.Types.ObjectId(id),
      );

      if (!matchingUserIds.length) {
        return res.status(200).json({
          success: true,
          message: "Website requests fetched successfully.",
          data: [],
          pagination: {
            total: 0,
            page,
            limit,
            totalPages: 0,
            hasNextPage: false,
            hasPrevPage: page > 1,
          },
        });
      }
    }

    // 4. Build website query.
    const websiteQuery = {
      reviewStatus,
    };

    if (matchingUserIds) {
      websiteQuery.userId = { $in: matchingUserIds };
    }

    if (fromDate || toDate) {
      websiteQuery.reviewSubmittedAt = {};

      if (fromDate) {
        websiteQuery.reviewSubmittedAt.$gte = fromDate;
      }

      if (toDate) {
        const endOfDay = new Date(toDate);
        endOfDay.setHours(23, 59, 59, 999);

        websiteQuery.reviewSubmittedAt.$lte = endOfDay;
      }
    }

    // 5. Plan filter through successful initial purchase transactions.
    if (planKey) {
      const matchingTransactions = await WebsiteBuilderTransactionModel.find({
        purpose: "initial_purchase",
        paymentStatus: "finished",
        "planSnapshot.planKey": planKey,
      }).select("_id websiteId");

      const matchingWebsiteIds = matchingTransactions
        .map((transaction) => transaction.websiteId)
        .filter(Boolean);

      websiteQuery._id = { $in: matchingWebsiteIds };
    }

    // 6. Count total records.
    const total = await EscortWebsiteModel.countDocuments(websiteQuery);

    // 7. Fetch paginated websites.
    const websites = await EscortWebsiteModel.find(websiteQuery)
      .populate({
        path: "userId",
        model: EscortModel,
        select:
          "name email mobile country countryCode city escortId status isVerified",
      })
      .populate({
        path: "templateId",
      })
      .sort({
        reviewSubmittedAt: -1,
        createdAt: -1,
      })
      .skip(skip)
      .limit(limit)
      .lean();

    // 8. Fetch exact linked transactions.
    const transactionIds = websites
      .map((website) => website.payment?.transactionId)
      .filter((id) => mongoose.Types.ObjectId.isValid(id));

    const transactionObjectIds = transactionIds.map(
      (id) => new mongoose.Types.ObjectId(id),
    );

    const transactions = transactionObjectIds.length
      ? await WebsiteBuilderTransactionModel.find({
          _id: { $in: transactionObjectIds },
          paymentStatus: "finished",
          purpose: "initial_purchase",
        })
          .populate({
            path: "planId",
            select:
              "planKey title slug description duration pricing features limits",
          })
          .lean()
      : [];

    const transactionMap = new Map(
      transactions.map((transaction) => [String(transaction._id), transaction]),
    );

    // 9. Build clean admin response.
    const requests = websites.map((website) => {
      const transactionId = website.payment?.transactionId
        ? String(website.payment.transactionId)
        : null;

      const transaction = transactionId
        ? transactionMap.get(transactionId) || null
        : null;

      const subdomain = website.domain?.subdomain || "";

      const websiteUrl = subdomain
        ? `https://${subdomain}.greenevelvet.com`
        : null;

      return {
        websiteId: website._id,

        owner: website.userId
          ? {
              _id: website.userId._id,
              escortId: website.userId.escortId,
              name: website.userId.name,
              email: website.userId.email,
              mobile: website.userId.mobile,
              country: website.userId.country,
              countryCode: website.userId.countryCode,
              city: website.userId.city,
              accountStatus: website.userId.status,
              isVerified: website.userId.isVerified,
            }
          : null,

        website: {
          status: website.status,
          currentStep: website.currentStep,
          template: website.templateId,
          templateCode: website.templateCode,
          layoutKey: website.layoutKey,
          content: website.content,
          seo: website.seo,
          customTheme: website.customTheme,
          domain: website.domain,
          websiteUrl,
        },

        review: {
          status: website.reviewStatus,
          submittedAt: website.reviewSubmittedAt,
          reviewedAt: website.reviewedAt,
          reviewedBy: website.reviewedBy,
          remarks: website.reviewRemarks,
        },

        deployment: {
          status: website.deploymentStatus,
          deploymentId: website.deploymentId,
          deploymentError: website.deploymentError,
          deployedAt: website.deployedAt,
        },

        payment: transaction
          ? {
              transactionId: transaction._id,
              orderId: transaction.orderId,
              purpose: transaction.purpose,
              paymentStatus: transaction.paymentStatus,
              paymentUsageStatus: transaction.paymentUsageStatus,
              amount: transaction.priceAmount,
              currency: transaction.priceCurrency,
              paidAt: transaction.paidAt,
              plan: transaction.planSnapshot,
              planId: transaction.planId,
            }
          : null,

        createdAt: website.createdAt,
        updatedAt: website.updatedAt,
      };
    });

    return res.status(200).json({
      success: true,
      message: "Website requests fetched successfully.",
      data: requests,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasNextPage: page < Math.ceil(total / limit),
        hasPrevPage: page > 1,
      },
      filters: {
        reviewStatus,
        search,
        planKey: planKey || null,
        fromDate: fromDate || null,
        toDate: toDate || null,
      },
    });
  } catch (error) {
    console.error("getAllWebsiteRequests error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch website requests.",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};

// --------------------------------------------------
// GET WEBSITE REQUEST PREVIEW FOR ADMIN
// --------------------------------------------------

export const getWebsiteRequestPreview = async (req, res) => {
  try {
    const { websiteId } = req.params;

    // 1. Validate website ID
    if (!mongoose.Types.ObjectId.isValid(websiteId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid website ID.",
      });
    }

    // 2. Fetch website with owner and selected template
    const website = await EscortWebsiteModel.findById(websiteId)
      .populate({
        path: "userId",
        model: EscortModel,
        select:
          "name email mobile country countryCode city escortId status isVerified",
      })
      .populate({
        path: "templateId",
      })
      .lean();

    if (!website) {
      return res.status(404).json({
        success: false,
        message: "Website request not found.",
      });
    }

    // 3. Get exact linked payment transaction
    const transactionId = website.payment?.transactionId;

    let transaction = null;

    if (transactionId && mongoose.Types.ObjectId.isValid(transactionId)) {
      transaction = await WebsiteBuilderTransactionModel.findOne({
        _id: transactionId,
        websiteId: website._id,
        userId: website.userId?._id || website.userId,
        purpose: "initial_purchase",
        paymentStatus: "finished",
      })
        .select(
          "orderId planId planSnapshot priceAmount priceCurrency paymentStatus paymentUsageStatus paidAt purpose",
        )
        .lean();
    }

    // 4. Build website URL
    const subdomain = website.domain?.subdomain || "";

    const websiteUrl = subdomain
      ? `https://${subdomain}.greenevelvet.com`
      : null;

    // 5. Return preview data
    return res.status(200).json({
      success: true,
      message: "Website preview data fetched successfully.",

      data: {
        websiteId: website._id,

        owner: website.userId
          ? {
              _id: website.userId._id,
              name: website.userId.name,
              email: website.userId.email,
              mobile: website.userId.mobile,
              country: website.userId.country,
              countryCode: website.userId.countryCode,
              city: website.userId.city,
              escortId: website.userId.escortId,
              accountStatus: website.userId.status,
              isVerified: website.userId.isVerified,
            }
          : null,

        website: {
          status: website.status,
          currentStep: website.currentStep,

          template: website.templateId || null,
          templateCode: website.templateCode,
          layoutKey: website.layoutKey,

          content: website.content || {},
          seo: website.seo || {},
          customTheme: website.customTheme || {},

          domain: website.domain || {},
          websiteUrl,
        },

        review: {
          status: website.reviewStatus,
          submittedAt: website.reviewSubmittedAt,
          reviewedAt: website.reviewedAt,
          remarks: website.reviewRemarks,
        },

        deployment: {
          status: website.deploymentStatus,
          deployedAt: website.deployedAt,
        },

        payment: transaction
          ? {
              transactionId: transaction._id,
              orderId: transaction.orderId,
              purpose: transaction.purpose,
              paymentStatus: transaction.paymentStatus,
              paymentUsageStatus: transaction.paymentUsageStatus,
              amount: transaction.priceAmount,
              currency: transaction.priceCurrency,
              paidAt: transaction.paidAt,
              plan: transaction.planSnapshot,
              planId: transaction.planId,
            }
          : null,

        preview: {
          isAdminPreview: true,
          isReadOnly: true,
          isLive: website.status === "published",
        },

        createdAt: website.createdAt,
        updatedAt: website.updatedAt,
      },
    });
  } catch (error) {
    console.error("getWebsiteRequestPreview error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch website preview.",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};

// --------------------------------------------------
// GET WEBSITE REQUEST PREVIEW FOR ADMIN
// --------------------------------------------------

export const approveWebsiteRequest = async (req, res) => {
  try {
    const { websiteId } = req.params;

    // Admin ID: adjust according to your admin auth middleware.
    const adminId = req.admin?._id || req.admin?.id;

    if (!adminId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized admin.",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(websiteId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid website ID.",
      });
    }

    const website = await EscortWebsiteModel.findById(websiteId);

    if (!website) {
      return res.status(404).json({
        success: false,
        message: "Website request not found.",
      });
    }

    if (website.reviewStatus !== "pending") {
      return res.status(409).json({
        success: false,
        message: `Website cannot be approved. Current review status: ${website.reviewStatus}.`,
        reviewStatus: website.reviewStatus,
      });
    }

    if (website.status === "suspended") {
      return res.status(403).json({
        success: false,
        message: "Suspended websites cannot be approved.",
      });
    }

    // Approval does not publish or deploy the website.
    // Payment remains unused.
    const updatedWebsite = await EscortWebsiteModel.findOneAndUpdate(
      {
        _id: websiteId,
        reviewStatus: "pending",
        status: { $ne: "suspended" },
      },
      {
        $set: {
          reviewStatus: "approved",
          reviewedBy: adminId,
          reviewedAt: new Date(),
          reviewRemarks: "",
          "domain.lockStatus": "locked_after_submit",
        },
      },
      {
        new: true,
        runValidators: true,
      },
    );

    if (!updatedWebsite) {
      return res.status(409).json({
        success: false,
        message: "Website review was already processed. Please refresh.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Website request approved successfully.",
      data: {
        websiteId: updatedWebsite._id,
        reviewStatus: updatedWebsite.reviewStatus,
        reviewedAt: updatedWebsite.reviewedAt,
        reviewedBy: updatedWebsite.reviewedBy,
        deploymentStatus: updatedWebsite.deploymentStatus,
        websiteStatus: updatedWebsite.status,
        canEdit: false,
        requiresDeployment: true,
      },
    });
  } catch (error) {
    console.error("approveWebsiteRequest error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to approve website request.",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};

// --------------------------------------------------
// GET WEBSITE REQUEST PREVIEW FOR ADMIN
// --------------------------------------------------

export const rejectWebsiteRequest = async (req, res) => {
  try {
    const { websiteId } = req.params;
    const { remarks } = req.body || {};

    // Admin ID: adjust according to your admin auth middleware.
    const adminId = req.admin?._id || req.admin?.id;

    if (!adminId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized admin.",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(websiteId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid website ID.",
      });
    }

    const cleanRemarks = typeof remarks === "string" ? remarks.trim() : "";

    if (!cleanRemarks) {
      return res.status(400).json({
        success: false,
        message: "Rejection remarks are required.",
      });
    }

    if (cleanRemarks.length > 2000) {
      return res.status(400).json({
        success: false,
        message: "Rejection remarks cannot exceed 2000 characters.",
      });
    }

    const updatedWebsite = await EscortWebsiteModel.findOneAndUpdate(
      {
        _id: websiteId,
        reviewStatus: "pending",
        status: { $ne: "suspended" },
      },
      {
        $set: {
          reviewStatus: "rejected",
          reviewedBy: adminId,
          reviewedAt: new Date(),
          reviewRemarks: cleanRemarks,
          "domain.lockStatus": "unlocked",
        },
      },
      {
        new: true,
        runValidators: true,
      },
    );

    if (!updatedWebsite) {
      const existingWebsite = await EscortWebsiteModel.findById(
        websiteId,
      ).select("reviewStatus status");

      if (!existingWebsite) {
        return res.status(404).json({
          success: false,
          message: "Website request not found.",
        });
      }

      if (existingWebsite.status === "suspended") {
        return res.status(403).json({
          success: false,
          message: "Suspended websites cannot be rejected.",
        });
      }

      return res.status(409).json({
        success: false,
        message: "Only pending website requests can be rejected.",
        reviewStatus: existingWebsite.reviewStatus,
      });
    }

    return res.status(200).json({
      success: true,
      message: "Website request rejected successfully.",
      data: {
        websiteId: updatedWebsite._id,
        reviewStatus: updatedWebsite.reviewStatus,
        reviewedAt: updatedWebsite.reviewedAt,
        reviewedBy: updatedWebsite.reviewedBy,
        reviewRemarks: updatedWebsite.reviewRemarks,
        canEdit: true,
      },
    });
  } catch (error) {
    console.error("rejectWebsiteRequest error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to reject website request.",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};
