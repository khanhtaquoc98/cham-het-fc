import { NextResponse } from 'next/server';
import { checkAndSendAutoNotification } from '@/lib/push';
import { reconcilePendingPayments } from '@/lib/reconcile';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// GET - called by the daily Vercel cron:
//  1. check and send auto notification (như cũ)
//  2. đối soát các đơn thanh toán / nạp bóng còn pending với payment gateway
// Hai việc chạy độc lập: một việc lỗi không làm hỏng việc còn lại.
export async function GET() {
  const [notifyRes, reconcileRes] = await Promise.allSettled([
    checkAndSendAutoNotification(),
    reconcilePendingPayments(),
  ]);

  if (reconcileRes.status === 'rejected') {
    console.error('Cron reconcile failed:', reconcileRes.reason);
  } else {
    console.log(`[cron] ${reconcileRes.value.message}`);
  }

  const notify =
    notifyRes.status === 'fulfilled' ? notifyRes.value : { error: String(notifyRes.reason) };
  const reconcile =
    reconcileRes.status === 'fulfilled'
      ? {
          message: reconcileRes.value.message,
          totalChecked: reconcileRes.value.totalChecked,
          reconciled: reconcileRes.value.reconciled,
          cancelled: reconcileRes.value.cancelled,
        }
      : { error: String(reconcileRes.reason) };

  // Giữ shape cũ (spread kết quả notify ở top-level) + thêm field reconcile
  return NextResponse.json(
    { ...notify, reconcile },
    { status: notifyRes.status === 'rejected' && reconcileRes.status === 'rejected' ? 500 : 200 },
  );
}
