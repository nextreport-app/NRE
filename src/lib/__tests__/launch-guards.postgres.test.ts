/** Explicit opt-in disposable LOCAL database only; never uses a configured production database. */
import { randomUUID, createHmac } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const provider = vi.hoisted(() => ({ plans: { fetch: vi.fn() }, customers: { create: vi.fn() }, payments: { fetch: vi.fn() }, orders: { fetch: vi.fn() }, invoices: { fetch: vi.fn(), all: vi.fn() }, subscriptions: { fetch: vi.fn(), create: vi.fn(), cancel: vi.fn() } }));
vi.mock("@/lib/razorpay", async original => ({ ...await original<typeof import("../razorpay")>(), razorpayClient: () => provider }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/billing-user-emails", () => ({ sendSubscriptionConfirmedEmail: vi.fn().mockResolvedValue({ accepted: true }) }));
vi.mock("@/lib/admin-billing-alerts", () => ({ sendAdminPaymentAlert: vi.fn().mockResolvedValue({ accepted: true }) }));
import { prisma } from "../prisma";
import { createClientWithinCapacity } from "../atomic-client-create";
import { createReportWithinCapacity, claimReportGeneration, failReportGeneration } from "../report-capacity";
import { takeRateLimit } from "../usage-rate-limit";
import { stopRenewal } from "../stop-renewal";
import { requireActiveSubscription, requireClientCapacity } from "../subscription-guard";
import { applyCapturedPayment } from "../billing-entitlements";
import { auth } from "../auth";
import { POST as reconcileSubscription } from "@/app/api/payments/reconcile-subscription/route";
import { POST as verifyPayment } from "@/app/api/payments/verify/route";
import { createRazorpaySubscription } from "../razorpay-subscriptions";
import { POST as billingWebhook } from "@/app/api/payments/webhook/route";
import { resetPasswordWithToken } from "../password-reset";
import { verifyEmailToken } from "../email-verification";
import { createHash } from "node:crypto";
import { mockRouteAuth, mockSession } from "@/test/api-route-harness";
const enabled = !!process.env.LAUNCH_TEST_DATABASE_URL;
const ids: string[] = [];
async function account(planId = "trial", clients = 1, trialReportsUsed = 0) {
  const id = `launch_test_${randomUUID()}`; ids.push(id);
  const user = await prisma.user.create({ data: { id, email: `${id}@example.test`, emailVerified: new Date(), planId, trialReportsUsed, paidThrough: planId === "trial" ? null : new Date(Date.now()+86400000) } });
  const rows = await Promise.all(Array.from({ length: clients }, (_, i) => prisma.client.create({ data: { userId: id, accountName: `Anonymous ${i}` } })));
  return { user, clients: rows };
}
describe.skipIf(!enabled)("launch guards with real PostgreSQL", () => {
  beforeAll(() => {
    const url = new URL(process.env.LAUNCH_TEST_DATABASE_URL!);
    if (!["localhost", "127.0.0.1"].includes(url.hostname) || process.env.DATABASE_URL !== process.env.LAUNCH_TEST_DATABASE_URL) throw new Error("Disposable local database URL must be explicitly selected.");
  });
  afterEach(() => { vi.unstubAllEnvs(); });
  afterAll(async () => {
    await prisma.reportGenerationEvent.deleteMany({ where: { userId: { in: ids } } });
    await prisma.emailDelivery.deleteMany({ where: { userId: { in: ids } } });
    await prisma.billingPayment.deleteMany({ where: { userId: { in: ids } } });
    await prisma.billingCheckout.deleteMany({ where: { userId: { in: ids } } });
    await prisma.verificationToken.deleteMany({ where: { identifier: { in: ids.map(id => `verify-email:${id}`) } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
  });
  it.each([["starter", 9, 10], ["agency_plus", 99, 100]] as const)("allows exactly one simultaneous create into the final %s slot", async (plan, existing, limit) => {
    const { user } = await account(plan, existing);
    const attempts = await Promise.allSettled(Array.from({length: 8}, () => createClientWithinCapacity(user.id, {accountName: "New"})));
    expect(attempts.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(await prisma.client.count({ where: { userId: user.id } })).toBe(limit);
    const client = await prisma.client.findFirstOrThrow({ where: { userId: user.id } });
    await prisma.client.delete({ where: { id: client.id } });
    await expect(createClientWithinCapacity(user.id, {accountName:"Replacement"})).resolves.toBeTruthy();
  }, 20000);
  it("enforces 3 trial clients, 50 Agency clients, 100 Agency Plus clients, and verified email", async () => {
    for (const [plan, limit] of [["trial",3],["professional",50],["agency_plus",100]] as const) {
      const {user} = await account(plan,limit);
      await expect(createClientWithinCapacity(user.id,{accountName:"Too many"})).rejects.toThrow(/active clients/);
    }
    const {user} = await account(); await prisma.user.update({where:{id:user.id},data:{emailVerified:null}});
    await expect(createClientWithinCapacity(user.id,{accountName:"Blocked"})).rejects.toThrow(/Verify/);
  });
  it("atomically reserves a trial credit and prevents simultaneous reports for an account", async () => {
    const {user,clients} = await account("trial",1,9);
    const args = {data:{clientId:clients[0].id,status:"GENERATING" as const}};
    const results = await Promise.allSettled(Array.from({length: 5}, () => createReportWithinCapacity(user.id,args)));
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    const report = await prisma.report.findFirstOrThrow({where:{clientId:clients[0].id}});
    await prisma.report.update({where:{id:report.id},data:{status:"COMPLETE"}});
    await expect(createReportWithinCapacity(user.id,args)).rejects.toThrow(/10 trial reports/);
    await prisma.client.delete({where:{id:clients[0].id}});
    expect((await prisma.user.findUniqueOrThrow({where:{id:user.id}})).trialReportsUsed).toBe(10);
  });
  it("refunds a failed generation once and claims a worker only once", async () => {
    const {user,clients} = await account();
    const report=await createReportWithinCapacity(user.id,{data:{clientId:clients[0].id,status:"GENERATING"}});
    expect((await Promise.all(Array.from({length:5},()=>claimReportGeneration(report.id)))).filter(Boolean)).toHaveLength(1);
    await Promise.all(Array.from({length:5},()=>failReportGeneration(report.id,"Synthetic failure")));
    expect((await prisma.user.findUniqueOrThrow({where:{id:user.id}})).trialReportsUsed).toBe(0);
  });
  it("caps concurrent jobs across users at three", async () => {
    const accounts=await Promise.all(Array.from({length:5},()=>account("professional")));
    const results=await Promise.allSettled(accounts.map(({user,clients})=>createReportWithinCapacity(user.id,{data:{clientId:clients[0].id,status:"GENERATING"}})));
    expect(results.filter(r=>r.status==="fulfilled")).toHaveLength(3);
    for(const result of results)if(result.status==="fulfilled")await failReportGeneration(result.value.id,"Cleanup");
  });
  it("enforces one shared rate bucket under simultaneous requests", async () => {
    const result=await Promise.all(Array.from({length:12},()=>takeRateLimit("local-test",randomSubject,3,60)));
    expect(result.filter(Boolean)).toHaveLength(3);
  });
  it.each(["matching", "different", "signed-out"])("verifies only the token owner with a %s browser session", async (expected) => {
    const { user: owner } = await account("trial", 0);
    const { user: other } = await account("trial", 0);
    await prisma.user.updateMany({ where: { id: { in: [owner.id, other.id] } }, data: { emailVerified: null } });
    const token = randomUUID();
    await prisma.verificationToken.create({ data: {
      identifier: `verify-email:${owner.id}`,
      token: createHash("sha256").update(token).digest("hex"),
      expires: new Date(Date.now() + 60000),
    } });
    const viewer = expected === "matching" ? owner.id : expected === "different" ? other.id : undefined;
    expect(await verifyEmailToken(token, viewer)).toBe(expected);
    expect(await verifyEmailToken(token, viewer)).toBe(false);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: owner.id } })).emailVerified).toBeInstanceOf(Date);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: other.id } })).emailVerified).toBeNull();
  });
  it("consumes an email-verification token only once under a race", async () => {
    const {user}=await account();await prisma.user.update({where:{id:user.id},data:{emailVerified:null}});
    const token=randomUUID(); await prisma.verificationToken.create({data:{identifier:`verify-email:${user.id}`,token:createHash("sha256").update(token).digest("hex"),expires:new Date(Date.now()+10000)}});
    expect((await Promise.all([verifyEmailToken(token),verifyEmailToken(token)])).filter(Boolean)).toHaveLength(1);
  });
  it("applies an existing subscription renewal after replacing environment plan IDs", async () => {
    const {user} = await account("starter");
    const sub=`sub_${randomUUID()}`; const payment=`pay_${randomUUID()}`;
    const end=Math.floor(Date.now()/1000)+86400;
    await prisma.billingCheckout.create({data:{id:sub,userId:user.id,kind:"subscription",planId:"starter",amount:900,currency:"USD",interval:"monthly"}});
    vi.stubEnv("RAZORPAY_PLAN_STARTER_USD_MONTHLY","plan_new_price");
    provider.subscriptions.fetch.mockResolvedValue({plan_id:"plan_original_price",status:"active",current_end:end});
    provider.plans.fetch.mockResolvedValue({item:{amount:900,currency:"USD"},period:"monthly",interval:1});
    provider.invoices.fetch.mockResolvedValue({subscription_id:sub,billing_end:end});
    provider.payments.fetch.mockResolvedValue({status:"captured",amount:900,currency:"USD",invoice_id:"invoice_old",created_at:Math.floor(Date.now()/1000)});
    await expect(applyCapturedPayment(payment,sub,user.id)).resolves.toMatchObject({planId:"starter",newlyApplied:true});
    await expect(applyCapturedPayment(payment,sub,user.id)).resolves.toMatchObject({newlyApplied:false});
    provider.plans.fetch.mockResolvedValue({item:{amount:500,currency:"USD"},period:"monthly",interval:1});
    await expect(applyCapturedPayment(`pay_${randomUUID()}`,sub,user.id)).rejects.toThrow(/does not match this checkout/);
  });
  it("never restores renewal when the owner stops it while a paid invoice is in flight", async () => {
    const { user } = await account("starter");
    const sub = "sub_" + randomUUID(), pay = "pay_" + randomUUID();
    const now = Math.floor(Date.now() / 1000), end = now + 30 * 86400;
    await prisma.user.update({ where: { id: user.id }, data: { razorpaySubscriptionId: sub } });
    await prisma.billingCheckout.create({ data: {
      id: sub, userId: user.id, kind: "subscription", planId: "starter", amount: 39900, currency: "INR", interval: "monthly",
    } });
    vi.stubEnv("RAZORPAY_PLAN_STARTER_INR_MONTHLY", "plan_current");
    provider.payments.fetch.mockResolvedValueOnce({ status: "captured", amount: 39900, currency: "INR", invoice_id: pay, created_at: now });
    provider.subscriptions.fetch.mockResolvedValueOnce({ id: sub, plan_id: "plan_current", status: "active", current_end: end });
    provider.subscriptions.cancel.mockResolvedValueOnce({ id: sub, status: "cancelled" });
    provider.invoices.fetch.mockImplementationOnce(async () => {
      await stopRenewal(user.id);
      expect(provider.subscriptions.cancel).toHaveBeenCalledWith(sub, false);
      return { subscription_id: sub, billing_end: end };
    });
    expect((await applyCapturedPayment(pay, sub)).newlyApplied).toBe(true);
    expect(await prisma.user.findUnique({ where: { id: user.id } })).toMatchObject({
      razorpaySubscriptionId: null, paidThrough: new Date(end * 1000), planId: "starter",
    });
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      for (const guard of [requireActiveSubscription, requireClientCapacity]) {
        vi.setSystemTime(end * 1000 - 1);
        expect(await guard(user.id)).toBeNull();
        vi.setSystemTime(end * 1000);
        expect((await guard(user.id))?.status).toBe(403);
      }
    } finally { vi.useRealTimers(); }
  });

  it("records a delayed capture once without reapplying a previous billing period", async () => {
    const { user } = await account();
    const sub = `sub_${randomUUID()}`;
    const current = `pay_${randomUUID()}`, previous = `pay_${randomUUID()}`;
    const now = Math.floor(Date.now() / 1000);
    const end = now + 30 * 86400;
    await prisma.billingCheckout.create({
      data: { id: sub, userId: user.id, kind: "subscription", planId: "starter", amount: 500, currency: "USD", interval: "monthly" },
    });
    vi.stubEnv("RAZORPAY_PLAN_STARTER_USD_MONTHLY", "plan_current");
    provider.subscriptions.fetch.mockResolvedValue({ plan_id: "plan_current", status: "active", current_end: end });
    provider.payments.fetch.mockImplementation(async (id: string) => ({
      status: "captured", amount: 500, currency: "USD", invoice_id: id, created_at: id === current ? now : now - 30 * 86400,
    }));
    provider.invoices.fetch.mockImplementation(async (id: string) => ({
      subscription_id: sub, billing_end: id === current ? end : now,
    }));
    expect((await applyCapturedPayment(current, sub)).newlyApplied).toBe(true);
    const late = await Promise.all([applyCapturedPayment(previous, sub), applyCapturedPayment(previous, sub)]);
    expect(late.every(result => !result.newlyApplied)).toBe(true);
    expect(await prisma.billingPayment.count({ where: { checkoutId: sub } })).toBe(2);
    expect(await prisma.billingPayment.findUnique({ where: { id: previous } })).toMatchObject({
      userId: user.id, checkoutId: sub, paidThrough: new Date(now * 1000),
    });
    expect(await prisma.user.findUnique({ where: { id: user.id } })).toMatchObject({
      planId: "starter", razorpaySubscriptionId: sub, subscribedAt: new Date(now * 1000), paidThrough: new Date(end * 1000),
    });
  });
  it.each(["cancelled", "completed", "halted"])("distinguishes applied from unseen payments after a subscription is %s", async (status) => {
    const { user } = await account();
    const sub = `sub_${randomUUID()}`, known = `pay_${randomUUID()}`, unseen = `pay_${randomUUID()}`;
    const now = Math.floor(Date.now() / 1000);
    await prisma.billingCheckout.create({
      data: { id: sub, userId: user.id, kind: "subscription", planId: "starter", amount: 500, currency: "USD", interval: "monthly" },
    });
    const expired = new Date((now - 60) * 1000);
    await prisma.billingPayment.create({ data: { id: known, checkoutId: sub, userId: user.id, paidThrough: expired } });
    vi.stubEnv("RAZORPAY_PLAN_STARTER_USD_MONTHLY", "plan_current");
    provider.subscriptions.fetch.mockResolvedValue({ id: sub, plan_id: "plan_current", status, current_end: null });
    provider.payments.fetch.mockImplementation(async (id: string) => ({
      id, status: "captured", amount: 500, currency: "USD", invoice_id: "invoice", created_at: now,
    }));
    provider.invoices.fetch.mockResolvedValue({ id: "invoice", subscription_id: sub, billing_end: now + 86400 });
    await expect(applyCapturedPayment(known, sub)).resolves.toEqual({ newlyApplied: false, planId: "starter", paidThrough: expired });
    await expect(applyCapturedPayment(unseen, sub)).resolves.toEqual({
      newlyApplied: false, review: { status, paymentId: unseen, userId: user.id, checkoutId: sub },
    });
    provider.invoices.fetch.mockResolvedValueOnce({ subscription_id: "other" });
    await expect(applyCapturedPayment(known, sub)).rejects.toThrow(/different subscription/);
    await expect(applyCapturedPayment(known, sub, "other")).rejects.toThrow(/belong/);
    provider.payments.fetch.mockResolvedValueOnce({ id: "other" });
    await expect(applyCapturedPayment(unseen, sub)).rejects.toThrow(/reference/);
    expect(await prisma.billingPayment.count({ where: { checkoutId: sub } })).toBe(1);
    expect(await prisma.user.findUnique({ where: { id: user.id } })).toMatchObject({
      planId: "trial", paidThrough: null, razorpaySubscriptionId: null,
    });
    provider.subscriptions.fetch.mockResolvedValue({ id: sub, plan_id: "plan_current", status: "active", current_end: now + 86400 });
    const recovered = await Promise.all([applyCapturedPayment(unseen, sub), applyCapturedPayment(unseen, sub)]);
    expect(recovered.filter(result => result.newlyApplied)).toHaveLength(1);
  });
  it.each(["linked", "nonrenewing", "order", "same-tier"])("preserves an overlapping %s checkout when another subscription resumes", async (kind) => {
    const { user } = await account();
    const sub = `sub_${randomUUID()}`, other = `other_${randomUUID()}`, payment = `pay_${randomUUID()}`;
    const now = Math.floor(Date.now() / 1000);
    const paidThrough = new Date((now + 365 * 86400) * 1000);
    const planId = kind === "same-tier" ? "starter" : "professional";
    const link = kind === "linked" ? other : null;
    await prisma.billingCheckout.createMany({ data: [
      { id: sub, userId: user.id, kind: "subscription", planId: "starter", amount: 500, currency: "USD", interval: "monthly" },
      { id: other, userId: user.id, kind: kind === "order" ? "order" : "subscription", planId, amount: 12000, currency: "USD", interval: "annual" },
    ] });
    await prisma.billingPayment.create({ data: { id: `paid_${randomUUID()}`, checkoutId: other, userId: user.id, paidThrough } });
    const entitlement = { planId, paidThrough, subscribedAt: new Date((now - 15) * 1000), razorpaySubscriptionId: link };
    await prisma.user.update({ where: { id: user.id }, data: entitlement });
    vi.stubEnv("RAZORPAY_PLAN_STARTER_USD_MONTHLY", "plan_current");
    provider.subscriptions.fetch.mockResolvedValue({ id: sub, plan_id: "plan_current", status: "active", current_end: now + 30 * 86400 });
    provider.payments.fetch.mockResolvedValue({ id: payment, status: "captured", amount: 500, currency: "USD", invoice_id: "invoice", created_at: now });
    provider.invoices.fetch.mockResolvedValue({ id: "invoice", subscription_id: sub, billing_end: now + 30 * 86400 });
    const results = await Promise.all([applyCapturedPayment(payment, sub), applyCapturedPayment(payment, sub, user.id)]);
    for (const result of results) expect(result).toEqual({
      newlyApplied: false, review: { status: "overlap", paymentId: payment, userId: user.id, checkoutId: sub },
    });
    expect(await prisma.billingPayment.count({ where: { userId: user.id } })).toBe(1);
    expect(await prisma.user.findUnique({ where: { id: user.id } })).toMatchObject(entitlement);
  });
  it("does not cancel a paid subscription when starting another checkout", async () => {
    const {user} = await account("starter");
    await prisma.user.update({where:{id:user.id},data:{razorpaySubscriptionId:"sub_existing"}});
    vi.stubEnv("RAZORPAY_PLAN_PROFESSIONAL_INR_MONTHLY","plan_pro");
    provider.plans.fetch.mockResolvedValue({item:{amount:99900,currency:"INR"},interval:1,period:"monthly"});
    provider.subscriptions.cancel.mockClear();
    await expect(createRazorpaySubscription({userId:user.id,email:user.email,planId:"professional",currency:"INR",interval:"monthly"})).rejects.toThrow(/paid access/);
    expect(provider.subscriptions.cancel).not.toHaveBeenCalled();
    expect((await prisma.user.findUniqueOrThrow({where:{id:user.id}})).razorpaySubscriptionId).toBe("sub_existing");
  });
  it("keeps a halted renewal cancellable and prevents a second mandate", async () => {
    const { user } = await account("starter");
    const sub = "sub_" + randomUUID();
    await prisma.user.update({ where: { id: user.id }, data: { razorpaySubscriptionId: sub, paidThrough: new Date(0) } });
    await prisma.billingCheckout.create({ data: {
      id: sub, userId: user.id, kind: "subscription", planId: "starter", amount: 39900, currency: "INR", interval: "monthly",
    } });
    vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "local-webhook-secret");
    vi.stubEnv("RAZORPAY_PLAN_STARTER_INR_MONTHLY", "plan_current");
    provider.plans.fetch.mockResolvedValueOnce({ item: { amount: 39900, currency: "INR" }, period: "monthly", interval: 1 });
    provider.subscriptions.fetch.mockResolvedValue({ id: sub, status: "halted" });
    const body = JSON.stringify({ event: "subscription.halted", payload: { subscription: { entity: { id: sub } } } });
    const res = await billingWebhook(new Request("http://localhost/api/payments/webhook", {
      method: "POST", body, headers: { "x-razorpay-signature": createHmac("sha256", "local-webhook-secret").update(body).digest("hex") },
    }));
    expect(res.status).toBe(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).razorpaySubscriptionId).toBe(sub);
    await expect(createRazorpaySubscription({
      userId: user.id, email: user.email, planId: "starter", currency: "INR", interval: "monthly",
    })).rejects.toThrow(/can resume/);
    provider.subscriptions.cancel.mockResolvedValueOnce({ id: sub, status: "cancelled" });
    await stopRenewal(user.id);
    expect(await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).toMatchObject({
      razorpaySubscriptionId: null, paidThrough: new Date(0),
    });
  });
  it("ignores an old subscription cancellation and retries transient webhook failures", async () => {
    const {user}=await account("starter");await prisma.user.update({where:{id:user.id},data:{razorpaySubscriptionId:"sub_new"}});
    vi.stubEnv("RAZORPAY_WEBHOOK_SECRET","local-webhook-secret");provider.subscriptions.fetch.mockResolvedValue({id:"sub_old",status:"cancelled"});
    const call=async (body:unknown)=>{const text=JSON.stringify(body);return billingWebhook(new Request("http://localhost/api/payments/webhook",{method:"POST",body:text,headers:{"x-razorpay-signature":createHmac("sha256","local-webhook-secret").update(text).digest("hex")}}))};
    expect((await call({event:"subscription.cancelled",payload:{subscription:{entity:{id:"sub_old"}}}})).status).toBe(200);
    expect((await prisma.user.findUniqueOrThrow({where:{id:user.id}})).razorpaySubscriptionId).toBe("sub_new");
    provider.payments.fetch.mockRejectedValueOnce(new Error("Synthetic provider outage"));
    expect((await call({event:"payment.captured",payload:{payment:{entity:{id:"p"}}}})).status).toBe(500);
    expect((await call({event:"subscription.authenticated",payload:{subscription:{entity:{id:"sub_new"}}}})).status).toBe(200);
  });
  it("consumes password resets once and increments the session revocation version", async () => {
    const {user}=await account();const token=randomUUID();
    await prisma.passwordResetToken.create({data:{tokenHash:createHash("sha256").update(token).digest("hex"),userId:user.id,expiresAt:new Date(Date.now()+60000)}});
    const results=await Promise.all([resetPasswordWithToken(token,"SafePasswordOne"),resetPasswordWithToken(token,"SafePasswordTwo")]);
    expect(results.filter(result=>result.ok)).toHaveLength(1);
    expect((await prisma.user.findUniqueOrThrow({where:{id:user.id}})).authVersion).toBe(1);
  }, 20000);
  it("binds a real signed checkout to owner and server-side tier, and applies it once", async () => {
    const {user}=await account();const {user:other}=await account();const order=`order_${randomUUID()}`,payment=`pay_${randomUUID()}`;
    await prisma.billingCheckout.create({data:{id:order,userId:user.id,kind:"order",planId:"starter",amount:79900,currency:"INR",interval:"monthly"}});
    provider.payments.fetch.mockResolvedValue({id:payment,status:"captured",order_id:order,amount:79900,currency:"INR",created_at:Math.floor(Date.now()/1000)});
    provider.orders.fetch.mockResolvedValue({id:order,amount:79900,currency:"INR",notes:{userId:user.id,planId:"starter"}});
    await expect(applyCapturedPayment(payment,order,other.id)).rejects.toThrow(/belong/);
    vi.stubEnv("RAZORPAY_KEY_SECRET","local-test-only");mockRouteAuth(auth).mockResolvedValue(mockSession(user.id));
    const signature=createHmac("sha256","local-test-only").update(`${order}|${payment}`).digest("hex");
    const res=await verifyPayment(new Request("http://localhost/api/payments/verify",{method:"POST",body:JSON.stringify({planId:"professional",razorpay_order_id:order,razorpay_payment_id:payment,razorpay_signature:signature})}));
    expect(res.status).toBe(200);
    const updated=await prisma.user.findUniqueOrThrow({where:{id:user.id}});expect(updated.planId).toBe("starter");expect(updated.paidThrough!.getTime()).toBeGreaterThan(Date.now());
    expect((await applyCapturedPayment(payment,order,user.id)).newlyApplied).toBe(false);
    expect(await prisma.billingPayment.count({where:{id:payment}})).toBe(1);
    vi.unstubAllEnvs();
  });
  it("rejects authorized-only, wrong-amount and cross-subscription payments", async () => {
    const {user}=await account();const order=`order_${randomUUID()}`;
    await prisma.billingCheckout.create({data:{id:order,userId:user.id,kind:"order",planId:"starter",amount:79900,currency:"INR",interval:"monthly"}});
    provider.payments.fetch.mockResolvedValue({status:"authorized",amount:79900,currency:"INR"});await expect(applyCapturedPayment("p",order,user.id)).rejects.toThrow(/not captured/);
    provider.payments.fetch.mockResolvedValue({status:"captured",amount:1,currency:"INR"});await expect(applyCapturedPayment("p",order,user.id)).rejects.toThrow(/expected amount/);
    const sub=`sub_${randomUUID()}`;await prisma.billingCheckout.create({data:{id:sub,userId:user.id,kind:"subscription",planId:"starter",amount:79900,currency:"INR",interval:"monthly"}});
    vi.stubEnv("RAZORPAY_PLAN_STARTER_INR_MONTHLY","plan_local");provider.subscriptions.fetch.mockResolvedValue({plan_id:"plan_local",status:"active",current_end:Math.floor(Date.now()/1000)+86400});provider.invoices.fetch.mockResolvedValue({subscription_id:"different_sub"});provider.payments.fetch.mockResolvedValue({status:"captured",amount:79900,currency:"INR",invoice_id:"i"});await expect(applyCapturedPayment("p",sub,user.id)).rejects.toThrow(/different subscription/);vi.unstubAllEnvs();
  });
  it("keeps mandate authorizations separate from verified invoice payments", async () => {
    const { user } = await account();
    const { user: other } = await account();
    const checkoutId = "sub_" + randomUUID().replaceAll("-", "");
    const payment = "pay_" + randomUUID(), now = Math.floor(Date.now() / 1000);
    const end = now + 30 * 86400;
    const request = (data: object) => new Request("http://localhost/", { method: "POST", body: JSON.stringify(data) });
    const refresh = () => reconcileSubscription(request({ checkoutId }));
    await prisma.billingCheckout.create({ data: {
      id: checkoutId, userId: user.id, kind: "subscription", planId: "starter", currency: "INR", interval: "monthly", amount: 39900,
    } });
    vi.stubEnv("RAZORPAY_PLAN_STARTER_INR_MONTHLY", "plan_current");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "test-only");
    mockRouteAuth(auth).mockResolvedValue(mockSession(other.id));
    expect((await refresh()).status).toBe(404);
    mockRouteAuth(auth).mockResolvedValue(mockSession(user.id));
    expect((await verifyPayment(request({
      razorpay_payment_id: "pay_mandate", razorpay_subscription_id: checkoutId,
      razorpay_signature: "invalid", planId: "starter",
    }))).status).toBe(400);
    expect((await reconcileSubscription(request({ checkoutId, paymentId: payment }))).status).toBe(400);
    const sub = { id: checkoutId, status: "active", current_end: end, plan_id: "plan_current", notes: { userId: user.id, planId: "starter" } };
    const invoice = { id: "inv_test", subscription_id: checkoutId, billing_end: end, status: "paid", payment_id: payment, currency: "INR", amount: 39900 };
    provider.subscriptions.fetch.mockResolvedValue(sub);
    for (const patch of [{ amount: 0 }, { subscription_id: "sub_other" }, { billing_end: now }, { status: "issued" }, { currency: "USD" }]) {
      provider.invoices.all.mockResolvedValue({ items: [{ ...invoice, ...patch }] });
      expect((await refresh()).status).toBe(202);
    }
    provider.invoices.all.mockResolvedValue({ items: [invoice] });
    provider.invoices.fetch.mockResolvedValue(invoice);
    const capture = { id: payment, status: "captured", invoice_id: invoice.id, amount: 39900, currency: "INR", created_at: now };
    provider.payments.fetch.mockResolvedValue({ ...capture, status: "authorized" });
    expect((await refresh()).status).toBe(202);
    expect(await prisma.billingPayment.count({ where: { checkoutId } })).toBe(0);
    provider.payments.fetch.mockResolvedValue(capture);
    const responses = await Promise.all([refresh(), refresh()]);
    expect(responses.map(r => r.status)).toEqual([200, 200]);
    expect(await prisma.billingPayment.count({ where: { checkoutId } })).toBe(1);
    expect(await prisma.user.findUnique({ where: { id: user.id } })).toMatchObject({
      planId: "starter", razorpaySubscriptionId: checkoutId, paidThrough: new Date(end * 1000),
    });
  });
});
const randomSubject=randomUUID();
