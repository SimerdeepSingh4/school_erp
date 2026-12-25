import mongoose from "mongoose";

const rolePermissionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    schoolId: { type: String, required: true, index: true },
    roleDefinitionId: { type: String, required: true, index: true },
    permission: { type: String, required: true, trim: true },
    grantedBy: { type: String, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "role_permissions", versionKey: false },
);

rolePermissionSchema.index({ schoolId: 1, roleDefinitionId: 1, permission: 1 }, { unique: true });

export const RolePermission = mongoose.models.RolePermission
  || mongoose.model("RolePermission", rolePermissionSchema);
