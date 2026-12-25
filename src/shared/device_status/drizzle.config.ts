// Where drizzle-kit reads the device status schema and writes its migrations; `npm run db:generate` runs it for every feature.
export default { dialect: "sqlite", schema: "./src/shared/device_status/schema.ts", out: "./src/shared/device_status/migrations" };
