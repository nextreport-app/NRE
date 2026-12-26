import { headers } from "next/headers";
import { auth } from "@/lib/auth";

// Only for pages that are public to guests. Avoid constructing an Auth.js
// session request when there's no cookie at all. Leave validation and
// revocation entirely to Auth.js for every visit that carries cookies.
export async function publicPageSession() {
  return (await headers()).has("cookie") ? auth() : null;
}
