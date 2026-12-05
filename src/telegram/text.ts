export const batchHeading = "Alerts held during quiet hours. To respond, reply here with #alert-id followed by your response.";
export const ownerOnlyNotice = "Only you can do this. No reply is needed; Mybuddy will not relay it.";

export function singleLine(text: string, limit: number): string {
  const line = text.replace(/\s+/gu, " ").trim();
  if (line.length <= limit) return line;
  // Avoid cutting a surrogate pair at the truncation boundary.
  return line.slice(0, limit - 1).replace(/[\uD800-\uDBFF]$/, "") + "…";
}
