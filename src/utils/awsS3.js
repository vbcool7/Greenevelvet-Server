import dotenv from "dotenv";
dotenv.config();

import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";

const requiredEnv = ["AWS_REGION", "AWS_S3_BUCKET"];

for (const key of requiredEnv) {
  if (!process.env[key]) {
    throw new Error(`Missing AWS environment variable: ${key}`);
  }
}

const s3Client = new S3Client({
  region: process.env.AWS_REGION,
});

export const uploadFileToS3 = async ({
  key,
  body,
  contentType,
  cacheControl = "public, max-age=31536000, immutable",
}) => {
  if (!key || !body || !contentType) {
    throw new Error("S3 upload requires key, body and contentType.");
  }

  const command = new PutObjectCommand({
    Bucket: process.env.AWS_S3_BUCKET,
    Key: key,
    Body: body,
    ContentType: contentType,
    CacheControl: cacheControl,
  });

  return await s3Client.send(command);
};

export default s3Client;
