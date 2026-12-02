import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin, jsonError } from "@/lib/apiHelpers";
import { setEventBookingDeadline, getEventBookingDeadline } from "@/lib/settings";
import { logAdminAction } from "@/lib/auditLog";

// Admin: ตั้งวันเวลาสิ้นสุดการจองโต๊ะ (ตัวนับถอยหลังบนหน้าจองโต๊ะ) body: { deadline: ISO string | null }
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const { admin, response } = requireAdmin(req, ["SUPER_ADMIN", "RESERVATION_STAFF"]);
  if (response) return response;

  const event = await prisma.event.findUnique({ where: { id: params.id }, select: { id: true } });
  if (!event) return jsonError("ไม่พบงานที่ระบุ", 404);

  const body = await req.json().catch(() => null);
  const raw = body?.deadline;
  let iso: string | null = null;
  if (raw !== null && raw !== undefined && raw !== "") {
    const d = new Date(String(raw));
    if (Number.isNaN(d.getTime())) return jsonError("วันเวลาไม่ถูกต้อง", 400);
    iso = d.toISOString();
  }

  await setEventBookingDeadline(params.id, iso);
  await logAdminAction({
    adminId: admin!.adminId,
    action: "EVENT_BOOKING_DEADLINE_SET",
    targetType: "Event",
    targetId: params.id,
    detail: iso ?? "ปิดตัวนับ",
  });
  return NextResponse.json({ ok: true, bookingDeadline: await getEventBookingDeadline(params.id) });
}
