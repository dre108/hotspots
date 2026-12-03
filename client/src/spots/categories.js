// The spot categories, in the order the Prisma schema lists them
// (server/prisma/schema.prisma, enum Category). This is a copy: if the server
// gains a category, add it here too. A value the server doesn't know comes back
// as a 400 that lists the valid ones, so drift shows up as an error, not bad data.
export const CATEGORIES = ["Restaurant", "Cafe", "Bar", "Park", "Shop", "Entertainment", "Other"];
