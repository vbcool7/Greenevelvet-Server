import { Router } from "express";
import { protect } from "../middleware/auth.js";
import upload from "../middleware/multer.js";
import { getMyWebsite, saveStep3Content } from "../controllers/escortWebsite.controller.js";

const erscortWebsiteRouter = Router();

erscortWebsiteRouter.post(
  "/step3-save-content",
  protect(["Escort"]),
  upload.fields([
    { name: "heroImage", maxCount: 1 },
    { name: "secondaryImage", maxCount: 1 },
    { name: "galleryPhotos", maxCount: 20 },
    { name: "galleryVideos", maxCount: 10 },
    { name: "ogImage", maxCount: 1 },
  ]),
  saveStep3Content,
);

erscortWebsiteRouter.get("/my-website", protect(["Escort"]), getMyWebsite);

export default erscortWebsiteRouter;
