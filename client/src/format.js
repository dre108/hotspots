// Dates as "Dec 3, 2026", in the reader's time zone. The locale is fixed to
// English so the wording matches the rest of the app.
const DATE = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

export function formatDate(isoText) {
    return DATE.format(new Date(isoText));
}
