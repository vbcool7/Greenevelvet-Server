import { Router } from "express";
import { protect } from "../middleware/auth.js";
import upload from "../middleware/multer.js";
import {
  getEscortDetails,
  getMyWebsite,
  getPublicWebsite,
  saveStep3Content,
  submitWebsiteForReview,
} from "../controllers/escortWebsite.controller.js";

const erscortWebsiteRouter = Router();

erscortWebsiteRouter.get(
  "/get-escort-details",
  protect(["Escort"]),
  getEscortDetails,
);
erscortWebsiteRouter.get("/my-website", protect(["Escort"]), getMyWebsite);

erscortWebsiteRouter.post(
  "/step3-save-content",
  protect(["Escort"]),
  upload.fields([
    { name: "heroImage", maxCount: 1 },
    { name: "secondaryImage", maxCount: 1 },
    { name: "profileImage", maxCount: 1 },
    { name: "logoImage", maxCount: 1 },
    { name: "galleryPhotos", maxCount: 15 },
    { name: "galleryVideos", maxCount: 6 },
    { name: "ogImage", maxCount: 1 },
    { name: "serviceImages", maxCount: 15 },
    { name: "destinationImages", maxCount: 15 },
  ]),
  saveStep3Content,
);

erscortWebsiteRouter.post(
  "/submit-for-review",
  protect(["Escort"]),
  submitWebsiteForReview,
);

// Public website - no authentication required
erscortWebsiteRouter.get("/public/:subdomain", getPublicWebsite);

export default erscortWebsiteRouter;
