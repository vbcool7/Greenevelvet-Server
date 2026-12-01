import WebsiteTemplate from "../models/WebsiteTemplate.js";

// Public / Preview Endpoint: TemplatePreviewPage ke liye single template + sampleData
export const getTemplatePreview = async (req, res) => {
  try {
    const { templateCode } = req.params;

    const template = await WebsiteTemplate.findOne({ templateCode }).lean();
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
    const templates = await WebsiteTemplate.find({ isActive: true })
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
    const templates = await WebsiteTemplate.find({})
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

// Admin Endpoint: isActive, tier, name, ya thumbnailUrl update karne ke liye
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
