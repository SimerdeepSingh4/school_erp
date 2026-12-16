import mongoose from "mongoose";

const libraryTitleSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    author: { type: String, required: true, trim: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "library_titles", versionKey: false },
);

libraryTitleSchema.index({ schoolId: 1, title: 1, author: 1 }, { unique: true });

export const LibraryTitle =
  mongoose.models.LibraryTitle || mongoose.model("LibraryTitle", libraryTitleSchema);

const libraryCopySchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    titleId: { type: String, required: true },
    accession: { type: String, required: true, trim: true },
    referenceOnly: { type: Boolean, required: true, default: false },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "library_copies", versionKey: false },
);

libraryCopySchema.index({ schoolId: 1, accession: 1 }, { unique: true });

export const LibraryCopy =
  mongoose.models.LibraryCopy || mongoose.model("LibraryCopy", libraryCopySchema);

const libraryLoanSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    copyId: { type: String, required: true },
    studentId: { type: String, required: true },
    issuedBy: { type: String, required: true },
    issuedAt: { type: Date, required: true, default: () => new Date() },
    dueOn: { type: String, required: true },
    returnedAt: { type: Date, default: null },
    returnedBy: { type: String, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "library_loans", versionKey: false },
);

libraryLoanSchema.index(
  { schoolId: 1, copyId: 1 },
  { unique: true, partialFilterExpression: { returnedAt: null } },
);
libraryLoanSchema.index({ schoolId: 1, studentId: 1, returnedAt: 1 });

export const LibraryLoan =
  mongoose.models.LibraryLoan || mongoose.model("LibraryLoan", libraryLoanSchema);
