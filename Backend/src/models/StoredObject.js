import mongoose from "mongoose";

const storedObjectSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true, index: true },
    objectKey: { type: String, required: true, unique: true },
    bucket: { type: String, required: true },
    contentType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    etag: { type: String, default: null },
    uploadedBy: { type: String, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "stored_objects", versionKey: false },
);

export const StoredObject =
  mongoose.models.StoredObject || mongoose.model("StoredObject", storedObjectSchema);
