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

      // Website under admin review cannot be edited.
      if (existingWebsite.reviewStatus === "pending") {
        return res.status(409).json({
          success: false,
          message:
            "Your website has been submitted for admin review. Editing is locked until admin review is completed.",
          reviewStatus: existingWebsite.reviewStatus,
          canEdit: false,
        });
      }

      // An approved website that has not gone live yet must not be edited
      // while its first deployment is pending/in progress.
      // Once published, edits are allowed without submitting for admin review again.
      // Approved website remains locked until final deployment succeeds.
      if (
        existingWebsite.reviewStatus === "approved" &&
        !(
          existingWebsite.status === "published" &&
          existingWebsite.deploymentStatus === "deployed"
        )
      ) {
        return res.status(409).json({
          success: false,
          message:
            "Your website has been approved and is awaiting deployment. Editing is locked until deployment succeeds.",
          reviewStatus: existingWebsite.reviewStatus,
          deploymentStatus: existingWebsite.deploymentStatus,
          canEdit: false,
        });
      }

      // Never allow editing while deployment is running.
      if (["pending", "deploying"].includes(existingWebsite.deploymentStatus)) {
        return res.status(409).json({
          success: false,
          message:
            "Your website deployment is in progress. Editing is temporarily locked.",
          deploymentStatus: existingWebsite.deploymentStatus,
          canEdit: false,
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
      const isRejected = existingWebsite?.reviewStatus === "rejected";

      if (templateChanged && !features.canChangeTemplate && !isRejected) {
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
          reviewStatus: existingWebsite.reviewStatus,
          deploymentStatus: existingWebsite.deploymentStatus,
          "domain.lockStatus": existingWebsite.domain?.lockStatus || "unlocked",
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
        const error = new Error(
          "Website status changed while saving. Please refresh and try again.",
        );

        error.statusCode = 409;
        throw error;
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

    if (error.statusCode === 409) {
      return res.status(409).json({
        success: false,
        message: error.message,
      });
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

    // 1. Fetch website and its currently deployed plan transaction.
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

    // 2. Find latest successful payment awaiting deployment.
    const pendingPlanTransaction = await WebsiteBuilderTransactionModel.findOne(
      {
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

    // 3. Current deployed plan transaction.
    const currentPlanTransaction =
      website.currentPlanTransactionId &&
      typeof website.currentPlanTransactionId === "object"
        ? website.currentPlanTransactionId
        : null;

    // 4. Separate current plan and pending purchased plan.
    const currentPlan = website.plan || {};

    const pendingPlanSnapshot = pendingPlanTransaction?.planSnapshot || null;

    const paymentAvailableForDeployment = Boolean(
      pendingPlanTransaction &&
      pendingPlanTransaction.paymentStatus === "finished" &&
      (pendingPlanTransaction.paymentUsageStatus === "unused" ||
        pendingPlanTransaction.paymentUsageStatus === undefined),
    );

    // 5. Resolve payment status.
    let paymentStatus;

    if (paymentAvailableForDeployment) {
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

    // 6. Resolve builder progress.
    const storedCurrentStep = Math.min(
      Math.max(Number(website.currentStep) || 1, 1),
      5,
    );

    let currentStep = storedCurrentStep;
    let resumeStep = storedCurrentStep;

    // Successful initial payment completes Step 4.
    // Step 5 is available for preview and submission.
    if (
      paymentAvailableForDeployment &&
      pendingPlanTransaction?.purpose === "initial_purchase"
    ) {
      currentStep = Math.max(currentStep, 5);
      resumeStep = Math.max(resumeStep, 5);
    }

    // Submitted or approved website has completed all five steps.
    const reviewStatus = website.reviewStatus || "not_submitted";

    const deploymentStatus = website.deploymentStatus || "not_started";

    if (
      ["pending", "approved"].includes(reviewStatus) ||
      ["pending", "deploying", "deployed"].includes(deploymentStatus)
    ) {
      currentStep = 5;
      resumeStep = 5;
    }

    const completedSteps = Array.from(
      { length: currentStep },
      (_, index) => index + 1,
    );

    // 7. Current deployed plan expiry.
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

    const planStatus = isPlanExpired
      ? "expired"
      : hasActivatedPlan
        ? "active"
        : "pending_activation";

    // 8. Website and domain details.
    const websiteStatus = website.status || "draft";

    const subdomain = website.domain?.subdomain || "";

    const websiteUrl = subdomain
      ? `https://${subdomain}.greenevelvet.com`
      : null;

    const domainLockStatus = website.domain?.lockStatus || "unlocked";

    // 9. Editing permission.
    // Rejected websites can be edited.
    // Pending review and approved-but-not-deployed websites cannot.
    const canEdit =
      reviewStatus === "rejected"
        ? true
        : reviewStatus === "pending"
          ? false
          : reviewStatus === "approved" &&
              !(
                websiteStatus === "published" && deploymentStatus === "deployed"
              )
            ? false
            : ["pending", "deploying"].includes(deploymentStatus)
              ? false
              : !["suspended"].includes(websiteStatus);

    // 10. Resolve website lifecycle.
    let websiteType;
    let nextAction;
    let message;
    let notification = null;

    const expectedReviewTime = "1-2 business days";

    // Suspended website.
    if (websiteStatus === "suspended") {
      websiteType = "suspended";
      nextAction = "Contact Support";
      message = "Your website has been suspended.";
    }

    // Rejected website.
    else if (reviewStatus === "rejected") {
      websiteType = "rejected";
      nextAction = "Update Website";

      message =
        website.reviewRemarks || "Your website needs changes before approval.";

      notification = {
        type: "rejected",
        message,
      };
    }

    // Waiting for admin review.
    else if (reviewStatus === "pending") {
      websiteType = "under_review";
      nextAction = "Wait for Admin Review";

      message =
        "Your website has been submitted and is waiting for admin review. You do not need to submit it again.";

      notification = {
        type: "under_review",
        message,
        expectedReviewTime,
      };
    }

    // Admin approved, but deployment has not started.
    else if (
      reviewStatus === "approved" &&
      ["not_started", "failed"].includes(deploymentStatus)
    ) {
      websiteType = "approved_awaiting_deployment";
      nextAction = "Wait for Website Deployment";

      message =
        "Your website has been approved. Our team will now prepare it for deployment. Your website will be live once deployment is complete.";

      notification = {
        type: "approved",
        message,
      };
    }

    // Deployment is in progress.
    else if (
      reviewStatus === "approved" &&
      ["pending", "deploying"].includes(deploymentStatus)
    ) {
      websiteType = "deploying";
      nextAction = "Wait for Deployment";

      message = "Your website has been approved and deployment is in progress.";

      notification = {
        type: "deploying",
        message,
      };
    }

    // Deployment failed.
    else if (deploymentStatus === "failed") {
      websiteType = "deployment_failed";
      nextAction = "Contact Support";

      message =
        website.deploymentError ||
        "Website deployment failed. Please contact support.";
    }

    // Published website.
    else if (websiteStatus === "published" && deploymentStatus === "deployed") {
      if (isPlanExpired) {
        websiteType = "expired";
        nextAction = "Renew Plan";
        message =
          "Your website plan has expired. Renew your plan to continue your website service.";
      } else {
        websiteType = "published";
        nextAction = "Manage Website";
        message = "Your website is live.";
      }
    }

    // Expired plan that is not currently published.
    else if (isPlanExpired) {
      websiteType = "expired";

      if (
        paymentAvailableForDeployment &&
        pendingPlanTransaction?.purpose === "renewal"
      ) {
        nextAction = "Wait for Renewal Processing";

        message =
          "Your renewal payment was successful and is waiting for the renewal process.";
      } else {
        nextAction = "Renew Plan";
        message = "Your website plan has expired. Renew your plan to continue.";
      }
    }

    // Draft / payment flow.
    else {
      websiteType = "draft";

      if (
        paymentAvailableForDeployment &&
        pendingPlanTransaction?.purpose === "initial_purchase"
      ) {
        nextAction = "Continue to Preview";

        message =
          "Your payment was successful. Continue with Step 5 to complete your website setup.";
      } else if (
        paymentAvailableForDeployment &&
        pendingPlanTransaction?.purpose === "renewal"
      ) {
        nextAction = "Wait for Renewal Processing";

        message =
          "Your renewal payment was successful and is awaiting processing.";
      } else if (paymentStatus === "failed" || paymentStatus === "expired") {
        currentStep = 4;
        resumeStep = 4;

        nextAction = "Retry Payment";
        message =
          "Your previous payment failed or expired. Please retry your payment.";
      } else if (paymentStatus === "pending") {
        currentStep = 4;
        resumeStep = 4;

        nextAction = "Continue Payment";
        message = "Your payment is pending.";
      } else {
        nextAction = "Continue Website Setup";
        message = "Your website is saved as a draft.";
      }
    }

    // 11. Review information.
    const reviewSubmittedAt = website.reviewSubmittedAt || null;

    const reviewRemarks = website.reviewRemarks || "";

    // 12. Return complete response.
    return res.status(200).json({
      success: true,
      hasWebsite: true,
      canCreate: false,
      websiteType,

      data: {
        website,
        websiteId: website._id,

        // Actual website status.
        status: websiteStatus,

        // Website URL and domain.
        websiteUrl,
        subdomain,
        domainLockStatus,

        // Payment information.
        paymentStatus,
        transactionPaymentStatus,

        // Builder progress.
        storedCurrentStep,
        currentStep,
        resumeStep,
        completedSteps,

        // Website lifecycle.
        websiteLifecycle: websiteType,
        canEdit,

        nextAction,
        message,
        notification,

        // Current deployed plan.
        currentPlan,
        currentPlanTransaction,
        planStatus,
        isPlanExpired: Boolean(isPlanExpired),
        planStartDate: currentPlan.startDate || null,
        planEndDate: currentPlan.endDate || null,

        // Pending payment is kept separate from current plan.
        pendingPlanTransaction,
        pendingPlanSnapshot,
        paymentAvailableForDeployment,
        pendingPurchasePurpose: pendingPlanTransaction?.purpose || null,

        // Review information.
        reviewStatus,
        reviewSubmittedAt,
        reviewRemarks,
        expectedReviewTime:
          reviewStatus === "pending" ? expectedReviewTime : null,

        // Deployment information.
        deploymentStatus,
        deploymentId: website.deploymentId || null,
        deploymentError: website.deploymentError || "",
        deployedAt: website.deployedAt || null,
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
    const { domain } = req.body || {};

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

    // 1. Prevent submission of suspended websites.
    if (website.status === "suspended") {
      return res.status(403).json({
        success: false,
        message: "Suspended websites cannot be submitted.",
      });
    }

    // 2. Prevent duplicate submission.
    if (website.reviewStatus === "pending") {
      return res.status(409).json({
        success: false,
        message:
          "Your website has already been submitted and is waiting for admin review.",
        reviewStatus: website.reviewStatus,
        canEdit: false,
      });
    }

    // 3. Prevent resubmission after approval or deployment.
    if (
      website.reviewStatus === "approved" ||
      ["pending", "deploying", "deployed"].includes(website.deploymentStatus)
    ) {
      return res.status(409).json({
        success: false,
        message:
          "Your website has already been approved or submitted for deployment. Changes are not allowed.",
        reviewStatus: website.reviewStatus,
        deploymentStatus: website.deploymentStatus,
        canEdit: false,
      });
    }

    if (website.status === "published") {
      return res.status(409).json({
        success: false,
        message: "Your website is already published.",
      });
    }

    // 4. Validate website content.
    if (!website.content?.displayName?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Website display name is required.",
      });
    }

    // 5. Step 4 must be completed before final submission.
    if (Number(website.currentStep) < 4) {
      return res.status(400).json({
        success: false,
        message: "Please complete all website setup steps first.",
        currentStep: website.currentStep,
      });
    }

    const now = new Date();

    // 6. Check current deployed plan expiry.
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

    // 7. Renewal is handled separately.
    // This endpoint handles initial website review submission only.
    if (isPlanExpired) {
      return res.status(409).json({
        success: false,
        type: "renewal_flow_separate",
        message:
          "Your current plan has expired. Please continue through the renewal process.",
        canEdit: false,
        planStatus: "expired",
      });
    }

    // 8. Validate submitted subdomain.
    const submittedSubdomain =
      typeof domain?.subdomain === "string"
        ? domain.subdomain.trim().toLowerCase()
        : website.domain?.subdomain?.trim().toLowerCase() || "";

    const subdomainRegex = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

    if (
      !submittedSubdomain ||
      submittedSubdomain.length < 3 ||
      submittedSubdomain.length > 63 ||
      !subdomainRegex.test(submittedSubdomain)
    ) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid website subdomain.",
      });
    }

    // 9. Check subdomain availability.
    const existingSubdomain = await EscortWebsiteModel.exists({
      _id: { $ne: website._id },
      "domain.subdomain": submittedSubdomain,
    });

    if (existingSubdomain) {
      return res.status(409).json({
        success: false,
        message: "This website subdomain is already taken.",
      });
    }

    // 10. Verify successful and unused initial purchase.
    const transaction = await WebsiteBuilderTransactionModel.findOne({
      userId,
      websiteId: website._id,
      purpose: "initial_purchase",
      paymentStatus: "finished",
      $or: [
        { paymentUsageStatus: "unused" },
        {
          paymentUsageStatus: { $exists: false },
          activatedAt: null,
        },
      ],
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

    // 11. Save subdomain and lock it after submission.
    website.domain.type = "subdomain";
    website.domain.subdomain = submittedSubdomain;
    website.domain.lockStatus = "locked_after_submit";
    website.domain.dnsVerified = false;
    website.domain.sslStatus = "none";

    // 12. Complete Step 5.
    website.currentStep = 5;

    // 13. Link successful payment with website.
    website.payment.status = "paid";
    website.payment.transactionId = String(transaction._id);
    website.payment.provider = "NOWPayments";
    website.payment.paidAt = transaction.paidAt || now;

    // 14. Submit website for admin review.
    website.reviewStatus = "pending";
    website.reviewSubmittedAt = now;

    // Clear previous rejection details on resubmission.
    website.reviewedBy = null;
    website.reviewedAt = null;
    website.reviewRemarks = "";

    // 15. Deployment must not start before admin approval.
    website.deploymentStatus = "not_started";
    website.deploymentId = "";
    website.deploymentError = "";
    website.deployedAt = null;

    // IMPORTANT:
    // Payment remains unused.
    // Plan is not activated here.
    // Both happen only after successful final deployment.

    await website.save();

    const websiteUrl = `https://${submittedSubdomain}.greenevelvet.com`;

    // 16. Return submission details.
    return res.status(200).json({
      success: true,
      message: "Website submitted successfully for admin review.",

      data: {
        websiteId: website._id,
        transactionId: transaction._id,
        purpose: "initial_purchase",

        status: website.status,
        currentStep: 5,
        completedSteps: [1, 2, 3, 4, 5],

        reviewStatus: website.reviewStatus,
        reviewSubmittedAt: website.reviewSubmittedAt,

        deploymentStatus: website.deploymentStatus,

        websiteLifecycle: "under_review",
        websiteUrl,

        canEdit: false,

        expectedReviewTime: "1-2 business days",

        notification: {
          type: "under_review",
          message:
            "Your website has been submitted and is waiting for admin review. You do not need to submit it again.",
        },

        nextAction: "Wait for Admin Review",

        requiresAdminApproval: true,
        requiresDeployment: false,

        paymentStatus: transaction.paymentStatus,
        paymentUsageStatus: transaction.paymentUsageStatus,
      },
    });
  } catch (error) {
    console.error("submitWebsiteForReview error:", error);

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "This website subdomain is already taken.",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Failed to submit website.",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};

export const getPublicWebsite = async (req, res) => {
  try {
    const subdomain = String(req.params.subdomain || "")
      .trim()
      .toLowerCase();

    const subdomainRegex = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

    if (
      subdomain.length < 3 ||
      subdomain.length > 63 ||
      !subdomainRegex.test(subdomain)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid website subdomain.",
      });
    }

    const website = await EscortWebsiteModel.findOne({
      "domain.type": "subdomain",
      "domain.subdomain": subdomain,
      reviewStatus: "approved",
      status: "published",
      deploymentStatus: "deployed",
    })
      .select("templateCode layoutKey customTheme content seo domain.subdomain")
      .lean();

    if (!website) {
      return res.status(404).json({
        success: false,
        message: "Website not found or not available.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Website fetched successfully.",
      data: {
        templateCode: website.templateCode,
        layoutKey: website.layoutKey,
        customTheme: website.customTheme,
        content: website.content,
        seo: website.seo,
        subdomain: website.domain?.subdomain,
      },
    });
  } catch (error) {
    console.error("getPublicWebsite error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch website.",
    });
  }
};
