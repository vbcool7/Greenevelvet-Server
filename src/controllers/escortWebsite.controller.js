import mongoose from "mongoose";
import cloudinary from "../config/cloudinary.js";
import EscortWebsiteModel from "../models/escortWebsiteModel.js";
import WebsiteTemplateModel from "../models/WebsiteTemplate.js";
import EscortModel from "../models/escortModel.js";
import { decrypt, encrypt } from "../utils/crypto.js";
import { uploadFromCloudinary } from "../utils/uploadFromCloudinary.js";
import uploadImageCloudinary from "../utils/uploadImageCloudinary.js";
import uploadVideoCloudinary from "../utils/uploadVideoCloudinary.js";

// Parse JSON values sent through multipart/form-data
const parseJSON = (value, fallback = {}) => {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }

  if (typeof value === "object") return value;

  try {
    return JSON.parse(value);
  } catch {
    throw new Error("Invalid JSON data in request");
  }
};

// Check plain object
const isValidObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

// Deep merge objects; arrays are replaced.
const deepMerge = (target, source) => {
  if (!isValidObject(source)) return source;

  const result = isValidObject(target) ? { ...target } : {};

  for (const key of Object.keys(source)) {
    const sourceValue = source[key];

    if (isValidObject(sourceValue)) {
      result[key] = deepMerge(result[key], sourceValue);
    } else {
      result[key] = sourceValue;
    }
  }

  return result;
};

// Deep comparison
const stableStringify = (value) => {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }

  if (isValidObject(value)) {
    const keys = Object.keys(value).sort();

    return `{${keys
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(",")}}`;
  }

  return JSON.stringify(value);
};

const isDifferent = (oldValue, newValue) =>
  stableStringify(oldValue ?? {}) !== stableStringify(newValue ?? {});

// Cleanup newly uploaded files if database save fails
const cleanupUploads = async (uploadedFiles) => {
  await Promise.allSettled(
    uploadedFiles.map((file) =>
      cloudinary.uploader.destroy(file.public_id, {
        resource_type: file.resource_type || "image",
      }),
    ),
  );
};

// fetch escort details
export async function getEscortDetails(req, res) {
  try {
    const userId = req.user?._id || req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: true,
        message: "Unauthorized user",
      });
    }

    // Fetch only the fields required for website content.
    const escort = await EscortModel.findOne({
      _id: userId,
      role: "Escort",
    })
      .select(
        [
          "name",
          "email",
          "mobile",
          "country",
          "city",
          "about",
          "highlights",
          "avatar",
          "gallery",
          "gender",
          "age",
          "sexuality",
          "height",
          "bustSize",
          "hairColor",
          "hairStyle",
          "ethnicity",
          "eyeColor",
          "dressSize",
          "speakingLanguage",
          "preferData",
        ].join(" "),
      )
      .lean();

    if (!escort) {
      return res.status(404).json({
        success: false,
        error: true,
        message: "Escort not found",
      });
    }

    // Decrypt mobile number.
    let mobile = "";

    try {
      if (escort.mobile) {
        const encryptedMobile = escort.mobile.startsWith("enc:")
          ? escort.mobile.replace("enc:", "")
          : escort.mobile;

        mobile = decrypt(encryptedMobile) || "";
      }
    } catch (error) {
      mobile = "";
    }

    // Only approved gallery media will be used.
    const approvedPhotos = (escort.gallery?.photos || [])
      .filter((photo) => photo.status === "Approved" && photo.url)
      .map((photo) => ({
        url: photo.url,
        public_id: photo.public_id || "",
      }));

    const approvedVideos = (escort.gallery?.videos || [])
      .filter((video) => video.status === "Approved" && video.url)
      .map((video) => ({
        url: video.url,
        public_id: video.public_id || "",
      }));

    const data = {
      displayName: escort.name || "",
      email: escort.email || "",
      phone: mobile,

      city: escort.city || "",
      country: escort.country || "",
      location: [escort.city, escort.country].filter(Boolean).join(", "),

      shortAbout: escort.highlights || "",
      about: escort.about || "",

      // Avatar goes into secondaryImage.
      secondaryImage: escort.avatar?.url || "",

      // Hero image will be uploaded by the escort.
      heroImage: "",

      age: escort.age ?? "",
      Gender: escort.gender || "",
      Sexuality: escort.sexuality || "",
      height: escort.height ?? "",
      Bust: escort.bustSize || "",
      HairColor: escort.hairColor || "",
      HairStyle: escort.hairStyle || "",
      ethnicity: escort.ethnicity || "",
      Eyes: escort.eyeColor || "",
      dressSize: escort.dressSize || "",
      language: escort.speakingLanguage || [],

      prefer: escort.preferData || [],

      gallery: {
        photos: approvedPhotos.map((photo) => ({
          url: photo.url,
          caption: "",
        })),
        videos: approvedVideos.map((video) => ({
          url: video.url,
          thumbnail: "",
          caption: "",
        })),
      },
    };

    return res.status(200).json({
      success: true,
      error: false,
      message: "Escort website details fetched successfully",
      data,
    });
  } catch (error) {
    console.error("Fetch escort website details error:", error);

    return res.status(500).json({
      success: false,
      error: true,
      message: error.message || "Internal server error",
    });
  }
}

// Save Step 3 Content - Create or Update Draft
export const saveStep3Content = async (req, res) => {
  const uploadedFiles = [];

  try {
    // 1. Auth
    const userId = req.user?._id || req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized user",
      });
    }

    // 2. Parse multipart data
    let content;
    let customTheme;
    let seo;

    try {
      content = parseJSON(req.body.content, {});
      customTheme = parseJSON(req.body.customTheme, {});
      seo = parseJSON(req.body.seo, {});
    } catch {
      return res.status(400).json({
        success: false,
        message: "Invalid JSON data",
      });
    }

    const { templateId, websiteId } = req.body;

    if (!mongoose.Types.ObjectId.isValid(templateId)) {
      return res.status(400).json({
        success: false,
        message: "Valid templateId is required",
      });
    }

    if (!isValidObject(content)) {
      return res.status(400).json({
        success: false,
        message: "Invalid website content",
      });
    }

    if (!isValidObject(customTheme)) {
      return res.status(400).json({
        success: false,
        message: "Invalid customTheme",
      });
    }

    if (!isValidObject(seo)) {
      return res.status(400).json({
        success: false,
        message: "Invalid SEO data",
      });
    }

    // 3. Find existing website
    const existingWebsite = await EscortWebsiteModel.findOne({
      userId,
    }).lean();

    if (existingWebsite && !websiteId) {
      return res.status(409).json({
        success: false,
        canCreate: false,
        message:
          "You already have a website. Please update your existing draft.",
        data: {
          websiteId: existingWebsite._id,
          status: existingWebsite.status,
        },
      });
    }

    // Existing website update
    if (existingWebsite && websiteId) {
      if (String(existingWebsite._id) !== String(websiteId)) {
        return res.status(403).json({
          success: false,
          message: "Invalid website ID",
        });
      }

      if (existingWebsite.status !== "draft") {
        return res.status(409).json({
          success: false,
          message: "Only draft websites can be updated here.",
        });
      }
    }

    if (!existingWebsite && websiteId) {
      return res.status(404).json({
        success: false,
        message: "Website not found",
      });
    }

    // 4. Verify selected template
    const template = await WebsiteTemplateModel.findOne({
      _id: templateId,
      isActive: true,
    }).lean();

    if (!template) {
      return res.status(404).json({
        success: false,
        message: "Selected template not found or inactive",
      });
    }

    const existingContent = existingWebsite?.content || {};
    const existingTheme = existingWebsite?.customTheme || {};
    const existingSeo = existingWebsite?.seo || {};

    const isPaid = existingWebsite?.payment?.status === "paid";

    // 5. Check what user is changing
    const templateChanged = existingWebsite
      ? String(existingWebsite.templateId) !== String(template._id)
      : false;

    const incomingFiles = req.files || {};

    const hasNewHeroImage = Boolean(incomingFiles.heroImage?.length);
    const hasNewSecondaryImage = Boolean(incomingFiles.secondaryImage?.length);
    const hasNewPhotos = Boolean(incomingFiles.galleryPhotos?.length);
    const hasNewVideos = Boolean(incomingFiles.galleryVideos?.length);
    const hasNewOgImage = Boolean(incomingFiles.ogImage?.length);

    // Deep merge content for permission comparison
    const mergedContentForCheck = deepMerge(existingContent, content);

    const incomingGallery = content.gallery || {};
    const oldGallery = existingContent.gallery || {};

    mergedContentForCheck.gallery = {
      photos: Array.isArray(incomingGallery.photos)
        ? incomingGallery.photos
        : oldGallery.photos || [],

      videos: Array.isArray(incomingGallery.videos)
        ? incomingGallery.videos
        : oldGallery.videos || [],
    };

    // SEO comparison
    const mergedSeoForCheck = {
      ...existingSeo,
      ...seo,
    };

    const contentChanged =
      !existingWebsite ||
      isDifferent(existingContent, mergedContentForCheck) ||
      isDifferent(existingSeo, mergedSeoForCheck) ||
      hasNewHeroImage ||
      hasNewSecondaryImage ||
      hasNewPhotos ||
      hasNewVideos ||
      hasNewOgImage;

    // Theme changes
    const themeChanged = !existingWebsite
      ? Object.keys(customTheme).length > 0
      : templateChanged
        ? Object.keys(customTheme).length > 0
        : isDifferent(existingTheme, customTheme);

    // 6. Paid user permission checks
    if (isPaid) {
      const features = existingWebsite.plan?.features || {};

      if (templateChanged && !features.canChangeTemplate) {
        return res.status(403).json({
          success: false,
          message: "Your current plan does not allow template changes.",
          restriction: "canChangeTemplate",
        });
      }

      if (themeChanged && !features.canCustomizeTheme) {
        return res.status(403).json({
          success: false,
          message: "Your current plan does not allow theme customization.",
          restriction: "canCustomizeTheme",
        });
      }

      if (contentChanged && !features.canEditContent) {
        return res.status(403).json({
          success: false,
          message: "Your current plan does not allow content editing.",
          restriction: "canEditContent",
        });
      }
    }

    // 7. Validate final displayName
    const finalDisplayName =
      content.displayName !== undefined
        ? content.displayName
        : existingContent.displayName;

    if (typeof finalDisplayName !== "string" || !finalDisplayName.trim()) {
      return res.status(400).json({
        success: false,
        message: "displayName is required",
      });
    }

    // 8. Upload hero image
    if (incomingFiles.heroImage?.[0]) {
      const result = await uploadFromCloudinary(
        incomingFiles.heroImage[0].buffer,
      );

      uploadedFiles.push({
        public_id: result.public_id,
        resource_type: "image",
      });

      content.heroImage = result.url;
    }

    // 9. Upload secondary image
    if (incomingFiles.secondaryImage?.[0]) {
      const result = await uploadFromCloudinary(
        incomingFiles.secondaryImage[0].buffer,
      );

      uploadedFiles.push({
        public_id: result.public_id,
        resource_type: "image",
      });

      content.secondaryImage = result.url;
    }

    // 10. Upload gallery photos
    const photoResults = [];

    for (const file of incomingFiles.galleryPhotos || []) {
      const result = await uploadImageCloudinary(file, "gallery/images");

      uploadedFiles.push({
        public_id: result.public_id,
        resource_type: "image",
      });

      photoResults.push({
        url: result.secure_url,
        caption: "",
      });
    }

    // 11. Upload gallery videos
    const videoResults = [];

    for (const file of incomingFiles.galleryVideos || []) {
      const result = await uploadVideoCloudinary(file, "gallery/videos");

      uploadedFiles.push({
        public_id: result.public_id,
        resource_type: "video",
      });

      videoResults.push({
        url: result.secure_url,
        thumbnail: "",
        caption: "",
      });
    }

    // 12. Upload SEO OG image
    if (incomingFiles.ogImage?.[0]) {
      const result = await uploadFromCloudinary(
        incomingFiles.ogImage[0].buffer,
      );

      uploadedFiles.push({
        public_id: result.public_id,
        resource_type: "image",
      });

      seo.ogImage = result.url;
    }

    // 13. Merge gallery
    const finalGallery = {
      photos: [
        ...(Array.isArray(incomingGallery.photos)
          ? incomingGallery.photos
          : oldGallery.photos || []),
        ...photoResults,
      ],

      videos: [
        ...(Array.isArray(incomingGallery.videos)
          ? incomingGallery.videos
          : oldGallery.videos || []),
        ...videoResults,
      ],
    };

    // 14. Deep merge content
    const mergedContent = deepMerge(existingContent, content);

    mergedContent.displayName = finalDisplayName.trim();
    mergedContent.gallery = finalGallery;

    // 15. Merge SEO
    // Keep existing values when a field is omitted.
    // New OG image replaces the old URL only when uploaded/sent.
    const mergedSeo = {
      metaTitle:
        seo.metaTitle !== undefined
          ? seo.metaTitle
          : existingSeo.metaTitle || "",

      metaDescription:
        seo.metaDescription !== undefined
          ? seo.metaDescription
          : existingSeo.metaDescription || "",

      ogImage:
        seo.ogImage !== undefined ? seo.ogImage : existingSeo.ogImage || "",
    };

    // 16. Save custom theme overrides completely
    const savedCustomTheme = customTheme;

    // 17. Determine next step
    const nextStep = existingWebsite
      ? isPaid
        ? existingWebsite.currentStep || 5
        : 4
      : 4;

    let website;

    // 18. Update existing draft - NO UPSERT
    if (existingWebsite) {
      website = await EscortWebsiteModel.findOneAndUpdate(
        {
          _id: existingWebsite._id,
          userId,
          status: "draft",
        },
        {
          $set: {
            templateId: template._id,
            templateCode: template.templateCode,
            layoutKey: template.layoutKey || "layout_1",
            customTheme: savedCustomTheme,
            content: mergedContent,
            seo: mergedSeo,
            currentStep: nextStep,
          },
        },
        {
          new: true,
          runValidators: true,
        },
      );

      if (!website) {
        throw new Error(
          "Draft could not be updated. Please refresh and try again.",
        );
      }
    } else {
      // 19. First-time website creation
      website = await EscortWebsiteModel.create({
        userId,
        templateId: template._id,
        templateCode: template.templateCode,
        layoutKey: template.layoutKey || "layout_1",
        customTheme: savedCustomTheme,
        content: mergedContent,
        seo: mergedSeo,
        status: "draft",
        currentStep: 4,
      });
    }

    return res.status(200).json({
      success: true,
      message: existingWebsite
        ? "Draft website updated successfully"
        : "Website draft created successfully",

      data: {
        websiteId: website._id,
        currentStep: website.currentStep,
        status: website.status,
        paymentStatus: website.payment?.status,
        website,
      },
    });
  } catch (error) {
    console.error("saveStep3Content error:", error);

    // Cleanup newly uploaded Cloudinary files
    if (uploadedFiles.length > 0) {
      await cleanupUploads(uploadedFiles);
    }

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        canCreate: false,
        message:
          "A website already exists for this account. Please update your existing website.",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Failed to save website content",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};

// Get My Website
export const getMyWebsite = async (req, res) => {
  try {
    const userId = req.user?._id || req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized user",
      });
    }

    const website = await EscortWebsiteModel.findOne({ userId })
      .populate("templateId")
      .lean();

    if (!website) {
      return res.status(200).json({
        success: true,
        hasWebsite: false,
        canCreate: true,
        websiteType: null,
        data: null,
      });
    }

    const websiteStatus = website.status;
    const paymentStatus = website.payment?.status || "pending";

    let resumeStep = website.currentStep || 3;

    let websiteType;
    let nextAction;
    let message;

    // Published Website
    if (websiteStatus === "published") {
      websiteType = "published";
      nextAction = "Manage Website";
      message = "Your website is published.";
    } else {
      // Draft Website
      websiteType = "draft";

      if (paymentStatus === "failed" || paymentStatus === "expired") {
        resumeStep = 4;
        nextAction = "Retry Payment";
        message = "Your previous payment failed or expired. Please retry.";
      } else if (paymentStatus === "pending") {
        resumeStep = 4;
        nextAction = "Continue Payment";
        message = "Your payment is pending.";
      } else if (paymentStatus === "paid") {
        nextAction =
          resumeStep === 5 ? "Continue to Preview" : "Continue Website Setup";

        message = "Payment successful. Complete your website setup.";
      } else {
        nextAction = "Continue Website Setup";
        message = "Your website is saved as a draft.";
      }
    }

    return res.status(200).json({
      success: true,
      hasWebsite: true,
      canCreate: false,
      websiteType,

      data: {
        website,
        websiteId: website._id,
        status: websiteStatus,
        paymentStatus,
        currentStep: website.currentStep,
        resumeStep,
        nextAction,
        message,
      },
    });
  } catch (error) {
    console.error("getMyWebsite error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch your website",
      error: error.message,
    });
  }
};
