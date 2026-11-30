import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin, jsonError } from "@/lib/apiHelpers";
import { logAdminAction } from "@/lib/auditLog";
import { holdUntil } from "@/lib/holdPolicy";

class RestoreError extends Error {
  status: number;
  constructor(message: string, status = 409) {
    super(message);
    this.status = status;
  }
}

/**
 * กู้คืนการจองที่ "หมดเวลา" (expired) — สำหรับเคสลูกค้าโอนเงินจริงแล้ว (EasySlip = MATCH)
 * แต่ร่างหลุดก่อนแอดมินตรวจ ระบบจะ:
 *  1) ล็อกแถวการจองและโต๊ะ (FOR UPDATE) แล้วเช็กว่าโต๊ะยังว่างพอ (กติกาเดียวกับ lib/bookTable.ts)
 *  2) กันที่นั่งคืน + ตัดสต็อกของในแพ็กเกจคืน (ถ้ามี — สต็อกไม่พอจะไม่กู้คืน)
 *  3) ตั้งสถานะเป็น awaiting_verify (กันโต๊ะ 48 ชม.) ให้แอดมินกด "อนุมัติ" ตามขั้นตอนปกติ
 * ทั้งหมดอยู่ใน transaction เดียว ถ้าข้อใดไม่ผ่านจะไม่มีอะไรเปลี่ยน
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { admin, response } = requireAdmin(req, ["SUPER_ADMIN", "FINANCE_STAFF", "RESERVATION_STAFF"]);
  if (response) return response;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        Array<{ id: string; tableId: string; seatCount: number; bookingType: string; paymentStatus: string; bookingCode: string }>
      >(Prisma.sql`
        SELECT "id", "tableId", "seatCount", "bookingType"::text AS "bookingType",
               "paymentStatus"::text AS "paymentStatus", "bookingCode"
        FROM "Reservation" WHERE "id" = ${params.id} FOR UPDATE
      `);
      const r = rows[0];
      if (!r) throw new RestoreError("ไม่พบการจองที่ระบุ", 404);
      if (r.paymentStatus !== "expired") {
        throw new RestoreError("กู้คืนได้เฉพาะการจองที่สถานะ \"หมดเวลา\" เท่านั้น");
      }

      const slip = await tx.paymentSlip.findFirst({
        where: { reservationId: r.id },
        orderBy: { uploadedAt: "desc" },
      });
      if (!slip) throw new RestoreError("การจองนี้ไม่มีสลิป จึงกู้คืนไม่ได้");
      if (slip.easyslipStatus !== "MATCH") {
        throw new RestoreError("กู้คืนได้เฉพาะรายการที่สลิปผ่านการตรวจ EasySlip (ตรงกับธนาคาร) แล้วเท่านั้น");
      }

      const tables = await tx.$queryRaw<
        Array<{ id: string; tableNumber: number; capacity: number; seatsReserved: number; isFullTableBooking: boolean; isLocked: boolean }>
      >(Prisma.sql`
        SELECT "id", "tableNumber", "capacity", "seatsReserved", "isFullTableBooking", "isLocked"
        FROM "Table" WHERE "id" = ${r.tableId} FOR UPDATE
      `);
      const table = tables[0];
      if (!table) throw new RestoreError("ไม่พบโต๊ะของการจองนี้", 404);
      if (table.isLocked) {
        throw new RestoreError(`โต๊ะ ${table.tableNumber} ถูกล็อกอยู่ (ปลดล็อกที่เมนูการล็อคโต๊ะก่อน)`);
      }
      if (r.bookingType === "full_table") {
        if (table.seatsReserved !== 0) {
          throw new RestoreError(`โต๊ะ ${table.tableNumber} มีผู้จองรายอื่นแล้ว กู้คืนไม่ได้ — ต้องย้ายโต๊ะหรือคืนเงิน`);
        }
      } else if (table.isFullTableBooking || table.seatsReserved + r.seatCount > table.capacity) {
        throw new RestoreError(`โต๊ะ ${table.tableNumber} ที่นั่งว่างไม่พอแล้ว กู้คืนไม่ได้`);
      }

      // แพ็กเกจ: ตอนหมดเวลาระบบคืนสต็อกไปแล้ว → ต้องตัดกลับ (find-then-update เพราะ size เป็น null ได้)
      const packageItems = await tx.reservationPackageItem.findMany({ where: { reservationId: r.id } });
      for (const item of packageItems) {
        if (!item.productId) continue;
        const stock = await tx.merchProductStock.findFirst({
          where: { productId: item.productId, size: item.size },
        });
        if (!stock || stock.quantity < item.quantity) {
          throw new RestoreError(
            `สต็อก "${item.productName}${item.size ? ` (${item.size})` : ""}" ในแพ็กเกจไม่พอ กู้คืนไม่ได้`
          );
        }
        await tx.merchProductStock.update({
          where: { id: stock.id },
          data: { quantity: { decrement: item.quantity } },
        });
      }

      await tx.table.update({
        where: { id: table.id },
        data: {
          seatsReserved: { increment: r.seatCount },
          isFullTableBooking: r.bookingType === "full_table" ? true : table.isFullTableBooking,
        },
      });
      await tx.reservation.update({
        where: { id: r.id },
        data: { paymentStatus: "awaiting_verify", reservedUntil: holdUntil("awaiting_verify") },
      });
      return { bookingCode: r.bookingCode, tableNumber: table.tableNumber };
    });

    await logAdminAction({
      adminId: admin!.adminId,
      action: "RESERVATION_RESTORE",
      targetType: "Reservation",
      targetId: params.id,
      detail: `bookingCode=${result.bookingCode} table=${result.tableNumber}`,
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof RestoreError) return jsonError(err.message, err.status);
    console.error("[restore reservation] failed:", err);
    return jsonError("กู้คืนการจองไม่สำเร็จ", 500);
  }
}
