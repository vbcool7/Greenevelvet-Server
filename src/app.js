import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import escortRouter from "./routes/escort.route.js";
import clientRouter from "./routes/client.route.js";
import adminRouter from "./routes/admin.route.js";
import loginRouter from "./routes/login.route.js";
import geoRouter from "./routes/geo.route.js";
import visitRouter from "./routes/visits.route.js";
import cmsRouter from "./routes/cms.route.js";
import subscriptionRouter from "./routes/subscription.route.js";
import contactRouter from "./routes/contact.route.js";
import settingsRouter from "./routes/settigns.route.js";
import subcribedRouter from "./routes/subcribedplan.route.js";
import uglymugsRouter from "./routes/uglymugs.route.js";
import extraRouter from "./routes/extra.route.js";
import dashboardRouter from "./routes/dashboard.route.js";
import notificationRouter from "./routes/notification.route.js";
import prioritySupportRouter from "./routes/prioritySupport.route.js";
import reviewRouter from "./routes/review.route.js";
import storyRouter from "./routes/story.route.js";
import imageVoteRouter from "./routes/imageVote.route.js";
import partnerApplicationRouter from "./routes/partnerApplication.route.js";
import bannerRouter from "./routes/banner.route.js";
import reelsRouter from "./routes/reels.route.js";
import feedbackRouter from "./routes/feeback.route.js";
import liveCamRouter from "./routes/livecamRouter.js";
import websiteTemplateRouter from "./routes/websiteTemplateRoutes.js";
import erscortWebsiteRouter from "./routes/escortWebsiteRouter.js";
import websiteBuilderPlanRouter from "./routes/websitebuilderPlanRoute.js";
import websiteManagementRouter from "./routes/websiteManagement.route.js";
import sitemapRouter from "./routes/sitemapRoutes.js";

const app = express();

const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:5174",
  "https://admin.greenevelvet.com",
  "https://greenevelvet.com",
  "https://www.greenevelvet.com",
];

app.use(
  cors({
    credentials: true,
    origin: allowedOrigins,
  }),
);

// Website Builder NOWPayments Webhook
app.use(
  "/builderplan/nowpayments-webhook",
  express.raw({
    type: "application/json",
  }),
);

app.use(
  express.json({
    verify: (req, _res, buf) => {
      if (
        req.originalUrl?.includes("/livecam/monetization/webhook/nowpayments")
      ) {
        req.rawBody = buf;
      }
    },
    // Skip JSON parsing for extra NOWPayments webhook.
    type: (req) => {
      return (
        !req.originalUrl?.includes("/extra/extra-nowpayments-webhook") &&
        req.is("application/json")
      );
    },
  }),
);

app.use(
  express.urlencoded({
    extended: true,
  }),
);

app.use(cookieParser());

/* Health Check */
app.get("/", (req, res) => {
  res.status(200).json({
    status: "OK",
    success: true,
    message: "API is running successfully",
  });
});

app.get("/health", (req, res) => {
  res.status(200).json({
    status: "OK",
    success: true,
    message: "Server is running",
  });
});

app.set("trust proxy", true);

/* Routes */
app.use("/", sitemapRouter);
app.use("/dashboard", dashboardRouter);
app.use("/geo", geoRouter);
app.use("/admin", adminRouter);
app.use("/escort", escortRouter);
app.use("/client", clientRouter);
app.use("/user", loginRouter);
app.use("/visit", visitRouter);
app.use("/cms", cmsRouter);
app.use("/subscription", subscriptionRouter);
app.use("/nowpayments", subcribedRouter);
app.use("/extra", extraRouter);
app.use("/contact", contactRouter);
app.use("/settings", settingsRouter);
app.use("/uglymugs", uglymugsRouter);
app.use("/notification", notificationRouter);
app.use("/support", prioritySupportRouter);
app.use("/review", reviewRouter);
app.use("/story", storyRouter);
app.use("/poll", imageVoteRouter);
app.use("/partner", partnerApplicationRouter);
app.use("/banner", bannerRouter);
app.use("/reels", reelsRouter);
app.use("/feedback", feedbackRouter);
app.use("/websitemanagement", websiteManagementRouter);

// Live Cam Module Routes
app.use("/livecam", liveCamRouter);
app.use("/api/livecam", liveCamRouter);

app.use("/templates", websiteTemplateRouter);
app.use("/website", erscortWebsiteRouter);
app.use("/builderplan", websiteBuilderPlanRouter);

/* Global Error Handler */
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(err.statusCode || 500).json({
    success: false,
    message: err.message || "Internal Server Error",
  });
});

export default app;
