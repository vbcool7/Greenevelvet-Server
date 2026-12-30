import { Router } from "express";
import { protect } from "../middleware/auth.js";
import {
  approveWebsiteRequest,
  getAllWebsiteRequests,
  getWebsiteRequestPreview,
  rejectWebsiteRequest,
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

websiteManagementRouter.patch(
  "/website-requests/:websiteId/approve",
  approveWebsiteRequest,
);

websiteManagementRouter.patch(
  "/website-requests/:websiteId/reject",
  rejectWebsiteRequest,
);

export default websiteManagementRouter;
