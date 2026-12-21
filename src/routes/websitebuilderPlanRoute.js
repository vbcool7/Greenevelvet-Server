import { Router } from "express";
import { protect } from "../middleware/auth.js";

import {
  updateWebsiteBuilderPlan,
  getAllWebsiteBuilderPlans,
  getAllActiveWebsiteBuilderPlans,
  getSingleWebsiteBuilderPlan,
} from "../controllers/websiteBuilderPlan.controller.js";

const websiteBuilderPlanRouter = Router();

// Admin - Get all 3 plans
websiteBuilderPlanRouter.get(
  "/all-plans",
  protect(["Admin"]),
  getAllWebsiteBuilderPlans,
);

// Admin - Update plan
websiteBuilderPlanRouter.patch(
  "/update-plan/:id",
  protect(["Admin"]),
  updateWebsiteBuilderPlan,
);

// Public - Get active plans
websiteBuilderPlanRouter.get(
  "/all-active-plans",
  protect(["Escort"]),
  getAllActiveWebsiteBuilderPlans,
);

// Get single plan
websiteBuilderPlanRouter.get(
  "/single-plan/:id",
  protect(["Escort"]),
  getSingleWebsiteBuilderPlan,
);

export default websiteBuilderPlanRouter;
