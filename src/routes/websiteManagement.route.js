import { Router } from "express";
import { protect } from "../middleware/auth.js";
import { getAllWebsiteRequests } from "../controllers/websiteManagement.controller.js";

const websiteManagementRouter = Router();

websiteManagementRouter.get(
  "/get-all-website-requests",
  protect(["Admin"]),
  getAllWebsiteRequests,
);

export default websiteManagementRouter;
