import mongoose from "mongoose";

const transportVehicleSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    vehicleNumber: { type: String, required: true, trim: true },
    registrationNumber: { type: String, required: true, trim: true },
    vehicleType: { type: String, enum: ["bus", "van", "cab", "auto", "other"], default: "bus" },
    model: { type: String, default: "", trim: true },
    manufacturer: { type: String, default: "", trim: true },
    seatingCapacity: { type: Number, required: true, min: 1, default: 40 },
    fuelType: { type: String, enum: ["diesel", "petrol", "cng", "electric"], default: "diesel" },
    currentOdometerKm: { type: Number, default: 0, min: 0 },
    purchaseDate: { type: String, default: null },
    insuranceCompany: { type: String, default: "", trim: true },
    insuranceExpiry: { type: String, default: null },
    fitnessExpiry: { type: String, default: null },
    permitExpiry: { type: String, default: null },
    pollutionExpiry: { type: String, default: null },
    gpsDeviceId: { type: String, default: "", trim: true },
    assignedDriverId: { type: String, default: null },
    assignedDriverName: { type: String, default: "" },
    assignedConductorId: { type: String, default: null },
    assignedConductorName: { type: String, default: "" },
    status: {
      type: String,
      enum: ["active", "available", "assigned", "under_maintenance", "out_of_service", "inactive", "retired"],
      default: "available",
    },
    remarks: { type: String, default: "" },
    documents: {
      type: [{
        id: String,
        kind: String,
        title: String,
        expiryDate: String,
        uploadedBy: String,
        uploadedAt: Date,
      }],
      default: [],
    },
    history: {
      type: [{ action: String, actorName: String, note: String, at: Date }],
      default: [],
    },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "transport_vehicles", versionKey: false },
);
transportVehicleSchema.index({ schoolId: 1, registrationNumber: 1 }, { unique: true });
transportVehicleSchema.index({ schoolId: 1, status: 1 });

export const TransportVehicle =
  mongoose.models.TransportVehicle || mongoose.model("TransportVehicle", transportVehicleSchema);

const transportStaffProfileSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    staffIdentityId: { type: String, required: true },
    appUserId: { type: String, default: null },
    employeeCode: { type: String, default: "" },
    fullName: { type: String, default: "" },
    mobile: { type: String, default: "" },
    email: { type: String, default: "" },
    address: { type: String, default: "" },
    roleType: { type: String, enum: ["driver", "conductor"], required: true },
    licenceNumber: { type: String, default: "", trim: true },
    licenceType: { type: String, default: "HMV", trim: true },
    licenceExpiry: { type: String, default: null },
    experienceYears: { type: Number, default: 0, min: 0 },
    emergencyContact: { type: String, default: "", trim: true },
    verified: { type: Boolean, default: true },
    assignedVehicleId: { type: String, default: null },
    assignedVehicleNumber: { type: String, default: "" },
    assignedRouteId: { type: String, default: null },
    assignedRouteName: { type: String, default: "" },
    availability: { type: String, enum: ["available", "assigned", "unavailable"], default: "available" },
    isActive: { type: Boolean, default: true },
    history: {
      type: [{ action: String, actorName: String, note: String, at: Date }],
      default: [],
    },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "transport_staff_profiles", versionKey: false },
);
transportStaffProfileSchema.index({ schoolId: 1, staffIdentityId: 1, roleType: 1 }, { unique: true });
transportStaffProfileSchema.index({ schoolId: 1, roleType: 1, appUserId: 1 });

export const TransportStaffProfile =
  mongoose.models.TransportStaffProfile || mongoose.model("TransportStaffProfile", transportStaffProfileSchema);

const routeStopSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    stopCode: { type: String, default: "", trim: true },
    name: { type: String, required: true, trim: true },
    address: { type: String, default: "", trim: true },
    sequence: { type: Number, required: true, default: 1 },
    pickupTime: { type: String, default: "" },
    dropTime: { type: String, default: "" },
    latitude: { type: Number, default: null },
    longitude: { type: Number, default: null },
    distanceFromSchoolKm: { type: Number, default: 0 },
    monthlyFee: { type: Number, default: 0, min: 0 },
    instructions: { type: String, default: "" },
    isActive: { type: Boolean, default: true },
  },
  { _id: false },
);

const transportRouteSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    sessionId: { type: String, default: null },
    routeCode: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    startPoint: { type: String, default: "", trim: true },
    endPoint: { type: String, default: "", trim: true },
    description: { type: String, default: "" },
    vehicleId: { type: String, default: null },
    vehicleNumber: { type: String, default: "" },
    driverId: { type: String, default: null },
    driverName: { type: String, default: "" },
    conductorId: { type: String, default: null },
    conductorName: { type: String, default: "" },
    distanceKm: { type: Number, default: 0, min: 0 },
    estimatedMinutes: { type: Number, default: 0, min: 0 },
    defaultMonthlyFee: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: ["draft", "active", "inactive", "suspended", "completed"], default: "active" },
    stops: { type: [routeStopSchema], default: [] },
    notes: { type: String, default: "" },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "transport_routes", versionKey: false },
);
transportRouteSchema.index({ schoolId: 1, routeCode: 1 }, { unique: true });
transportRouteSchema.index({ schoolId: 1, status: 1 });

export const TransportRoute =
  mongoose.models.TransportRoute || mongoose.model("TransportRoute", transportRouteSchema);

const studentTransportAllocationSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    sessionId: { type: String, default: null },
    studentId: { type: String, required: true },
    studentName: { type: String, default: "" },
    admissionNumber: { type: String, default: "" },
    classId: { type: String, default: null },
    className: { type: String, default: "" },
    sectionId: { type: String, default: null },
    sectionName: { type: String, default: "" },
    guardianName: { type: String, default: "" },
    guardianPhone: { type: String, default: "" },
    routeId: { type: String, required: true },
    routeName: { type: String, default: "" },
    stopId: { type: String, required: true },
    stopName: { type: String, default: "" },
    dropStopId: { type: String, default: null },
    dropStopName: { type: String, default: "" },
    startDate: { type: String, required: true },
    endDate: { type: String, default: null },
    monthlyFee: { type: Number, default: 0, min: 0 },
    feeFrequency: { type: String, enum: ["monthly", "quarterly", "yearly"], default: "monthly" },
    status: {
      type: String,
      enum: ["pending", "approved", "active", "suspended", "transfer_requested", "cancelled", "completed"],
      default: "active",
    },
    approvedBy: { type: String, default: null },
    approvedByName: { type: String, default: "" },
    approvalRemarks: { type: String, default: "" },
    remarks: { type: String, default: "" },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "transport_allocations", versionKey: false },
);
studentTransportAllocationSchema.index(
  { schoolId: 1, sessionId: 1, studentId: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ["active", "approved"] } } },
);
studentTransportAllocationSchema.index({ schoolId: 1, routeId: 1, status: 1 });

export const StudentTransportAllocation =
  mongoose.models.StudentTransportAllocation ||
  mongoose.model("StudentTransportAllocation", studentTransportAllocationSchema);

const transportAttendanceSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    sessionId: { type: String, default: null },
    routeId: { type: String, required: true },
    routeName: { type: String, default: "" },
    vehicleId: { type: String, default: null },
    studentId: { type: String, required: true },
    studentName: { type: String, default: "" },
    stopId: { type: String, default: null },
    stopName: { type: String, default: "" },
    attendanceDate: { type: String, required: true },
    pickupStatus: {
      type: String,
      enum: ["pending", "boarded", "absent", "not_required", "missed_pickup", "exception"],
      default: "pending",
    },
    pickupTime: { type: String, default: "" },
    dropStatus: {
      type: String,
      enum: ["pending", "dropped", "absent", "not_required", "not_dropped", "exception", "parent_handover", "authorized_pickup"],
      default: "pending",
    },
    dropTime: { type: String, default: "" },
    recordedByUserId: { type: String, required: true },
    recordedByName: { type: String, default: "" },
    remarks: { type: String, default: "" },
    corrections: {
      type: [{ eventType: String, previousStatus: String, nextStatus: String, actorName: String, reason: String, at: Date }],
      default: [],
    },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "transport_attendance", versionKey: false },
);
transportAttendanceSchema.index({ schoolId: 1, studentId: 1, attendanceDate: 1 }, { unique: true });
transportAttendanceSchema.index({ schoolId: 1, routeId: 1, attendanceDate: 1 });

export const TransportAttendance =
  mongoose.models.TransportAttendance || mongoose.model("TransportAttendance", transportAttendanceSchema);

const transportTrackingEventSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    routeId: { type: String, required: true },
    vehicleId: { type: String, default: null },
    stopId: { type: String, default: null },
    stopName: { type: String, default: "" },
    studentId: { type: String, default: null },
    serviceDate: { type: String, required: true },
    eventState: {
      type: String,
      enum: ["waiting_at_stop", "boarded", "on_route", "arrived_at_school", "returning", "dropped", "exception"],
      required: true,
    },
    remarks: { type: String, default: "" },
    recordedByUserId: { type: String, required: true },
    recordedByName: { type: String, default: "" },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "transport_tracking_events", versionKey: false },
);
transportTrackingEventSchema.index({ schoolId: 1, routeId: 1, serviceDate: -1, createdAt: -1 });

export const TransportTrackingEvent =
  mongoose.models.TransportTrackingEvent || mongoose.model("TransportTrackingEvent", transportTrackingEventSchema);

const transportFuelLogSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    vehicleId: { type: String, required: true },
    vehicleNumber: { type: String, default: "" },
    fuelDate: { type: String, required: true },
    fuelType: { type: String, default: "diesel" },
    litres: { type: Number, required: true, min: 0.01 },
    ratePerLitre: { type: Number, required: true, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    odometerKm: { type: Number, default: 0, min: 0 },
    previousOdometerKm: { type: Number, default: 0 },
    mileageKmPerLitre: { type: Number, default: null },
    odometerRegressionWarning: { type: Boolean, default: false },
    fuelStation: { type: String, default: "" },
    invoiceNumber: { type: String, default: "" },
    paymentMode: { type: String, default: "cash" },
    paymentStatus: { type: String, enum: ["unpaid", "paid"], default: "unpaid" },
    linkedExpenseId: { type: String, default: null },
    remarks: { type: String, default: "" },
    recordedByUserId: { type: String, required: true },
    recordedByName: { type: String, default: "" },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "transport_fuel_logs", versionKey: false },
);
transportFuelLogSchema.index({ schoolId: 1, vehicleId: 1, fuelDate: -1 });

export const TransportFuelLog =
  mongoose.models.TransportFuelLog || mongoose.model("TransportFuelLog", transportFuelLogSchema);

const transportMaintenanceSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    vehicleId: { type: String, required: true },
    vehicleNumber: { type: String, default: "" },
    issueCategory: {
      type: String,
      enum: ["routine_service", "engine", "tyre", "brake", "battery", "electrical", "ac", "body", "other"],
      default: "routine_service",
    },
    description: { type: String, required: true },
    reportedDate: { type: String, required: true },
    serviceDate: { type: String, default: null },
    nextServiceDate: { type: String, default: null },
    vendorName: { type: String, default: "" },
    invoiceNumber: { type: String, default: "" },
    estimatedCost: { type: Number, default: 0, min: 0 },
    actualCost: { type: Number, default: 0, min: 0 },
    safetyCritical: { type: Boolean, default: false },
    completionDate: { type: String, default: null },
    linkedExpenseId: { type: String, default: null },
    status: {
      type: String,
      enum: ["reported", "pending_approval", "approved", "in_progress", "under_maintenance", "completed", "rejected", "cancelled"],
      default: "reported",
    },
    approvalRemarks: { type: String, default: "" },
    remarks: { type: String, default: "" },
    recordedByUserId: { type: String, required: true },
    recordedByName: { type: String, default: "" },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "transport_maintenance", versionKey: false },
);
transportMaintenanceSchema.index({ schoolId: 1, vehicleId: 1, reportedDate: -1 });

export const TransportMaintenance =
  mongoose.models.TransportMaintenance || mongoose.model("TransportMaintenance", transportMaintenanceSchema);

const transportRequestSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    sessionId: { type: String, default: null },
    studentId: { type: String, required: true },
    studentName: { type: String, default: "" },
    requestedByUserId: { type: String, required: true },
    requestedByName: { type: String, default: "" },
    requestType: {
      type: String,
      enum: ["new_allocation", "route_change", "stop_change", "cancellation", "temporary_change"],
      default: "new_allocation",
    },
    currentRouteId: { type: String, default: null },
    requestedRouteId: { type: String, default: null },
    requestedRouteName: { type: String, default: "" },
    requestedStopId: { type: String, default: null },
    requestedStopName: { type: String, default: "" },
    effectiveDate: { type: String, default: null },
    reason: { type: String, default: "" },
    status: {
      type: String,
      enum: ["submitted", "under_review", "approved", "rejected", "cancelled", "completed"],
      default: "submitted",
    },
    reviewedBy: { type: String, default: null },
    reviewedByName: { type: String, default: "" },
    approvalRemarks: { type: String, default: "" },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "transport_requests", versionKey: false },
);
transportRequestSchema.index({ schoolId: 1, status: 1, createdAt: -1 });

export const TransportRequest =
  mongoose.models.TransportRequest || mongoose.model("TransportRequest", transportRequestSchema);

const transportIncidentSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    schoolId: { type: String, required: true },
    incidentDate: { type: String, required: true },
    incidentType: {
      type: String,
      enum: ["safety_checklist", "breakdown", "accident", "missing_at_stop", "delay", "emergency", "other"],
      default: "safety_checklist",
    },
    vehicleId: { type: String, default: null },
    vehicleNumber: { type: String, default: "" },
    routeId: { type: String, default: null },
    routeName: { type: String, default: "" },
    studentsInvolved: { type: [String], default: [] },
    description: { type: String, required: true },
    actionTaken: { type: String, default: "" },
    checklist: {
      firstAidOk: { type: Boolean, default: true },
      fireExtinguisherOk: { type: Boolean, default: true },
      emergencyExitOk: { type: Boolean, default: true },
      brakesLightsOk: { type: Boolean, default: true },
    },
    status: { type: String, enum: ["open", "investigating", "resolved"], default: "open" },
    resolvedBy: { type: String, default: null },
    resolutionNotes: { type: String, default: "" },
    reportedByUserId: { type: String, required: true },
    reportedByName: { type: String, default: "" },
    createdAt: { type: Date, required: true, default: () => new Date() },
    updatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "transport_incidents", versionKey: false },
);
transportIncidentSchema.index({ schoolId: 1, incidentDate: -1, status: 1 });

export const TransportIncident =
  mongoose.models.TransportIncident || mongoose.model("TransportIncident", transportIncidentSchema);

const transportSettingsSchema = new mongoose.Schema(
  {
    schoolId: { type: String, required: true, unique: true },
    enabled: { type: Boolean, default: true },
    allocationApprovalRequired: { type: Boolean, default: true },
    routeChangeApprovalRequired: { type: Boolean, default: true },
    defaultFeeFrequency: { type: String, enum: ["monthly", "quarterly", "yearly"], default: "monthly" },
    documentExpiryAlertDays: { type: Number, default: 30, min: 1 },
    gpsProviderEnabled: { type: Boolean, default: false },
    gpsProviderName: { type: String, default: "" },
    emergencyContacts: { type: String, default: "" },
    updatedBy: { type: String, default: null },
    updatedAt: { type: Date, default: () => new Date() },
  },
  { collection: "transport_settings", versionKey: false },
);

export const TransportSettings =
  mongoose.models.TransportSettings || mongoose.model("TransportSettings", transportSettingsSchema);
