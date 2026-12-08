import { Router } from "express";

import {
  getTemplatePreview,
  getActiveTemplates,
  getAllTemplatesAdmin,
  updateTemplateAdmin,
} from "../controllers/websiteTemplateController.js";
import { protect } from "../middleware/auth.js";

const websiteTemplateRouter = Router();

// Preview & Model Builder Routes
websiteTemplateRouter.get(
  "/templates/preview/:templateCode",
  getTemplatePreview,
);
websiteTemplateRouter.get("/fetch-all-active-templates", protect(["Escort"]), getActiveTemplates);

// Admin Management Routes
websiteTemplateRouter.get(
  "/fetch-all-templates",
  protect(["Admin"]),
  getAllTemplatesAdmin,
);
websiteTemplateRouter.patch(
  "/update-templates/:id",
  protect(["Admin"]),
  updateTemplateAdmin,
);

export default websiteTemplateRouter;