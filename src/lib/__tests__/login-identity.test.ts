import { expect, it } from "vitest";
import { loginIdentity } from "../login-identity";

it("accepts only the current account that matches the submitted login", () => {
  const user = { id: "active", email: "One@example.test" };
  expect(loginIdentity(" one@EXAMPLE.test ", user)).toBe("matching");
  expect(loginIdentity("two@example.test", user)).toBe("different");
  expect(loginIdentity("one+other@example.test", user)).toBe("different");
});

it("requires a confirmed session and address before entering a workspace", () => {
  expect(loginIdentity("one@example.test")).toBe("unconfirmed");
  expect(loginIdentity("one@example.test", { id: "active" })).toBe("unconfirmed");
  expect(loginIdentity("one@example.test", { email: "one@example.test" })).toBe("unconfirmed");
});
