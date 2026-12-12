import { redirect } from "next/navigation";

// รวมเช็คสถานะการสั่งซื้อไว้ที่ /status แล้ว — ลิงก์เดิม (เช่นจากอีเมล) ส่งต่อพร้อมรหัส/เบอร์โทร
export default function MerchStatusRedirect({ searchParams }: { searchParams: { orderCode?: string; phone?: string } }) {
  const q = new URLSearchParams();
  if (searchParams.orderCode) q.set("code", searchParams.orderCode);
  if (searchParams.phone) q.set("phone", searchParams.phone);
  const qs = q.toString();
  redirect(qs ? `/status?${qs}` : "/status");
}
