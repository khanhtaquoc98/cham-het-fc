'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import { PaymentSummary, LosingTeam } from '@/types/payment';
import { Team } from '@/types/match';
import toast, { Toaster } from 'react-hot-toast';
import { Clock, Info, XCircle, CheckCircle, Coins, CalendarDays, Handshake, Trophy, CreditCard, Loader2 } from 'lucide-react';

interface MatchInfo {
  id: string;
  teams: Team[];
  venue: { date?: string; time?: string; venue?: string };
}

interface CheckPaidData {
  paidCount?: number;
  totalCount?: number;
  paidAmount?: number;
  totalAmount?: number;
  percent?: number;
}

export default function PublicPaymentPage() {
  const [matchInfo, setMatchInfo] = useState<MatchInfo | null>(null);
  const [summary, setSummary] = useState<PaymentSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [paying, setPaying] = useState(false);
  const [checkPaidData, setCheckPaidData] = useState<CheckPaidData | null>(null);
  const [checkPaidLoading, setCheckPaidLoading] = useState(true);

  const fetchData = useCallback(async () => {
    setCheckPaidLoading(true);
    try {
      const [matchRes, paymentRes, checkPaidRes] = await Promise.all([
        fetch('/api/match'),
        fetch('/api/payment'),
        fetch('/api/payment/check-paid'),
      ]);
      const matchJson = await matchRes.json();
      const md = matchJson.matchData;
      const paymentData: PaymentSummary = await paymentRes.json();
      const checkData = await checkPaidRes.json();

      if (md) {
        setMatchInfo({ id: md.id, teams: md.teams || [], venue: md.venue || {} });
      }
      setSummary(paymentData);
      setCheckPaidData(checkData);
    } catch (err) {
      console.error('Failed to fetch:', err);
    } finally {
      setLoading(false);
      setCheckPaidLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Warm-up checkout API + payment gateway ngay khi mở trang và lần đầu chọn người,
  // để lúc bấm "Thanh toán" không phải chờ cold start.
  const warmedRef = useRef(0);
  useEffect(() => {
    const warm = () => fetch('/api/payment/checkout', { method: 'GET', cache: 'no-store' }).catch(() => {});
    if (warmedRef.current === 0) {
      warmedRef.current = 1;
      warm();
    } else if (warmedRef.current === 1 && selectedIds.size > 0) {
      warmedRef.current = 2;
      warm();
    }
  }, [selectedIds]);

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const formatVND = (amount: number) => new Intl.NumberFormat('vi-VN').format(amount) + 'đ';

  const teams = matchInfo?.teams || [];
  const playerPayments = summary?.playerPayments || [];
  const losingTeams: LosingTeam[] = summary?.matchPayment?.losingTeams || [];
  const isReady = summary?.isReady || false;

  // Selected players
  const selectedPlayers = playerPayments.filter(p => selectedIds.has(p.id));
  const invoiceTotal = selectedPlayers.reduce((s, p) => s + p.totalAmount, 0);
  const invoiceField = selectedPlayers.reduce((s, p) => s + p.fieldAmount, 0);
  const invoiceDrink = selectedPlayers.reduce((s, p) => s + p.drinkAmount, 0);
  const invoiceVehicle = selectedPlayers.reduce((s, p) => s + p.vehicleAmount, 0);
  const invoiceOther = selectedPlayers.reduce((s, p) => s + (p.otherAmount || 0), 0);

  if (loading) {
    return (
      <div style={rootStyle}>
        <div style={containerStyle}>
          <div className="loading-spinner">
            <span className="loading-spinner-text">Đang tải thông tin thanh toán...</span>
          </div>
        </div>
      </div>
    );
  }

  // Not ready state
  if (!isReady) {
    return (
      <div style={rootStyle}>
        <div style={containerStyle}>
          <Link href="/" style={backLinkStyle}>← Trang chủ</Link>

          <div className="content-appear" style={heroCardStyle}>
            <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'center' }}><Clock size={48} color="#e65100" /></div>
            <h1 style={{ fontSize: 20, fontWeight: 800, color: '#1a1a2e', margin: 0, marginBottom: 8 }}>
              Chưa có thông tin thanh toán
            </h1>
            <p style={{ fontSize: 14, color: '#8a8aaa', margin: 0, lineHeight: 1.6 }}>
              Vui lòng đợi Captain cập nhật tiền sân, tiền nước<br />
              và kết quả trận đấu.
            </p>
          </div>

          {/* Show partial info if available */}
          {summary?.matchPayment && (
            <div style={infoCardStyle}>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#c62828', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}><Info size={14} /> Thông tin hiện tại</div>
              <div style={infoRowStyle}>
                <span>Tiền sân</span>
                <span style={{ fontWeight: 700, color: '#1a1a2e' }}>
                  {summary.matchPayment.fieldCost > 0 ? formatVND(summary.matchPayment.fieldCost) : '❌ Chưa có'}
                </span>
              </div>
              <div style={infoRowStyle}>
                <span>Tiền nước</span>
                <span style={{ fontWeight: 700, color: '#1a1a2e' }}>
                  {summary.matchPayment.drinkCost > 0 ? formatVND(summary.matchPayment.drinkCost) : '—'}
                </span>
              </div>
              <div style={infoRowStyle}>
                <span>Kết quả trận</span>
                <span style={{ fontWeight: 700, color: '#1a1a2e' }}>
                  {losingTeams.length > 0 ? '✅' : '❌ Chưa có'}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Ready - show payment page
  return (
    <div style={rootStyle}>
      <Toaster position="top-center" />
      <style dangerouslySetInnerHTML={{__html: `
        .main-grid {
          display: flex;
          gap: 20px;
          align-items: flex-start;
          flex-wrap: wrap;
        }
        .left-col {
          flex: 1;
          min-width: 300px;
        }
        .invoice-card {
          width: 320px;
          padding: 20px;
          background: white;
          border-radius: 16px;
          border: 1px solid rgba(198,40,40,0.1);
          box-shadow: 0 4px 16px rgba(198,40,40,0.08);
          position: sticky;
          top: 20px;
          flex-shrink: 0;
        }
        @media (max-width: 768px) {
          .invoice-card {
            position: fixed !important;
            bottom: 0 !important;
            left: 0 !important;
            right: 0 !important;
            width: 100% !important;
            top: auto !important;
            border-radius: 24px 24px 0 0 !important;
            z-index: 9999 !important;
            box-shadow: 0 -8px 30px rgba(0,0,0,0.2) !important;
            max-height: 75vh !important;
            overflow-y: auto !important;
            border-bottom: none !important;
            padding-bottom: calc(16px + env(safe-area-inset-bottom, 16px)) !important;
            background: #ffffff !important;
            animation: slideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards !important;
          }
          .main-grid {
            padding-bottom: 260px !important;
          }
        }
        @keyframes slideUp {
          from { transform: translateY(100%); }
          to { transform: translateY(0); }
        }
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
      `}} />
      <div style={containerStyle}>
        <Link href="/" style={backLinkStyle}>← Trang chủ</Link>

        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          <h1 style={{ fontSize: 20, fontWeight: 800, color: '#1a1a2e', margin: 0, marginBottom: 4 }}>
            <Coins size={22} style={{ display: 'inline', verticalAlign: 'middle' }} /> Thanh toán trận đấu
          </h1>
          {matchInfo?.venue?.date && (
            <p style={{ fontSize: 13, color: '#8a8aaa', margin: 0 }}>
              <CalendarDays size={13} style={{ display: 'inline', verticalAlign: 'middle' }} /> {matchInfo.venue.date} {matchInfo.venue.time && `• ${matchInfo.venue.time}`}
            </p>
          )}
        </div>

        {/* Summary bar */}
        <div style={summaryBarStyle}>
          <div style={{ display: 'flex', gap: 16 }}>
            <div>
              <div style={{ fontSize: 10, color: '#8a8aaa', textTransform: 'uppercase', letterSpacing: 1 }}>Sân</div>
              <div style={{ fontSize: 15, fontWeight: 700, color: '#1a1a2e' }}>{formatVND(summary!.matchPayment!.fieldCost)}</div>
            </div>
            {summary!.matchPayment!.drinkCost > 0 && (
              <div>
                <div style={{ fontSize: 10, color: '#8a8aaa', textTransform: 'uppercase', letterSpacing: 1 }}>Nước</div>
                <div style={{ fontSize: 15, fontWeight: 700, color: '#1a1a2e' }}>{formatVND(summary!.matchPayment!.drinkCost)}</div>
              </div>
            )}
            {summary!.matchPayment!.vehicleCost > 0 && (
              <div>
                <div style={{ fontSize: 10, color: '#8a8aaa', textTransform: 'uppercase', letterSpacing: 1 }}>Xe</div>
                <div style={{ fontSize: 15, fontWeight: 700, color: '#1976d2' }}>{formatVND(summary!.matchPayment!.vehicleCost)}/ng</div>
              </div>
            )}
          </div>
          <div>
            <div style={{ fontSize: 10, color: '#8a8aaa', textTransform: 'uppercase', letterSpacing: 1 }}>Sân/người</div>
            <div style={{ fontSize: 15, fontWeight: 700, color: '#2e7d32' }}>{formatVND(summary!.fieldPerPerson)}</div>
          </div>
        </div>

        {/* Check Paid Summary */}
        <div style={{ marginBottom: 24 }}>
          {checkPaidLoading ? (
            <div style={{ padding: '16px 20px', borderRadius: 14, background: 'rgba(0,0,0,0.03)', animation: 'pulse 1.5s infinite' }}>
              <div style={{ width: '40%', height: 14, background: '#e0e0e0', borderRadius: 4, marginBottom: 12 }}></div>
              <div style={{ width: '100%', height: 6, background: '#e0e0e0', borderRadius: 3 }}></div>
            </div>
          ) : checkPaidData ? (
            <div style={{ padding: '16px 20px', borderRadius: 14, background: 'white', border: '1px solid rgba(198,40,40,0.1)', boxShadow: '0 2px 8px rgba(198,40,40,0.04)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13, marginBottom: 10, color: '#4a4a6a', fontWeight: 600, flexWrap: 'wrap', gap: 8 }}>
                <span>{checkPaidData.paidCount || 0}/{checkPaidData.totalCount || 0} đã thanh toán</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ color: '#2e7d32' }}>{formatVND(checkPaidData.paidAmount || 0)} / {formatVND(checkPaidData.totalAmount || 0)}</span>
                </div>
              </div>
              <div style={{ width: '100%', height: 6, background: '#f0f0f5', borderRadius: 3, overflow: 'hidden' }}>
                <div style={{
                  width: `${(checkPaidData.totalAmount || 0) > 0 ? ((checkPaidData.paidAmount || 0) / (checkPaidData.totalAmount || 1)) * 100 : 0}%`,
                  height: '100%',
                  background: 'linear-gradient(90deg, #4caf50, #2e7d32)',
                  transition: 'width 1s ease-in-out'
                }}></div>
              </div>
            </div>
          ) : null}
        </div>

        {/* Main content: 2 columns on desktop, stacked on mobile */}
        <div className="main-grid">
          {/* Left: Player list by team */}
          <div className="left-col">
            {teams.map(team => {
              const teamPlayers = playerPayments.filter(p => p.teamName === team.name);
              if (teamPlayers.length === 0) return null;

              const isLosing = losingTeams.some(lt => lt.teamName === team.name);
              const losingInfo = losingTeams.find(lt => lt.teamName === team.name);
              const isDraw = teams.length === 2 && losingTeams.length === 2 && losingTeams.every(lt => lt.drinkPercent === 50);

              const displayLabel = teams.length === 1 
                ? '— Chia đều tiền sân & nước' 
                : isDraw 
                  ? '— Hoà · Nước 50%' 
                  : isLosing 
                    ? `— Nước ${losingInfo?.drinkPercent}%` 
                    : '— Thắng';

              const displayColor = teams.length === 1
                ? '#1a1a2e'
                : isDraw 
                  ? '#e65100' 
                  : isLosing 
                    ? '#c62828' 
                    : '#2e7d32';

              return (
                <div key={team.name} style={{ marginBottom: 16 }}>
                  <div style={{
                    fontSize: 13, fontWeight: 700, marginBottom: 8, display: 'flex',
                    alignItems: 'center', gap: 6,
                    color: displayColor,
                  }}>
                    {team.name === 'HOME' ? '⚪ ' : team.name === 'AWAY' ? '⚫ ' : '🟠 '}
                    {team.name} {teams.length > 1 && `(${teamPlayers.length} người)`}
                    <span style={{ fontSize: 11, color: teams.length === 1 ? '#8a8aaa' : '#e65100', fontWeight: 600 }}>
                      {displayLabel}
                    </span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {teamPlayers.map(pp => {
                      const isSelected = selectedIds.has(pp.id);
                      return (
                        <div
                          key={pp.id}
                          onClick={() => !pp.isPaid && toggleSelect(pp.id)}
                          style={{
                            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                            padding: '12px 14px', borderRadius: 12,
                            background: pp.isPaid
                              ? 'rgba(46,125,50,0.06)'
                              : isSelected
                                ? 'rgba(229,57,53,0.06)'
                                : '#fff',
                            border: `1.5px solid ${pp.isPaid
                              ? 'rgba(46,125,50,0.2)'
                              : isSelected
                                ? 'rgba(229,57,53,0.25)'
                                : 'rgba(0,0,0,0.08)'}`,
                            cursor: pp.isPaid ? 'default' : 'pointer',
                            transition: 'all 0.15s',
                            opacity: pp.isPaid ? 0.65 : 1,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            {/* Checkbox */}
                            {!pp.isPaid && (
                              <div style={{
                                width: 22, height: 22, borderRadius: 6,
                                border: `2px solid ${isSelected ? '#e53935' : '#ccc'}`,
                                background: isSelected ? '#e53935' : 'white',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                fontSize: 13, color: 'white', fontWeight: 700,
                                transition: 'all 0.15s', flexShrink: 0,
                              }}>
                                {isSelected && '✓'}
                              </div>
                            )}

                            <div>
                              <div style={{
                                fontSize: 14, fontWeight: 600,
                                color: pp.isPaid ? '#2e7d32' : '#1a1a2e',
                                textDecoration: pp.isPaid ? 'line-through' : 'none',
                              }}>
                                {pp.playerName}
                              </div>
                              {pp.isPaid && (
                                <div style={{ fontSize: 11, color: '#2e7d32', marginTop: 2, fontWeight: 600 }}>
                                  <CheckCircle size={14} style={{ display: 'inline', verticalAlign: 'middle' }} /> Đã thanh toán
                                </div>
                              )}
                            </div>
                          </div>

                          <div style={{ textAlign: 'right' }}>
                            <div style={{
                              fontSize: 14, fontWeight: 700,
                              color: pp.isPaid ? '#2e7d32' : '#c62828',
                            }}>
                              {formatVND(pp.totalAmount)}
                            </div>
                            <div style={{ fontSize: 10, color: '#8a8aaa' }}>
                              Sân {formatVND(pp.fieldAmount)}
                              {pp.drinkAmount > 0 && ` + Nước ${formatVND(pp.drinkAmount)}`}
                              {pp.vehicleAmount > 0 && ` + Xe ${formatVND(pp.vehicleAmount)}`}
                              {pp.otherAmount > 0 && ` + Khác ${formatVND(pp.otherAmount)}`}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* Team đối / Khách (nếu có) */}
            {(() => {
              const otherPlayers = playerPayments.filter(p => !teams.some(t => t.name === p.teamName));
              if (otherPlayers.length === 0) return null;
              return (
                <div style={{ marginBottom: 16 }}>
                  <div style={{
                    fontSize: 13, fontWeight: 700, marginBottom: 8, display: 'flex',
                    alignItems: 'center', gap: 6,
                    color: '#6a1b9a',
                  }}>
                    🤝 Team đối / Khách
                    <span style={{ fontSize: 11, color: '#8a8aaa', fontWeight: 600 }}>
                      — Thanh toán qua QR / Chuyển khoản
                    </span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {otherPlayers.map(pp => {
                      const isSelected = selectedIds.has(pp.id);
                      return (
                        <div
                          key={pp.id}
                          onClick={() => !pp.isPaid && toggleSelect(pp.id)}
                          style={{
                            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                            padding: '12px 14px', borderRadius: 12,
                            background: pp.isPaid
                              ? 'rgba(46,125,50,0.06)'
                              : isSelected
                                ? 'rgba(229,57,53,0.06)'
                                : '#fff',
                            border: `1.5px solid ${pp.isPaid
                              ? 'rgba(46,125,50,0.2)'
                              : isSelected
                                ? 'rgba(229,57,53,0.25)'
                                : 'rgba(0,0,0,0.08)'}`,
                            cursor: pp.isPaid ? 'default' : 'pointer',
                            transition: 'all 0.15s',
                            opacity: pp.isPaid ? 0.65 : 1,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            {!pp.isPaid && (
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleSelect(pp.id)}
                                style={{ width: 18, height: 18, accentColor: '#c62828', cursor: 'pointer' }}
                              />
                            )}
                            <div>
                              <div style={{
                                fontSize: 14, fontWeight: 600,
                                color: pp.isPaid ? '#2e7d32' : '#1a1a2e',
                                textDecoration: pp.isPaid ? 'line-through' : 'none',
                              }}>
                                🤝 {pp.playerName}
                              </div>
                              {pp.isPaid && (
                                <div style={{ fontSize: 11, color: '#2e7d32', marginTop: 2, fontWeight: 600 }}>
                                  <CheckCircle size={14} style={{ display: 'inline', verticalAlign: 'middle' }} /> Đã thanh toán
                                </div>
                              )}
                            </div>
                          </div>

                          <div style={{ textAlign: 'right' }}>
                            <div style={{
                              fontSize: 14, fontWeight: 700,
                              color: pp.isPaid ? '#2e7d32' : '#c62828',
                            }}>
                              {formatVND(pp.totalAmount)}
                            </div>
                            <div style={{ fontSize: 10, color: '#8a8aaa' }}>
                              Phí team đối
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Right: Invoice */}
          {selectedPlayers.length > 0 && (
            <div className="invoice-card">
              <div style={{ fontSize: 14, fontWeight: 700, color: '#1a1a2e', marginBottom: 12 }}>
                🧾 Hoá đơn ({selectedPlayers.length} người)
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
                {selectedPlayers.map(pp => (
                  <div key={pp.id} style={{
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    fontSize: 13, color: '#4a4a6a',
                  }}>
                    <span>{pp.playerName}</span>
                    <span style={{ fontWeight: 600, color: '#1a1a2e' }}>{formatVND(pp.totalAmount)}</span>
                  </div>
                ))}
              </div>

              <div style={{ borderTop: '1px solid rgba(0,0,0,0.08)', paddingTop: 12, marginBottom: 12 }}>
                {invoiceField > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#8a8aaa', marginBottom: 4 }}>
                    <span>Tiền sân</span>
                    <span>{formatVND(invoiceField)}</span>
                  </div>
                )}
                {invoiceDrink > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#8a8aaa', marginBottom: 4 }}>
                    <span>Tiền nước</span>
                    <span>{formatVND(invoiceDrink)}</span>
                  </div>
                )}
                {invoiceVehicle > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#8a8aaa', marginBottom: 4 }}>
                    <span>Tiền xe</span>
                    <span>{formatVND(invoiceVehicle)}</span>
                  </div>
                )}
                {invoiceOther > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#8a8aaa', marginBottom: 4 }}>
                    <span>Chi phí khác</span>
                    <span>{formatVND(invoiceOther)}</span>
                  </div>
                )}
                <div style={{
                  display: 'flex', justifyContent: 'space-between',
                  fontSize: 16, fontWeight: 800, color: '#1a1a2e', marginTop: 8,
                }}>
                  <span>Tổng cộng</span>
                  <span style={{ color: '#c62828' }}>{formatVND(invoiceTotal)}</span>
                </div>
              </div>

              <button
                style={{ ...payBtnStyle, opacity: paying ? 0.6 : 1 }}
                disabled={paying}
                onClick={async () => {
                  setPaying(true);
                  try {
                    const res = await fetch('/api/payment/checkout', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ playerPaymentIds: Array.from(selectedIds) }),
                    });
                    const data = await res.json();
                    if (data.checkoutUrl) {
                      window.location.href = data.checkoutUrl;
                    } else {
                      toast.error('Lỗi tạo link thanh toán: ' + (data.error || 'Unknown error'));
                      setPaying(false);
                    }
                  } catch (err) {
                    console.error(err);
                    toast.error('Lỗi kết nối. Vui lòng thử lại.');
                    setPaying(false);
                  }
                }}
              >
                {paying ? <><Loader2 size={16} style={{ display: 'inline', verticalAlign: 'middle', animation: 'spin 1s linear infinite' }} /> Đang tạo link...</> : <><CreditCard size={16} style={{ display: 'inline', verticalAlign: 'middle' }} /> Thanh toán {formatVND(invoiceTotal)}</>}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ========== STYLES - LIGHT THEME ========== */

const rootStyle: React.CSSProperties = {
  minHeight: '100vh',
  background: '#faf5f5',
  fontFamily: "'Chiron GoRound TC', sans-serif",
  color: '#1a1a2e',
};

const containerStyle: React.CSSProperties = {
  maxWidth: 800,
  margin: '0 auto',
  padding: '16px 20px 80px',
};

const backLinkStyle: React.CSSProperties = {
  display: 'inline-block',
  color: '#8a8aaa',
  textDecoration: 'none',
  fontSize: 13,
  fontWeight: 600,
  marginBottom: 16,
  padding: '6px 0',
};

const heroCardStyle: React.CSSProperties = {
  textAlign: 'center',
  padding: '48px 24px',
  background: 'white',
  borderRadius: 20,
  border: '1px solid rgba(198,40,40,0.1)',
  boxShadow: '0 2px 12px rgba(198,40,40,0.05)',
};

const infoCardStyle: React.CSSProperties = {
  marginTop: 16,
  padding: '16px 20px',
  background: 'white',
  borderRadius: 14,
  border: '1px solid rgba(198,40,40,0.1)',
  boxShadow: '0 2px 8px rgba(198,40,40,0.04)',
};

const infoRowStyle: React.CSSProperties = {
  display: 'flex', justifyContent: 'space-between',
  padding: '8px 0', fontSize: 13,
  color: '#6a6a8a',
  borderBottom: '1px solid rgba(0,0,0,0.04)',
};

const summaryBarStyle: React.CSSProperties = {
  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
  padding: '14px 20px', borderRadius: 14, marginBottom: 20,
  background: 'white',
  border: '1px solid rgba(198,40,40,0.1)',
  boxShadow: '0 2px 8px rgba(198,40,40,0.04)',
};

const payBtnStyle: React.CSSProperties = {
  width: '100%',
  padding: '14px',
  borderRadius: 12,
  border: 'none',
  background: 'linear-gradient(135deg, #e53935, #ef5350)',
  color: 'white',
  fontSize: 15,
  fontWeight: 700,
  fontFamily: "'Chiron GoRound TC', sans-serif",
  cursor: 'pointer',
  transition: 'all 0.2s',
  boxShadow: '0 4px 16px rgba(229,57,53,0.3)',
};
