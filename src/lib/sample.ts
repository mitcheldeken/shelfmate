/** `npm run sample`: the app on invented data with no backend (sample/README.md). False, and dropped from the bundle, in a real build. */
export const SAMPLE = import.meta.env.MODE === "sample";
