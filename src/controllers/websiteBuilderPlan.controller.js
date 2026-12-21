import mongoose from "mongoose";
import WebsiteBuilderPlanModel from "../models/websiteBuilderPlan.model.js";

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
