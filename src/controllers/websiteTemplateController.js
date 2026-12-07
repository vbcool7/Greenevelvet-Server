import WebsiteTemplate from "../models/WebsiteTemplate.js";

const ALLOWED_THEME_KEYS = [
  "mode",
  "bgPrimary",
  "bgSurface",
  "bgDark",
  "textPrimary",
  "textMuted",
  "accentPrimary",
  "accentSecondary",
  "accentText",
  "borderColor",
  "fontHeading",
  "fontBody",
  "borderRadius",
];

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const applySearchFilter = (query, searchParam) => {
  if (typeof searchParam !== "string" || !searchParam.trim()) {
    return;
  }

  const rawTerm = searchParam.trim();
  const safeTerm = escapeRegex(rawTerm);
  const orConditions = [
    { name: { $regex: safeTerm, $options: "i" } },
    { templateCode: { $regex: safeTerm, $options: "i" } },
  ];

  const numericMatch = rawTerm.replace(/^#?v?/i, "");
  if (/^\d+$/.test(numericMatch)) {
    orConditions.push({ variantNumber: Number(numericMatch) });
  }

  query.$or = orConditions;
};

// Public / Preview Endpoint: TemplatePreviewPage ke liye single template + sampleData
export const getTemplatePreview = async (req, res) => {
  try {
    const normalizedCode = (req.params.templateCode || "").trim().toLowerCase();

    const template = await WebsiteTemplate.findOne({
      templateCode: normalizedCode,
    }).lean();

    if (!template) {
      return res.status(404).json({
        success: false,
        message: "Template not found",
      });
    }

    return res.status(200).json({
      success: true,
      template,
    });
  } catch (error) {
    console.error("getTemplatePreview error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load template preview",
    });
  }
};

// Model Builder Endpoint: Sirf active templates (without heavy sampleData)
export const getActiveTemplates = async (req, res) => {
  try {
    const query = { isActive: true };

    if (req.query.layoutKey && req.query.layoutKey !== "all") {
      query.layoutKey = String(req.query.layoutKey).trim().toLowerCase();
    }

    if (["free", "vip"].includes(req.query.tier)) {
      query.tier = req.query.tier;
    }

    applySearchFilter(query, req.query.search);

    const templates = await WebsiteTemplate.find(query)
      .select("-sampleData")
      .sort({ layoutKey: 1, variantNumber: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      templates,
    });
  } catch (error) {
    console.error("getActiveTemplates error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch active templates",
    });
  }
};

// Admin Endpoint: Saare templates list karne ke liye
export const getAllTemplatesAdmin = async (req, res) => {
  try {
    const query = {};

    if (req.query.layoutKey && req.query.layoutKey !== "all") {
      query.layoutKey = String(req.query.layoutKey).trim().toLowerCase();
    }

    if (["free", "vip"].includes(req.query.tier)) {
      query.tier = req.query.tier;
    }

    if (req.query.status === "active" || req.query.isActive === "true") {
      query.isActive = true;
    } else if (
      req.query.status === "inactive" ||
      req.query.isActive === "false"
    ) {
      query.isActive = false;
    }

    applySearchFilter(query, req.query.search);

    const templates = await WebsiteTemplate.find(query)
      .select("-sampleData")
      .sort({ layoutKey: 1, variantNumber: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      templates,
    });
  } catch (error) {
    console.error("getAllTemplatesAdmin error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch templates",
    });
  }
};

// Admin Endpoint: isActive, tier, name, thumbnailUrl, ya themeConfig update karne ke liye
export const updateTemplateAdmin = async (req, res) => {
  try {
    const { id } = req.params;
    const updates = {};

    if (typeof req.body.isActive === "boolean") {
      updates.isActive = req.body.isActive;
    }

    if (["free", "vip"].includes(req.body.tier)) {
      updates.tier = req.body.tier;
    }

    if (typeof req.body.name === "string" && req.body.name.trim()) {
      updates.name = req.body.name.trim();
    }

    if (typeof req.body.thumbnailUrl === "string") {
      updates.thumbnailUrl = req.body.thumbnailUrl.trim();
    }

    if (req.body.themeConfig && typeof req.body.themeConfig === "object") {
      for (const key of ALLOWED_THEME_KEYS) {
        if (
          typeof req.body.themeConfig[key] === "string" &&
          req.body.themeConfig[key].trim()
        ) {
          updates[`themeConfig.${key}`] = req.body.themeConfig[key].trim();
        }
      }
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        success: false,
        message: "No valid fields provided for update",
      });
    }

    const updated = await WebsiteTemplate.findByIdAndUpdate(
      id,
      { $set: updates },
      { new: true, runValidators: true },
    ).select("-sampleData");

    if (!updated) {
      return res.status(404).json({
        success: false,
        message: "Template not found",
      });
    }

    return res.status(200).json({
      success: true,
      template: updated,
    });
  } catch (error) {
    console.error("updateTemplateAdmin error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update template",
    });
  }
};
