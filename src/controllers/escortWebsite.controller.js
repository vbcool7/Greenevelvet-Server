import mongoose from "mongoose";
import cloudinary from "../config/cloudinary.js";
import EscortWebsiteModel from "../models/escortWebsiteModel.js";
import WebsiteTemplateModel from "../models/WebsiteTemplate.js";
import WebsiteBuilderTransactionModel from "../models/WebsiteBuilderTransactionModel.js";
import EscortModel from "../models/escortModel.js";
import { decrypt, encrypt } from "../utils/crypto.js";
import { uploadFromCloudinary } from "../utils/uploadFromCloudinary.js";
import uploadImageCloudinary from "../utils/uploadImageCloudinary.js";
import uploadVideoCloudinary from "../utils/uploadVideoCloudinary.js";

// --------------------------------------------------
// HELPERS
// --------------------------------------------------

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

// Normalize old string image URLs and new image objects.
// This also supports existing records created before the schema change.
const normalizeImage = (image) => {
  if (typeof image === "string") {
    return {
      url: image,
      public_id: "",
    };
  }

  if (isValidObject(image)) {
    return {
      url: image.url || "",
      public_id: image.public_id || "",
    };
  }

  return {
    url: "",
    public_id: "",
  };
};

const getCloudinaryUrl = (result) => result?.secure_url || result?.url || "";

const validateCloudinaryResult = (result) => {
  if (!result?.public_id || !getCloudinaryUrl(result)) {
    throw new Error(
      "Cloudinary upload did not return a valid URL and public_id",
    );
  }
};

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

// Validate file-to-item ID mapping
const validateImageMap = (files = [], imageMap = [], fieldName = "") => {
  if (!Array.isArray(files) || !Array.isArray(imageMap)) {
    throw new Error(`Invalid ${fieldName} image mapping`);
  }

  if (files.length !== imageMap.length) {
    throw new Error(`Image mapping does not match uploaded ${fieldName} files`);
  }

  const uniqueIds = new Set(imageMap.map((id) => String(id)));

  if (uniqueIds.size !== imageMap.length) {
    throw new Error(`Duplicate item IDs found in ${fieldName} image mapping`);
  }
};

// --------------------------------------------------
// SAVE STEP 3 CONTENT - CREATE OR UPDATE DRAFT
// --------------------------------------------------

export const saveStep3Content = async (req, res) => {
  const uploadedFiles = [];
  let databaseSaved = false;

  try {
    // 1. AUTH
    const userId = req.user?._id || req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized user",
      });
    }

    // 2. PARSE MULTIPART DATA
    let content;
    let customTheme;
    let seo;
    let serviceImageMap;
    let destinationImageMap;

    try {
      content = parseJSON(req.body.content, {});
      customTheme = parseJSON(req.body.customTheme, {});
      seo = parseJSON(req.body.seo, {});

      serviceImageMap = parseJSON(req.body.serviceImageMap, []);
      destinationImageMap = parseJSON(req.body.destinationImageMap, []);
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

    if (
      !Array.isArray(serviceImageMap) ||
      !Array.isArray(destinationImageMap)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid service or destination image mapping",
      });
    }

    // 3. FIND EXISTING WEBSITE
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

      // A website currently waiting for admin review cannot be edited.
      if (existingWebsite.reviewStatus === "pending") {
        return res.status(409).json({
          success: false,
          message: "Your website is under review. Editing is currently locked.",
          reviewStatus: existingWebsite.reviewStatus,
        });
      }

      // An approved website that has not gone live yet must not be edited
      // while its first deployment is pending/in progress.
      // Once published, edits are allowed without submitting for admin review again.
      if (
        existingWebsite.reviewStatus === "approved" &&
        existingWebsite.status !== "published"
      ) {
        return res.status(409).json({
          success: false,
          message:
            "Your website is approved and waiting for deployment. Editing is temporarily locked.",
          reviewStatus: existingWebsite.reviewStatus,
          deploymentStatus: existingWebsite.deploymentStatus,
        });
      }

      const allowedStatuses = ["draft", "published"];

      if (!allowedStatuses.includes(existingWebsite.status)) {
        return res.status(409).json({
          success: false,
          message: "This website cannot be edited in its current status.",
        });
      }
    }

    if (!existingWebsite && websiteId) {
      return res.status(404).json({
        success: false,
        message: "Website not found",
      });
    }

    // 4. VERIFY SELECTED TEMPLATE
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

    const oldServices = Array.isArray(existingContent.services)
      ? existingContent.services
      : [];

    const oldDestinations = Array.isArray(existingContent.destinations)
      ? existingContent.destinations
      : [];

    const isPaid = existingWebsite?.payment?.status === "paid";

    // 5. CHECK INCOMING FILES
    const incomingFiles = req.files || {};

    const serviceFiles = incomingFiles.serviceImages || [];
    const destinationFiles = incomingFiles.destinationImages || [];

    try {
      validateImageMap(serviceFiles, serviceImageMap, "service");

      validateImageMap(destinationFiles, destinationImageMap, "destination");
    } catch (error) {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    const hasNewHeroImage = Boolean(incomingFiles.heroImage?.length);
    const hasNewSecondaryImage = Boolean(incomingFiles.secondaryImage?.length);
    const hasNewPhotos = Boolean(incomingFiles.galleryPhotos?.length);
    const hasNewVideos = Boolean(incomingFiles.galleryVideos?.length);
    const hasNewOgImage = Boolean(incomingFiles.ogImage?.length);
    const hasNewServiceImages = Boolean(serviceFiles.length);
    const hasNewDestinationImages = Boolean(destinationFiles.length);
    const hasNewProfileImage = Boolean(incomingFiles.profileImage?.length);
    const hasNewLogoImage = Boolean(incomingFiles.logoImage?.length);

    // 6. PREPARE CONTENT ARRAYS
    // If arrays are not sent, preserve existing items.
    const incomingServices = Array.isArray(content.services)
      ? content.services
      : oldServices;

    const incomingDestinations = Array.isArray(content.destinations)
      ? content.destinations
      : oldDestinations;

    if (
      !incomingServices.every(
        (item) => isValidObject(item) && item.id !== undefined,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Every service must have a valid item ID",
      });
    }

    if (
      !incomingDestinations.every(
        (item) => isValidObject(item) && item.id !== undefined,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Every destination must have a valid item ID",
      });
    }

    // Preserve old images if image property is omitted.
    // Explicit null/empty image clears the previous image.
    const preparedServices = incomingServices.map((item) => {
      const oldItem = oldServices.find(
        (old) => String(old.id) === String(item.id),
      );

      const image = item.image === undefined ? oldItem?.image : item.image;

      return {
        ...item,
        image: normalizeImage(image),
      };
    });

    const preparedDestinations = incomingDestinations.map((item) => {
      const oldItem = oldDestinations.find(
        (old) => String(old.id) === String(item.id),
      );

      const image = item.image === undefined ? oldItem?.image : item.image;

      return {
        ...item,
        image: normalizeImage(image),
      };
    });

    // 7. DEEP MERGE FOR PERMISSION COMPARISON
    const mergedContentForCheck = deepMerge(existingContent, content);

    mergedContentForCheck.services = preparedServices;
    mergedContentForCheck.destinations = preparedDestinations;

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
      hasNewOgImage ||
      hasNewServiceImages ||
      hasNewDestinationImages ||
      hasNewProfileImage ||
      hasNewLogoImage;

    // 8. THEME CHANGES
    const templateChanged = existingWebsite
      ? String(existingWebsite.templateId) !== String(template._id)
      : false;

    const themeChanged = !existingWebsite
      ? Object.keys(customTheme).length > 0
      : templateChanged
        ? Object.keys(customTheme).length > 0
        : isDifferent(existingTheme, customTheme);

    // 9. PAID USER PERMISSION CHECKS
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

    // 10. VALIDATE DISPLAY NAME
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

    // 11. UPLOAD HERO IMAGE
    if (incomingFiles.heroImage?.[0]) {
      const result = await uploadFromCloudinary(
        incomingFiles.heroImage[0].buffer,
      );

      validateCloudinaryResult(result);

      uploadedFiles.push({
        public_id: result.public_id,
        resource_type: "image",
      });

      content.heroImage = {
        url: getCloudinaryUrl(result),
        public_id: result.public_id,
      };
    }

    // 12. UPLOAD SECONDARY IMAGE
    if (incomingFiles.secondaryImage?.[0]) {
      const result = await uploadFromCloudinary(
        incomingFiles.secondaryImage[0].buffer,
      );

      validateCloudinaryResult(result);

      uploadedFiles.push({
        public_id: result.public_id,
        resource_type: "image",
      });

      content.secondaryImage = {
        url: getCloudinaryUrl(result),
        public_id: result.public_id,
      };
    }

    // Upload profile image
    if (incomingFiles.profileImage?.[0]) {
      const result = await uploadFromCloudinary(
        incomingFiles.profileImage[0].buffer,
      );

      validateCloudinaryResult(result);

      uploadedFiles.push({
        public_id: result.public_id,
        resource_type: "image",
      });

      content.profileImage = {
        url: getCloudinaryUrl(result),
        public_id: result.public_id,
      };
    }

    // Upload logo image
    if (incomingFiles.logoImage?.[0]) {
      const result = await uploadFromCloudinary(
        incomingFiles.logoImage[0].buffer,
      );

      validateCloudinaryResult(result);

      uploadedFiles.push({
        public_id: result.public_id,
        resource_type: "image",
      });

      content.logoImage = {
        url: getCloudinaryUrl(result),
        public_id: result.public_id,
      };
    }

    // 13. UPLOAD GALLERY PHOTOS
    const photoResults = [];

    for (const file of incomingFiles.galleryPhotos || []) {
      const result = await uploadImageCloudinary(file, "gallery/images");

      validateCloudinaryResult(result);

      uploadedFiles.push({
        public_id: result.public_id,
        resource_type: "image",
      });

      photoResults.push({
        url: getCloudinaryUrl(result),
        public_id: result.public_id,
        caption: "",
      });
    }

    // 14. UPLOAD GALLERY VIDEOS
    const videoResults = [];

    for (const file of incomingFiles.galleryVideos || []) {
      const result = await uploadVideoCloudinary(file, "gallery/videos");

      validateCloudinaryResult(result);

      uploadedFiles.push({
        public_id: result.public_id,
        resource_type: "video",
      });

      videoResults.push({
        url: getCloudinaryUrl(result),
        public_id: result.public_id,
        thumbnail: "",
        caption: "",
      });
    }

    // 15. UPLOAD SEO OG IMAGE
    if (incomingFiles.ogImage?.[0]) {
      const result = await uploadFromCloudinary(
        incomingFiles.ogImage[0].buffer,
      );

      validateCloudinaryResult(result);

      uploadedFiles.push({
        public_id: result.public_id,
        resource_type: "image",
      });

      seo.ogImage = {
        url: getCloudinaryUrl(result),
        public_id: result.public_id,
      };
    }

    // 16. UPLOAD SERVICE IMAGES
    for (let i = 0; i < serviceFiles.length; i++) {
      const file = serviceFiles[i];
      const itemId = String(serviceImageMap[i]);

      const service = preparedServices.find(
        (item) => String(item.id) === itemId,
      );

      if (!service) {
        throw new Error(
          `Service not found for uploaded image. Item ID: ${itemId}`,
        );
      }

      const result = await uploadImageCloudinary(file, "website/services");

      validateCloudinaryResult(result);

      uploadedFiles.push({
        public_id: result.public_id,
        resource_type: "image",
      });

      // New image replaces the old image.
      service.image = {
        url: getCloudinaryUrl(result),
        public_id: result.public_id,
      };
    }

    // 17. UPLOAD DESTINATION IMAGES
    for (let i = 0; i < destinationFiles.length; i++) {
      const file = destinationFiles[i];
      const itemId = String(destinationImageMap[i]);

      const destination = preparedDestinations.find(
        (item) => String(item.id) === itemId,
      );

      if (!destination) {
        throw new Error(
          `Destination not found for uploaded image. Item ID: ${itemId}`,
        );
      }

      const result = await uploadImageCloudinary(file, "website/destinations");

      validateCloudinaryResult(result);

      uploadedFiles.push({
        public_id: result.public_id,
        resource_type: "image",
      });

      destination.image = {
        url: getCloudinaryUrl(result),
        public_id: result.public_id,
      };
    }

    // 18. MERGE GALLERY
    // Existing gallery behavior is preserved:
    // incoming items + newly uploaded files.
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

    // 19. MERGE CONTENT
    const mergedContent = deepMerge(existingContent, content);

    mergedContent.displayName = finalDisplayName.trim();
    mergedContent.gallery = finalGallery;

    // Save service and destination arrays with their image objects.
    mergedContent.services = preparedServices;
    mergedContent.destinations = preparedDestinations;

    // Normalize hero/secondary images to match schema.
    mergedContent.heroImage = normalizeImage(mergedContent.heroImage);
    mergedContent.secondaryImage = normalizeImage(mergedContent.secondaryImage);
    mergedContent.profileImage = normalizeImage(mergedContent.profileImage);
    mergedContent.logoImage = normalizeImage(mergedContent.logoImage);

    // 20. MERGE SEO
    const incomingOgImage =
      seo.ogImage !== undefined ? seo.ogImage : existingSeo.ogImage;

    const mergedSeo = {
      metaTitle:
        seo.metaTitle !== undefined
          ? seo.metaTitle
          : existingSeo.metaTitle || "",

      metaDescription:
        seo.metaDescription !== undefined
          ? seo.metaDescription
          : existingSeo.metaDescription || "",

      ogImage: normalizeImage(incomingOgImage),
    };

    // 21. SAVE CUSTOM THEME OVERRIDES
    const savedCustomTheme = customTheme;

    // 22. DETERMINE NEXT STEP
    const nextStep = existingWebsite
      ? existingWebsite.status === "published"
        ? existingWebsite.currentStep || 5
        : isPaid
          ? existingWebsite.currentStep || 5
          : 4
      : 4;

    // 23. IDENTIFY OLD CLOUDINARY IMAGES TO DELETE
    // Only collect here. Actual deletion happens after DB save.
    const oldImagesToDelete = [];

    const addOldImageForDeletion = (
      oldImage,
      newImage,
      resourceType = "image",
    ) => {
      const oldPublicId = normalizeImage(oldImage).public_id;
      const newPublicId = normalizeImage(newImage).public_id;

      if (oldPublicId && oldPublicId !== newPublicId) {
        oldImagesToDelete.push({
          public_id: oldPublicId,
          resource_type: resourceType,
        });
      }
    };

    const collectOldImagesToDelete = (
      oldItems,
      newItems,
      resourceType = "image",
    ) => {
      for (const oldItem of oldItems) {
        const oldImage = normalizeImage(oldItem.image);

        if (!oldImage.public_id) continue;

        const newItem = newItems.find(
          (item) => String(item.id) === String(oldItem.id),
        );

        // Item removed
        if (!newItem) {
          oldImagesToDelete.push({
            public_id: oldImage.public_id,
            resource_type: resourceType,
          });
          continue;
        }

        // Image removed or replaced
        addOldImageForDeletion(oldItem.image, newItem.image, resourceType);
      }
    };

    // Service and destination images
    collectOldImagesToDelete(oldServices, mergedContent.services);

    collectOldImagesToDelete(oldDestinations, mergedContent.destinations);

    // Hero image
    addOldImageForDeletion(existingContent.heroImage, mergedContent.heroImage);

    // Secondary image
    addOldImageForDeletion(
      existingContent.secondaryImage,
      mergedContent.secondaryImage,
    );

    // Profile image
    addOldImageForDeletion(
      existingContent.profileImage,
      mergedContent.profileImage,
    );

    // Logo image
    addOldImageForDeletion(existingContent.logoImage, mergedContent.logoImage);

    // SEO OG image
    addOldImageForDeletion(existingSeo.ogImage, mergedSeo.ogImage);

    // Gallery photos
    const oldGalleryPhotos = Array.isArray(oldGallery.photos)
      ? oldGallery.photos
      : [];

    const newGalleryPhotos = Array.isArray(finalGallery.photos)
      ? finalGallery.photos
      : [];

    collectOldImagesToDelete(
      oldGalleryPhotos.map((item, index) => ({
        id: item.public_id || item.url || index,
        image: item,
      })),
      newGalleryPhotos.map((item, index) => ({
        id: item.public_id || item.url || index,
        image: item,
      })),
    );

    // Gallery videos
    const oldGalleryVideos = Array.isArray(oldGallery.videos)
      ? oldGallery.videos
      : [];

    const newGalleryVideos = Array.isArray(finalGallery.videos)
      ? finalGallery.videos
      : [];

    collectOldImagesToDelete(
      oldGalleryVideos.map((item, index) => ({
        id: item.public_id || item.url || index,
        image: item,
      })),
      newGalleryVideos.map((item, index) => ({
        id: item.public_id || item.url || index,
        image: item,
      })),
      "video",
    );

    // 24. SAVE DATABASE
    let website;

    if (existingWebsite) {
      website = await EscortWebsiteModel.findOneAndUpdate(
        {
          _id: existingWebsite._id,
          userId,
          status: existingWebsite.status,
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
            // Preserve review and deployment lifecycle fields on edits.
            // Published websites remain published; drafts retain their review state.
          },
        },
        {
          new: true,
          runValidators: true,
        },
      );

      if (!website) {
        throw new Error(
          "Website could not be updated. Please refresh and try again.",
        );
      }
    } else {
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

    // Database save completed successfully.
    // Never clean up newly uploaded files after this point.
    databaseSaved = true;

    // 25. DELETE OLD CLOUDINARY IMAGES
    // This runs only after successful DB save.
    // Cloudinary cleanup failure must not undo the saved website.

    const uniqueOldImages = [
      ...new Map(
        oldImagesToDelete.map((item) => [
          `${item.resource_type}:${item.public_id}`,
          item,
        ]),
      ).values(),
    ];

    if (uniqueOldImages.length > 0) {
      const deletionResults = await Promise.allSettled(
        uniqueOldImages.map((item) =>
          cloudinary.uploader.destroy(item.public_id, {
            resource_type: item.resource_type,
          }),
        ),
      );

      deletionResults.forEach((result, index) => {
        if (result.status === "rejected") {
          console.error(
            "Old Cloudinary image deletion failed:",
            uniqueOldImages[index].public_id,
            result.reason,
          );
        }
      });
    }

    // 26. SUCCESS RESPONSE
    return res.status(200).json({
      success: true,
      message: existingWebsite
        ? existingWebsite.status === "published"
          ? "Published website updated successfully"
          : "Draft website updated successfully"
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

    // Cleanup newly uploaded files ONLY if DB save failed.
    // Existing old images are never deleted here.
    if (!databaseSaved && uploadedFiles.length > 0) {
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

    // 1. Fetch user's website and currently deployed plan transaction
    const website = await EscortWebsiteModel.findOne({ userId })
      .populate("templateId")
      .populate("currentPlanTransactionId")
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

    // 2. Fetch latest successful payment waiting for deployment
    // This transaction is NOT yet the current deployed plan.
    const pendingPlanTransaction = await WebsiteBuilderTransactionModel.findOne(
      {
        userId,
        websiteId: website._id,
        paymentStatus: "finished",
        $or: [
          {
            paymentUsageStatus: "unused",
          },
          {
            paymentUsageStatus: { $exists: false },
            activatedAt: null,
          },
        ],
        purpose: {
          $in: ["initial_purchase", "renewal"],
        },
      },
    )
      .sort({
        paidAt: -1,
        createdAt: -1,
      })
      .lean();

    // 3. Current deployed plan transaction
    const currentPlanTransaction =
      website.currentPlanTransactionId &&
      typeof website.currentPlanTransactionId === "object"
        ? website.currentPlanTransactionId
        : null;

    // 4. Separate current plan and pending purchased plan
    const currentPlan = website.plan || {};

    const pendingPlanSnapshot = pendingPlanTransaction?.planSnapshot || null;

    const hasPendingSuccessfulPayment = Boolean(
      pendingPlanTransaction &&
      pendingPlanTransaction.paymentStatus === "finished",
    );

    const paymentAvailableForDeployment =
      hasPendingSuccessfulPayment &&
      (pendingPlanTransaction.paymentUsageStatus === "unused" ||
        pendingPlanTransaction.paymentUsageStatus === undefined);

    // 5. Resolve payment status from transaction records
    // Transaction paymentStatus is the actual gateway payment source.
    // "finished" is mapped to "paid" for existing frontend compatibility.
    let paymentStatus;

    if (hasPendingSuccessfulPayment) {
      paymentStatus = "paid";
    } else if (currentPlanTransaction?.paymentStatus === "finished") {
      paymentStatus = "paid";
    } else {
      paymentStatus = website.payment?.status || "pending";
    }

    const transactionPaymentStatus =
      pendingPlanTransaction?.paymentStatus ||
      currentPlanTransaction?.paymentStatus ||
      null;

    // 6. Resolve builder progress
    const storedCurrentStep = Math.min(
      Math.max(Number(website.currentStep) || 1, 1),
      5,
    );

    let currentStep = storedCurrentStep;

    let resumeStep = storedCurrentStep;

    // A successful initial purchase completes Step 4.
    // Continue from Step 5 without modifying the database here.
    if (
      hasPendingSuccessfulPayment &&
      pendingPlanTransaction.purpose === "initial_purchase"
    ) {
      currentStep = Math.max(currentStep, 5);
      resumeStep = Math.max(resumeStep, 5);
    }

    // 7. Current deployed plan expiry calculation
    const now = new Date();

    const planEndDate = currentPlan.endDate
      ? new Date(currentPlan.endDate)
      : null;

    const hasActivatedPlan = Boolean(currentPlan.activatedAt);

    const isPlanExpired = Boolean(
      hasActivatedPlan &&
      planEndDate &&
      !Number.isNaN(planEndDate.getTime()) &&
      planEndDate <= now,
    );

    // 8. Website lifecycle information
    const websiteStatus = website.status || "draft";

    const reviewStatus = website.reviewStatus || "not_submitted";

    const deploymentStatus = website.deploymentStatus || "not_started";

    let websiteType;
    let nextAction;
    let message;

    // 9. Resolve website state
    // Existing deployed plan expiry takes priority.
    if (isPlanExpired) {
      websiteType = "expired";

      if (
        paymentAvailableForDeployment &&
        pendingPlanTransaction?.purpose === "renewal"
      ) {
        nextAction = "Renewal Payment Received";

        message =
          "Your renewal payment was successful and is waiting for deployment.";
      } else {
        nextAction = "Renew Plan";

        message =
          "Your website plan has expired. Renew your plan to publish your website again.";
      }
    }

    // Published website
    else if (websiteStatus === "published") {
      websiteType = "published";
      nextAction = "Manage Website";
      message = "Your website is live.";
    }

    // Waiting for admin review
    else if (reviewStatus === "pending") {
      websiteType = "under_review";
      nextAction = "Wait for Review";
      message = "Your website is waiting for admin approval.";
    }

    // Approved, deployment pending/in progress
    else if (
      reviewStatus === "approved" &&
      ["pending", "deploying"].includes(deploymentStatus)
    ) {
      websiteType = "deploying";
      nextAction = "Deployment in Progress";
      message = "Your website is approved and deployment is in progress.";
    }

    // Deployment failed
    else if (deploymentStatus === "failed") {
      websiteType = "deployment_failed";
      nextAction = "Retry Deployment";
      message = "Website deployment failed. Please retry deployment.";
    }

    // Rejected by admin
    else if (reviewStatus === "rejected") {
      websiteType = "rejected";
      nextAction = "Update Website";

      message =
        website.reviewRemarks || "Your website needs changes before approval.";
    }

    // 10. Draft / payment / builder flow
    else {
      websiteType = "draft";

      // Successful initial purchase awaiting deployment
      if (
        hasPendingSuccessfulPayment &&
        pendingPlanTransaction.purpose === "initial_purchase"
      ) {
        nextAction =
          currentStep >= 5 ? "Continue to Preview" : "Continue Website Setup";

        message =
          "Your payment was successful. Continue with Step 5 to complete your website setup.";
      }

      // Successful renewal awaiting deployment
      else if (
        hasPendingSuccessfulPayment &&
        pendingPlanTransaction.purpose === "renewal"
      ) {
        nextAction = "Renewal Payment Received";

        message =
          "Your renewal payment was successful and is awaiting deployment.";
      }

      // Failed or expired website payment
      else if (paymentStatus === "failed" || paymentStatus === "expired") {
        resumeStep = 4;
        currentStep = 4;

        nextAction = "Retry Payment";

        message =
          "Your previous payment failed or expired. Please retry your payment.";
      }

      // Payment pending
      else if (paymentStatus === "pending") {
        resumeStep = 4;
        currentStep = 4;

        nextAction = "Continue Payment";

        message = "Your payment is pending.";
      }

      // Already paid according to deployed transaction
      else if (paymentStatus === "paid") {
        nextAction =
          resumeStep >= 5 ? "Continue to Preview" : "Continue Website Setup";

        message = "Payment successful. Complete your website setup.";
      }

      // Normal draft
      else {
        nextAction = "Continue Website Setup";

        message = "Your website is saved as a draft.";
      }
    }

    // 11. Current plan status
    // This is always based on the currently deployed website plan.
    const planStatus = isPlanExpired
      ? "expired"
      : hasActivatedPlan
        ? "active"
        : "pending_activation";

    // 12. Final API response
    return res.status(200).json({
      success: true,
      hasWebsite: true,
      canCreate: false,
      websiteType,

      data: {
        website,

        websiteId: website._id,

        status: websiteStatus,

        // Frontend-compatible payment status
        paymentStatus,

        // Actual gateway status from transaction
        transactionPaymentStatus,

        // Actual saved builder step
        storedCurrentStep,

        // Effective step for frontend navigation
        currentStep,

        resumeStep,

        nextAction,

        message,

        // Currently deployed plan dates only
        isPlanExpired: Boolean(isPlanExpired),

        planStartDate: currentPlan.startDate || null,

        planEndDate: currentPlan.endDate || null,

        // Current deployed plan
        currentPlan,

        currentPlanTransaction,

        // Successful payment waiting for deployment
        pendingPlanTransaction,

        pendingPlanSnapshot,

        paymentAvailableForDeployment: Boolean(paymentAvailableForDeployment),

        pendingPurchasePurpose: pendingPlanTransaction?.purpose || null,

        planStatus,

        reviewStatus,

        reviewSubmittedAt: website.reviewSubmittedAt,

        reviewRemarks: website.reviewRemarks,

        deploymentStatus,

        deploymentId: website.deploymentId || null,

        deploymentError: website.deploymentError,

        deployedAt: website.deployedAt,
      },
    });
  } catch (error) {
    console.error("getMyWebsite error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch your website",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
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

      // Avatar goes into profileImage.
      profileImage: escort.avatar?.url || "",

      // Hero, logo, and secondary image will be uploaded by the escort.
      heroImage: "",
      secondaryImage: "",
      logoImage: "",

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

// --------------------------------------------------
// SUBMIT WEBSITE FOR ADMIN REVIEW
// --------------------------------------------------

export const submitWebsiteForReview = async (req, res) => {
  try {
    const userId = req.user?._id || req.user?.id;
    const { domain } = req.body;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized user",
      });
    }

    const website = await EscortWebsiteModel.findOne({ userId });

    if (!website) {
      return res.status(404).json({
        success: false,
        message: "Website not found.",
      });
    }

    if (website.status === "suspended") {
      return res.status(403).json({
        success: false,
        message: "Suspended websites cannot be submitted.",
      });
    }

    // 1. Validate website content
    if (!website.content?.displayName?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Website display name is required.",
      });
    }

    // 2. Step 4 must at least be reached.
    // Step 4 is considered complete after verifying successful payment.
    if (Number(website.currentStep) < 4) {
      return res.status(400).json({
        success: false,
        message: "Please complete all website setup steps first.",
        currentStep: website.currentStep,
      });
    }

    // 3. Validate domain
    const submittedSubdomain =
      typeof domain?.subdomain === "string"
        ? domain.subdomain.trim().toLowerCase()
        : website.domain?.subdomain?.trim().toLowerCase() || "";

    if (
      !submittedSubdomain ||
      submittedSubdomain.length < 3 ||
      submittedSubdomain.length > 63 ||
      !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(submittedSubdomain)
    ) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid website subdomain.",
      });
    }

    // Save selected subdomain before submission
    website.domain = {
      ...(website.domain?.toObject?.() || website.domain || {}),
      type: "subdomain",
      subdomain: submittedSubdomain,
      dnsVerified: false,
      sslStatus: "none",
    };

    const now = new Date();

    const planEndDate = website.plan?.endDate
      ? new Date(website.plan.endDate)
      : null;

    const hasActivatedPlan = Boolean(website.plan?.activatedAt);

    const isPlanExpired = Boolean(
      hasActivatedPlan &&
      planEndDate &&
      !Number.isNaN(planEndDate.getTime()) &&
      planEndDate <= now,
    );

    // Common successful unused payment query conditions
    const unusedPaymentCondition = {
      userId,
      websiteId: website._id,
      paymentStatus: "finished",
      $or: [
        { paymentUsageStatus: "unused" },
        {
          paymentUsageStatus: { $exists: false },
          activatedAt: null,
        },
      ],
    };

    // =========================================
    // RENEWAL FLOW
    // =========================================

    if (isPlanExpired) {
      const transaction = await WebsiteBuilderTransactionModel.findOne({
        ...unusedPaymentCondition,
        purpose: "renewal",
      }).sort({
        paidAt: -1,
        createdAt: -1,
      });

      if (!transaction) {
        return res.status(403).json({
          success: false,
          message:
            "A new successful renewal payment is required before deployment.",
        });
      }

      if (
        website.deploymentStatus === "pending" ||
        website.deploymentStatus === "deploying"
      ) {
        return res.status(409).json({
          success: false,
          message: "Website deployment is already in progress.",
          deploymentStatus: website.deploymentStatus,
        });
      }

      // Successful payment completes Step 4.
      // Do not consume payment until final deployment succeeds.
      website.currentStep = 5;
      website.deploymentStatus = "pending";
      website.deploymentError = "";

      // Preserve existing renewal workflow.
      website.reviewStatus = "pending";
      website.reviewSubmittedAt = now;

      await website.save();

      return res.status(200).json({
        success: true,
        message: "Renewal payment verified. Website is ready for redeployment.",
        data: {
          websiteId: website._id,
          transactionId: transaction._id,
          purpose: "renewal",
          currentStep: website.currentStep,
          reviewStatus: website.reviewStatus,
          deploymentStatus: website.deploymentStatus,
          requiresAdminApproval: false,
          requiresDeployment: true,
        },
      });
    }

    // =========================================
    // INITIAL PURCHASE FLOW
    // =========================================

    if (website.reviewStatus === "pending") {
      return res.status(409).json({
        success: false,
        message: "Your website is already submitted for review.",
      });
    }

    if (website.reviewStatus === "approved") {
      return res.status(409).json({
        success: false,
        message: "Your website is already approved.",
      });
    }

    if (website.status === "published") {
      return res.status(409).json({
        success: false,
        message: "Your website is already published.",
      });
    }

    // Verify actual successful payment from transaction collection.
    const transaction = await WebsiteBuilderTransactionModel.findOne({
      ...unusedPaymentCondition,
      purpose: "initial_purchase",
    }).sort({
      paidAt: -1,
      createdAt: -1,
    });

    if (!transaction) {
      return res.status(403).json({
        success: false,
        message: "A successful initial website builder payment is required.",
      });
    }

    // Step 4 payment verified. Save Step 5 in database.
    // Payment remains unused until final deployment succeeds.
    website.currentStep = 5;

    website.payment.status = "paid";
    website.payment.transactionId = String(transaction._id);
    website.payment.provider = "NOWPayments";
    website.payment.paidAt = transaction.paidAt || now;

    website.reviewStatus = "pending";
    website.reviewSubmittedAt = now;
    website.reviewedBy = null;
    website.reviewedAt = null;
    website.reviewRemarks = "";

    website.deploymentStatus = "not_started";
    website.deploymentId = "";
    website.deploymentError = "";
    website.deployedAt = null;

    await website.save();

    return res.status(200).json({
      success: true,
      message: "Website submitted successfully for admin review.",
      data: {
        websiteId: website._id,
        transactionId: transaction._id,
        purpose: "initial_purchase",
        status: website.status,
        currentStep: website.currentStep,
        reviewStatus: website.reviewStatus,
        reviewSubmittedAt: website.reviewSubmittedAt,
        deploymentStatus: website.deploymentStatus,
        requiresAdminApproval: true,
      },
    });
  } catch (error) {
    console.error("submitWebsiteForReview error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to submit website.",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};
