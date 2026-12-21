import { Router } from "express";
import { protect } from "../middleware/auth.js";
import { updateWebsiteBuilderPlan } from "../controllers/websiteBuilderPlan.controller.js";

const websiteBuilderPlanRouter = Router();

websiteBuilderPlanRouter.patch(
  "/",
  protect(["Admin"]),
  updateWebsiteBuilderPlan,
);

export default websiteBuilderPlanRouter;
