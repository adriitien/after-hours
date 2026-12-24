/** @type {import("next").NextConfig} */
const config = process.env.AFTER_HOURS_DESKTOP === "1" ? { output: "export" } : {};
export default config;
