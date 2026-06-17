import { S3Client, ListObjectsV2Command, DeleteObjectsCommand } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { logger } from "@zephyr/core";
import path from "path";
import crypto from "crypto";

class CustomError extends Error {
  constructor(
    message: string,
    public cause: Error,
  ) {
    super(message);
    this.cause = cause;
  }
}

const log = logger.child({ module: "StorageService" });

export interface UploadedFile {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
}

class StorageService {
  private s3Client: S3Client;
  private bucketName: string;
  private publicUrl: string;

  constructor() {
    const accountId = process.env.R2_ACCOUNT_ID;
    const accessKeyId = process.env.R2_ACCESS_KEY_ID;
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
    this.bucketName = process.env.R2_BUCKET_NAME || "zephyr-avatars";
    this.publicUrl = process.env.R2_PUBLIC_URL || "";

    if (!accountId || !accessKeyId || !secretAccessKey) {
      log.warn("Cloudflare R2 credentials are not fully configured. Uploads will fail.");
    }

    this.s3Client = new S3Client({
      region: "auto",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: accessKeyId || "",
        secretAccessKey: secretAccessKey || "",
      },
    });
  }

  /**
   * Deletes all files in a user's avatar folder to prevent storage bloat.
   */
  private async deleteOldAvatars(walletAddress: string): Promise<void> {
    const prefix = `avatars/${walletAddress}/`;

    try {
      // 1. List all objects in the user's folder
      const listCommand = new ListObjectsV2Command({
        Bucket: this.bucketName,
        Prefix: prefix,
      });

      const listResponse = await this.s3Client.send(listCommand);

      if (!listResponse.Contents || listResponse.Contents.length === 0) {
        return; // Nothing to delete
      }

      // 2. Prepare deletion list
      const objectsToDelete = listResponse.Contents.map((obj) => ({ Key: obj.Key }));

      // 3. Execute batch delete
      const deleteCommand = new DeleteObjectsCommand({
        Bucket: this.bucketName,
        Delete: { Objects: objectsToDelete },
      });

      await this.s3Client.send(deleteCommand);
      log.info(`Cleaned up ${objectsToDelete.length} old avatars for ${walletAddress}`);
    } catch (error) {
      // We log but don't throw, as failing to delete shouldn't block the new upload
      log.warn(`Failed to clean up old avatars for ${walletAddress}: ${error}`);
    }
  }

  /**
   * Uploads a file to Cloudflare R2 and returns the public URL.
   */
  public async uploadAvatar(file: UploadedFile, walletAddress: string): Promise<string> {
    // Clean up old images first
    await this.deleteOldAvatars(walletAddress);

    const fileExtension = path.extname(file.originalname) || ".png";
    const hash = crypto.createHash("md5").update(`${walletAddress}-${Date.now()}`).digest("hex");
    const fileName = `avatars/${walletAddress}/${hash}${fileExtension}`;

    log.info(`Uploading avatar for ${walletAddress} to ${fileName}`);

    try {
      const parallelUploads3 = new Upload({
        client: this.s3Client,
        params: {
          Bucket: this.bucketName,
          Key: fileName,
          Body: file.buffer,
          ContentType: file.mimetype,
        },
      });

      await parallelUploads3.done();

      // Sanitize publicUrl: remove trailing slash if present
      const base = this.publicUrl.endsWith("/") ? this.publicUrl.slice(0, -1) : this.publicUrl;
      const url = base ? `${base}/${fileName}` : fileName;

      log.info(`Upload successful: ${url}`);
      return url;
    } catch (error: unknown) {
      const upstreamError = error instanceof Error ? error : new Error(String(error));

      // Log using structured logging, or fall back to the message
      log.error({ err: upstreamError }, `Failed to upload to R2: ${upstreamError.message}`);

      throw new CustomError("Failed to upload image to storage", upstreamError);
    }
  }
}

export const storageService = new StorageService();
