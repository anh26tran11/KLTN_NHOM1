import requireRole from "./roleAuth.js";

export const admin = requireRole('MANAGER');

export default admin;
