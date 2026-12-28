import mongoose from "mongoose";

const vaccinationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    date: { type: String, default: "" },
    nextDueDate: { type: String, default: "" },
    notes: { type: String, default: "", trim: true },
  },
  { _id: false },
);

const studentHealthProfileSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true, index: true },
    studentId: { type: String, required: true },
    bloodGroup: { type: String, default: "", trim: true },
    heightCm: { type: Number, default: null },
    weightKg: { type: Number, default: null },
    allergies: { type: [String], default: [] },
    chronicConditions: { type: [String], default: [] },
    medications: { type: String, default: "", trim: true },
    dietaryNotes: { type: String, default: "", trim: true },
    emergencyContactName: { type: String, default: "", trim: true },
    emergencyContactPhone: { type: String, default: "", trim: true },
    emergencyContactRelation: { type: String, default: "", trim: true },
    doctorName: { type: String, default: "", trim: true },
    doctorPhone: { type: String, default: "", trim: true },
    vaccinations: { type: [vaccinationSchema], default: [] },
    updatedBy: { type: String, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "infirmary_health_profiles", versionKey: false },
);

studentHealthProfileSchema.index({ schoolId: 1, studentId: 1 }, { unique: true });

const infirmaryVisitSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true, index: true },
    visitNumber: { type: String, required: true, trim: true },
    studentId: { type: String, required: true },
    studentName: { type: String, default: "", trim: true },
    admissionNumber: { type: String, default: "", trim: true },
    visitAt: { type: Date, required: true, default: () => new Date() },
    visitType: {
      type: String,
      enum: ["routine", "illness", "injury", "emergency"],
      default: "routine",
    },
    symptoms: { type: String, required: true, trim: true },
    temperatureF: { type: Number, default: null },
    actionTaken: { type: String, default: "", trim: true },
    medicationGiven: { type: String, default: "", trim: true },
    parentNotified: { type: Boolean, default: false },
    parentNotifiedAt: { type: Date, default: null },
    sentHome: { type: Boolean, default: false },
    referredToHospital: { type: Boolean, default: false },
    hospitalName: { type: String, default: "", trim: true },
    attendedByUserId: { type: String, required: true },
    attendedByName: { type: String, default: "", trim: true },
    remarks: { type: String, default: "", trim: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "infirmary_visits", versionKey: false },
);

infirmaryVisitSchema.index({ schoolId: 1, visitAt: -1 });
infirmaryVisitSchema.index({ schoolId: 1, visitType: 1 });
infirmaryVisitSchema.index({ schoolId: 1, visitNumber: 1 }, { unique: true });

export const StudentHealthProfile =
  mongoose.models.StudentHealthProfile ||
  mongoose.model("StudentHealthProfile", studentHealthProfileSchema);
export const InfirmaryVisit =
  mongoose.models.InfirmaryVisit ||
  mongoose.model("InfirmaryVisit", infirmaryVisitSchema);
