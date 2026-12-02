import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin, jsonError } from "@/lib/apiHelpers";
import { logAdminAction } from "@/lib/auditLog";

class MoveError extends Error {
  status: number;
  constructor(message: string, status = 409) {
    super(message);
    this.status = status;
  }
}

type TableRow = {
  id: string;
  eventId: string;
  tableNumber: number;
  capacity: number;
  seatsReserved: number;
  isFullTableBooking: boolean;
  isLocked: boolean;
};

/**
 * ย้ายการจองไปโต๊ะอื่นในงานเดียวกัน (แอดมินระบุเลขโต๊ะปลายทาง)
 * ใช้ได้กับสถานะ pending / awaiting_verify / confirmed — รหัสจอง, QR และสลิปเดิมใช้ต่อได้
 * ล็อกแถวการจองและโต๊ะทั้งสอง (FOR UPDATE) แล้วเช็กโต๊ะปลายทางด้วยกติกาเดียวกับ lib/bookTable.ts
 * ปรับ seatsReserved/isFullTableBooking ของโต๊ะเดิมและโต๊ะใหม่ใน transaction เดียว
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { admin, response } = requireAdmin(req, ["SUPER_ADMIN", "FINANCE_STAFF", "RESERVATION_STAFF"]);
  if (response) return response;

  const body = await req.json().catch(() => null);
  const targetNumber = Number(body?.tableNumber);
  if (!Number.isInteger(targetNumber) || targetNumber <= 0) {
    return jsonError("กรุณาระบุเลขโต๊ะปลายทางให้ถูกต้อง", 400);
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        Array<{ id: string; eventId: string; tableId: string; seatCount: number; bookingType: string; paymentStatus: string; bookingCode: string }>
      >(Prisma.sql`
        SELECT "id", "eventId", "tableId", "seatCount", "bookingType"::text AS "bookingType",
               "paymentStatus"::text AS "paymentStatus", "bookingCode"
        FROM "Reservation" WHERE "id" = ${params.id} FOR UPDATE
      `);
      const r = rows[0];
      if (!r) throw new MoveError("ไม่พบการจองที่ระบุ", 404);
      if (!["pending", "awaiting_verify", "confirmed"].includes(r.paymentStatus)) {
        throw new MoveError("ย้ายโต๊ะได้เฉพาะการจองที่ยังไม่หมดเวลา/ไม่ถูกปฏิเสธ (กู้คืนการจองก่อน)");
      }

      const target = await tx.table.findUnique({
        where: { eventId_tableNumber: { eventId: r.eventId, tableNumber: targetNumber } },
        select: { id: true },
      });
      if (!target) throw new MoveError(`ไม่พบโต๊ะ ${targetNumber} ในงานนี้`, 404);
      if (target.id === r.tableId) throw new MoveError("การจองนี้อยู่โต๊ะนี้อยู่แล้ว");

      // ล็อกโต๊ะทั้งสองเรียงตาม id เสมอ กัน deadlock เมื่อมีการย้ายพร้อมกัน
      const tables = await tx.$queryRaw<TableRow[]>(Prisma.sql`
        SELECT "id", "eventId", "tableNumber", "capacity", "seatsReserved", "isFullTableBooking", "isLocked"
        FROM "Table" WHERE "id" IN (${r.tableId}, ${target.id}) ORDER BY "id" FOR UPDATE
      `);
      const from = tables.find((t) => t.id === r.tableId);
      const to = tables.find((t) => t.id === target.id);
      if (!from || !to) throw new MoveError("ไม่พบโต๊ะ", 404);

      if (to.isLocked) throw new MoveError(`โต๊ะ ${to.tableNumber} ถูกล็อกอยู่ (ปลดล็อกที่เมนูการล็อคโต๊ะก่อน)`);
      if (r.bookingType === "full_table") {
        if (to.seatsReserved !== 0) throw new MoveError(`โต๊ะ ${to.tableNumber} มีผู้จองแล้ว ย้ายไม่ได้`);
        if (r.seatCount !== to.capacity) {
          throw new MoveError(`โต๊ะ ${to.tableNumber} จุ ${to.capacity} ที่นั่ง ไม่เท่ากับการจองนี้ (${r.seatCount} ที่นั่ง)`);
        }
      } else if (to.isFullTableBooking || to.seatsReserved + r.seatCount > to.capacity) {
        throw new MoveError(`โต๊ะ ${to.tableNumber} ที่นั่งว่างไม่พอ ย้ายไม่ได้`);
      }

      await tx.table.update({
        where: { id: from.id },
        data: {
          seatsReserved: { decrement: r.seatCount },
          isFullTableBooking: r.bookingType === "full_table" ? false : from.isFullTableBooking,
        },
      });
      await tx.table.update({
        where: { id: to.id },
        data: {
          seatsReserved: { increment: r.seatCount },
          isFullTableBooking: r.bookingType === "full_table" ? true : to.isFullTableBooking,
        },
      });
      await tx.reservation.update({ where: { id: r.id }, data: { tableId: to.id } });

      return { bookingCode: r.bookingCode, fromTable: from.tableNumber, toTable: to.tableNumber };
    });

    await logAdminAction({
      adminId: admin!.adminId,
      action: "RESERVATION_MOVE_TABLE",
      targetType: "Reservation",
      targetId: params.id,
      detail: `bookingCode=${result.bookingCode} table ${result.fromTable} -> ${result.toTable}`,
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof MoveError) return jsonError(err.message, err.status);
    console.error("[move reservation table] failed:", err);
    return jsonError("ย้ายโต๊ะไม่สำเร็จ", 500);
  }
}
