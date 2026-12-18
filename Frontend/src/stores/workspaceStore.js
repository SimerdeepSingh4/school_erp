import { create } from "zustand";

const initialStaffFilters = { query: "", status: "all", role: "all" };

export const useWorkspaceStore = create((set) => ({
  requestedSession: "",
  staffFilters: initialStaffFilters,
  staffId: "",
  attendanceSectionId: "",
  teacherTimetableSectionId: "",
  setupBusy: false,
  setRequestedSession: (requestedSession) => set({ requestedSession }),
  setStaffFilters: (updater) =>
    set((state) => ({
      staffFilters: typeof updater === "function" ? updater(state.staffFilters) : updater,
    })),
  setStaffId: (staffId) => set({ staffId }),
  setAttendanceSectionId: (attendanceSectionId) => set({ attendanceSectionId }),
  setTeacherTimetableSectionId: (teacherTimetableSectionId) => set({ teacherTimetableSectionId }),
  setSetupBusy: (setupBusy) => set({ setupBusy }),
  resetWorkspace: () =>
    set({
      requestedSession: "",
      staffFilters: initialStaffFilters,
      staffId: "",
      attendanceSectionId: "",
      teacherTimetableSectionId: "",
      setupBusy: false,
    }),
}));
