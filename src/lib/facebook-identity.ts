/** Never substitute the NextReport login address for a Facebook identity. */
export function facebookIdentityLabel(profile: {email?: unknown; name?: unknown}) {
  const email = typeof profile.email === "string" ? profile.email.trim() : "";
  if (email.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return email;
  return typeof profile.name === "string" && profile.name.trim() ? profile.name.trim().slice(0,300) : "Facebook profile";
}
