import { Router } from "express";
import BlogModel from "../models/blogModel.js";

const sitemapRouter = Router();

const escapeXml = (str = "") =>
  String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

sitemapRouter.get("/sitemap.xml", async (req, res) => {
  try {
    const baseUrl = "https://www.greenevelvet.com";
    const today = new Date().toISOString().split("T")[0];

    const staticPages = [
      { path: "/", changefreq: "daily", priority: "1.0" },
      {
        path: "/escortservices/adelaide/",
        changefreq: "weekly",
        priority: "0.9",
      },
      {
        path: "/escortservices/brisbane/",
        changefreq: "weekly",
        priority: "0.9",
      },
      {
        path: "/escortservices/cairns/",
        changefreq: "weekly",
        priority: "0.9",
      },
      {
        path: "/escortservices/canberra/",
        changefreq: "weekly",
        priority: "0.9",
      },
      {
        path: "/escortservices/darwin/",
        changefreq: "weekly",
        priority: "0.9",
      },
      {
        path: "/escortservices/gold-coast/",
        changefreq: "weekly",
        priority: "0.9",
      },
      {
        path: "/escortservices/hobart/",
        changefreq: "weekly",
        priority: "0.9",
      },
      {
        path: "/escortservices/melbourne/",
        changefreq: "weekly",
        priority: "0.9",
      },
      {
        path: "/escortservices/newcastle/",
        changefreq: "weekly",
        priority: "0.9",
      },
      { path: "/escortservices/perth/", changefreq: "weekly", priority: "0.9" },
      {
        path: "/escortservices/rockhampton/",
        changefreq: "weekly",
        priority: "0.9",
      },
      {
        path: "/escortservices/sunshine-coast/",
        changefreq: "weekly",
        priority: "0.9",
      },
      {
        path: "/escortservices/sydney/",
        changefreq: "weekly",
        priority: "0.9",
      },
      {
        path: "/escortservices/townsville/",
        changefreq: "weekly",
        priority: "0.9",
      },
      {
        path: "/contact-photographer/",
        changefreq: "monthly",
        priority: "0.8",
      },
      { path: "/spoken-explicitly/", changefreq: "monthly", priority: "0.8" },
      {
        path: "/popular-escorts-location/",
        changefreq: "weekly",
        priority: "0.8",
      },
      { path: "/privacy-policy/", changefreq: "yearly", priority: "0.5" },
      { path: "/contact-us/", changefreq: "monthly", priority: "0.7" },
      { path: "/blog/", changefreq: "daily", priority: "0.8" },
      { path: "/faq/", changefreq: "daily", priority: "0.8" },
      { path: "/services-offered/", changefreq: "daily", priority: "0.8" },
      {
        path: "/refund-and-cancellation-policy/",
        changefreq: "daily",
        priority: "0.8",
      },
      { path: "/terms-and-condition/", changefreq: "daily", priority: "0.8" },
      { path: "/banners/", changefreq: "daily", priority: "0.8" },
      { path: "/reels/", changefreq: "daily", priority: "0.8" },
      { path: "/createanaccount/", changefreq: "daily", priority: "0.8" },
      { path: "/login/", changefreq: "daily", priority: "0.8" },
      { path: "/signupadvertiser/", changefreq: "daily", priority: "0.8" },
    ];

    const blogs = await BlogModel.find()
      .select("shortId slug updatedAt createdAt")
      .sort({ updatedAt: -1 })
      .lean();

    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
    xml += `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`;

    for (const page of staticPages) {
      xml += `  <url>\n`;
      xml += `    <loc>${escapeXml(baseUrl + page.path)}</loc>\n`;
      xml += `    <lastmod>${today}</lastmod>\n`;
      xml += `    <changefreq>${page.changefreq}</changefreq>\n`;
      xml += `    <priority>${page.priority}</priority>\n`;
      xml += `  </url>\n`;
    }

    for (const blog of blogs) {
      if (!blog.slug) continue;

      const url = blog.shortId
        ? `${baseUrl}/blogs/${blog.shortId}/${blog.slug}/`
        : `${baseUrl}/blogs/${blog.slug}/`;

      const rawDate = blog.updatedAt || blog.createdAt;
      const lastmod = rawDate ? new Date(rawDate).toISOString() : today;

      xml += `  <url>\n`;
      xml += `    <loc>${escapeXml(url)}</loc>\n`;
      xml += `    <lastmod>${lastmod}</lastmod>\n`;
      xml += `    <changefreq>weekly</changefreq>\n`;
      xml += `    <priority>0.8</priority>\n`;
      xml += `  </url>\n`;
    }

    xml += `</urlset>`;

    res.header("Content-Type", "application/xml; charset=utf-8");
    res.header("Cache-Control", "public, max-age=3600");
    return res.status(200).send(xml);
  } catch (error) {
    console.error("Sitemap Error:", error);
    return res.status(500).send("Sitemap Error");
  }
});

export default sitemapRouter;
