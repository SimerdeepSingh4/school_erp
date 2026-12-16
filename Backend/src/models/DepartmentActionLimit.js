import mongoose from "mongoose";

const departmentActionLimitSchema = new mongoose.Schema(
  {
    schoolId: { type: String, required: true },
    userId: { type: String, required: true },
    action: { type: String, required: true },
  },
  { collection: "department_action_limits", versionKey: false },
);

departmentActionLimitSchema.index({ schoolId: 1, userId: 1, action: 1 }, { unique: true });

export const DepartmentActionLimit =
  mongoose.models.DepartmentActionLimit ||
  mongoose.model("DepartmentActionLimit", departmentActionLimitSchema);
