import { apiRequest } from "./client.js";

const root = "/api/v1/assessment";
const read = (path, token, signal) => apiRequest(root + path, { token, signal });
const write = (path, token, data, method = "POST") =>
  apiRequest(root + path, { token, method, body: JSON.stringify(data) });

export const getExams = (token, session, signal) => read("/exams?sessionId=" + encodeURIComponent(session), token, signal);
export const getPresets = (token, signal) => read("/presets", token, signal);
export const savePreset = (token, data) => write("/presets", token, data);
export const generateSchemeExams = (token, schemeId, data) => write("/schemes/" + encodeURIComponent(schemeId) + "/generate", token, data);
export const getRoster = (token, id, signal) => read("/exams/" + encodeURIComponent(id) + "/cards", token, signal);
export const saveSheet = (token, id, data) => write("/exams/" + encodeURIComponent(id) + "/sheet", token, data, "PUT");
export const getSheets = (token, role, session, signal) => read(role === "student" ? "/student/exams" :
  "/teacher/exams?sessionId=" + encodeURIComponent(session), token, signal);
export const getStaffSheets = (token, session, signal) =>
  read(session ? "/staff/exams?sessionId=" + encodeURIComponent(session) : "/staff/exams", token, signal);
export const getSeating = (token, id, signal) =>
  read("/exams/" + encodeURIComponent(id) + "/seating", token, signal);
export const generateSeating = (token, id, data) =>
  write("/exams/" + encodeURIComponent(id) + "/seating/generate", token, data);
export const saveSeating = (token, id, data) =>
  write("/exams/" + encodeURIComponent(id) + "/seating", token, data, "PUT");
export const getSeatingSheet = (token, id, signal) =>
  read("/exams/" + encodeURIComponent(id) + "/seating/sheet", token, signal);
