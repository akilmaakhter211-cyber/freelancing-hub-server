
import { ApiError } from "../utils/api-error.js";

export function validateBody(schema) {
  return (req, res, next) => {
    try {
      console.log("========== VALIDATE BODY START ==========");
      console.log("Request Body:", JSON.stringify(req.body, null, 2));

      const result = schema.safeParse(req.body);

      if (!result.success) {
        const details = result.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        }));

        console.error("BODY VALIDATION FAILED:", details);
        console.log("========== VALIDATE BODY FAILED ==========");

        return next(
          new ApiError(400, "Validation failed", details)
        );
      }

      req.validatedBody = result.data;

      console.log("Validated Body:", JSON.stringify(result.data, null, 2));
      console.log("========== VALIDATE BODY SUCCESS ==========");

      return next();
    } catch (error) {
      console.error("========== VALIDATE BODY ERROR ==========");
      console.error("Error Name:", error.name);
      console.error("Error Message:", error.message);
      console.error("Error Stack:", error.stack);
      console.error("========== END VALIDATE BODY ERROR ==========");

      return next(error);
    }
  };
}

export function validateQuery(schema) {
  return (req, res, next) => {
    try {
      console.log("========== VALIDATE QUERY START ==========");
      console.log("Request Query:", req.query);

      const result = schema.safeParse(req.query);

      if (!result.success) {
        const details = result.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        }));

        console.error("QUERY VALIDATION FAILED:", details);
        console.log("========== VALIDATE QUERY FAILED ==========");

        return next(
          new ApiError(400, "Validation failed", details)
        );
      }

      req.validatedQuery = result.data;

      console.log("Validated Query:", req.validatedQuery);
      console.log("========== VALIDATE QUERY SUCCESS ==========");

      return next();
    } catch (error) {
      console.error("========== VALIDATE QUERY ERROR ==========");
      console.error("Error Name:", error.name);
      console.error("Error Message:", error.message);
      console.error("Error Stack:", error.stack);
      console.error("========== END VALIDATE QUERY ERROR ==========");

      return next(error);
    }
  };
}
