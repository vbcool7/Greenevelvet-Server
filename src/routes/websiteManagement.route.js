import { Router } from "express";
import { protect } from "../middleware/auth.js";
import {
  getAllWebsiteRequests,
  getWebsiteRequestPreview,
} from "../controllers/websiteManagement.controller.js";

const websiteManagementRouter = Router();

websiteManagementRouter.get(
  "/get-all-website-requests",
  protect(["Admin"]),
  getAllWebsiteRequests,
);

websiteManagementRouter.get(
  "/website-requests/:websiteId/preview",
  getWebsiteRequestPreview,
);

export default websiteManagementRouter;
