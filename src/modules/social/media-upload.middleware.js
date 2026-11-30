import multer from "multer";
import { ApiError } from "../../utils/api-error.js";

export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 6 },
  fileFilter: (req, file, callback) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      callback(new ApiError(400, "Only JPEG, PNG, and WebP images are allowed"));
      return;
    }
    callback(null, true);
  },
});
