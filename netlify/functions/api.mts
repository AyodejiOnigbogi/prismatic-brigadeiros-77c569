import type { Config, Context } from "@netlify/functions";
import { getIdentityConfig } from "@netlify/identity";
import { desc, eq } from "drizzle-orm";
import { db } from "../../db/index.js";
import { bulletins, excos, students } from "../../db/schema.js";

const MATRIC = /^Student_[A-Z0-9]{4}$/;

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const fail = (error: string, status: number) => json({ error }, status);

const text = (value: unknown, max: number) => {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed && trimmed.length <= max ? trimmed : null;
};

const normaliseMatric = (value: unknown) => {
  const raw = typeof value === "string" ? value.trim() : "";
  const matric = "Student_" + raw.slice(8).toUpperCase();
  return /^student_/i.test(raw) && MATRIC.test(matric) ? matric : null;
};

const listBulletins = () => db.select().from(bulletins).orderBy(desc(bulletins.createdAt)).limit(100);

type Visitor = { id: string; email: string; confirmed: boolean };

// Asks Identity who the visitor is, using the visitor's own session cookie.
// getUser() from @netlify/identity can't do this here: in a deployed function it
// sends the site's operator token instead of the cookie, so it never gets the
// visitor's account and drops the confirmed date this API depends on.
async function getVisitor(context: Context): Promise<Visitor | Response> {
  const token = context.cookies.get("nf_jwt");
  if (!token) return fail("Please sign in.", 401);
  const identityUrl = getIdentityConfig()?.url;
  if (!identityUrl) {
    console.error("Identity URL is not available");
    return fail("The login service is not available. Please try again shortly.", 503);
  }
  let res: Response;
  let account: { id?: string; email?: string; confirmed_at?: string | null; msg?: string };
  try {
    res = await fetch(`${identityUrl}/user`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
    account = await res.json();
  } catch (err) {
    console.error("Identity request failed:", err);
    return fail("The login service did not respond. Please try again shortly.", 503);
  }
  if (!res.ok) {
    console.warn(`Identity rejected a session: ${res.status} ${account?.msg ?? ""}`);
    return res.status >= 500 || res.status === 429
      ? fail("The login service is busy. Please try again shortly.", 503)
      : fail("Your session has expired or is not valid. Please sign in again.", 401);
  }
  if (!account?.id || !account.email) return fail("Your account has no email address.", 403);
  return { id: account.id, email: account.email, confirmed: Boolean(account.confirmed_at) };
}

export default async (req: Request, context: Context) => {
  const [resource, id] = new URL(req.url).pathname.replace(/^\/api\//, "").split("/");
  const route = `${req.method} ${resource}`;

  // Public: lets the sign-up form say an ID is taken before an account is made.
  if (route === "GET student-ids") {
    const matric = normaliseMatric(id);
    if (!matric) return fail("Use the format Student_xxxx (e.g. Student_1024)", 400);
    const taken = await db.select({ id: students.id }).from(students).where(eq(students.matric, matric));
    return json({ available: taken.length === 0 });
  }

  // Browsers can't send JSON from another site without permission, so this
  // stops other sites making changes with a signed-in visitor's cookie.
  if (req.method !== "GET" && !req.headers.get("content-type")?.startsWith("application/json")) {
    return fail("Expected JSON", 415);
  }

  const user = await getVisitor(context);
  if (user instanceof Response) return user;
  // Exco access depends on the email address, so it must be a confirmed one.
  if (!user.confirmed) return fail("Confirm your email first. Check your inbox for the link.", 403);
  const email = user.email.toLowerCase();
  const [exco] = await db.select().from(excos).where(eq(excos.email, email));

  let body: Record<string, unknown> = {};
  if (req.method === "POST" || req.method === "PATCH") {
    const parsed = await req.json().catch(() => null);
    if (!parsed || typeof parsed !== "object") return fail("Invalid request.", 400);
    body = parsed;
  }

  if (route === "GET portal") {
    if (exco) {
      const [allStudents, news] = await Promise.all([
        db.select().from(students).orderBy(desc(students.createdAt)),
        listBulletins(),
      ]);
      return json({ role: "exco", profile: exco, students: allStudents, bulletins: news });
    }
    const [student] = await db.select().from(students).where(eq(students.id, user.id));
    if (!student) return json({ role: "none" });
    return json({ role: "student", profile: student, bulletins: await listBulletins() });
  }

  if (route === "POST students") {
    if (exco) return fail("Exco accounts don't need a student record.", 409);
    const matric = normaliseMatric(body.matric);
    const name = text(body.name, 120);
    const dept = text(body.dept, 120);
    const level = text(body.level, 60);
    if (!matric || !name || !dept || !level) return fail("Check your details and try again.", 400);
    // Dues and approval always start at the database defaults.
    const [created] = await db
      .insert(students)
      .values({ id: user.id, matric, name, dept, level, email })
      .onConflictDoNothing()
      .returning();
    if (created) return json(created, 201);
    const [own] = await db.select().from(students).where(eq(students.id, user.id));
    return own ? json(own) : fail("That Student ID is already taken.", 409);
  }

  // Everything below is for Excos only.
  if (!exco) return fail("Only Excos can do that.", 403);

  if (route === "PATCH students" && id) {
    const changes: { verified?: boolean; balance?: number } = {};
    if (typeof body.verified === "boolean") changes.verified = body.verified;
    if (body.paid === true) changes.balance = 0;
    if (Object.keys(changes).length === 0) return fail("Nothing to update.", 400);
    const [updated] = await db.update(students).set(changes).where(eq(students.id, id)).returning();
    return updated ? json(updated) : fail("Student not found.", 404);
  }

  if (route === "POST bulletins") {
    const tag = text(body.tag, 60);
    const title = text(body.title, 200);
    const message = text(body.body, 5000);
    if (!tag || !title || !message) return fail("Fill in every field.", 400);
    const [created] = await db.insert(bulletins).values({ tag, title, body: message }).returning();
    return json(created, 201);
  }

  if (route === "DELETE bulletins" && /^\d{1,9}$/.test(id ?? "")) {
    await db.delete(bulletins).where(eq(bulletins.id, Number(id)));
    return json({ ok: true });
  }

  return fail("Not found", 404);
};

export const config: Config = {
  path: ["/api/portal", "/api/students", "/api/students/:id", "/api/student-ids/:id", "/api/bulletins", "/api/bulletins/:id"],
};
